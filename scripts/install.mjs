import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const source = path.resolve(fileURLToPath(new URL('../', import.meta.url)));
const payload = ['plugin.json', 'mcp_config.json', 'server', 'dist', 'assets', 'rules', 'examples', 'LICENSE', 'README.md', 'WINDOWS-安装说明.md', 'install-windows.cmd', 'scripts/install.mjs', 'package.json'];

function isWithin(candidate, parent) {
  const relative = path.relative(parent, candidate);
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
}

function main() {
  if (Number(process.versions.node.split('.')[0]) < 18) throw new Error('需要 Node.js 18 或更新版本。');
  let destination = path.join(os.homedir(), '.gemini', 'config', 'plugins', 'finder-explorer');
  for (let i = 2; i < process.argv.length; i++) {
    if (process.argv[i] === '--destination' && process.argv[i + 1]) destination = path.resolve(process.argv[++i]);
    else if (process.argv[i] === '--help') {
      console.log('node scripts/install.mjs [--destination <plugin-directory>]'); return;
    } else throw new Error(`未知参数：${process.argv[i]}`);
  }
  destination = path.resolve(destination);
  if (isWithin(source, destination) || isWithin(destination, source)) {
    throw new Error('安装目标不能是安装包目录本身、它的上级目录或子目录。请解压到独立目录后安装。');
  }
  for (const entry of ['plugin.json', 'mcp_config.json', 'server/index.mjs', 'server/platform.mjs', 'dist/app.html', 'dist/inline.html']) {
    if (!fs.existsSync(path.join(source, entry))) throw new Error(`安装包不完整，缺少：${entry}`);
  }
  if (fs.existsSync(destination) && (!fs.lstatSync(destination).isDirectory() || fs.lstatSync(destination).isSymbolicLink())) {
    throw new Error('目标已存在且不是普通插件文件夹；请保留原目录并选择其他安装位置。');
  }
  const parent = path.dirname(destination);
  fs.mkdirSync(parent, { recursive: true });
  // Stage and back up outside plugins/, so the host never discovers duplicates.
  const configRoot = path.dirname(parent);
  const staging = fs.mkdtempSync(path.join(configRoot, '.finder-explorer-staging-'));
  let backup = null;
  try {
    for (const entry of payload) {
      const from = path.join(source, entry);
      if (!fs.existsSync(from)) continue;
      const to = path.join(staging, entry);
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.cpSync(from, to, { recursive: true, dereference: false });
    }
    const configPath = path.join(staging, 'mcp_config.json');
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    // Desktop applications can inherit an old PATH. Pin the runtime used by
    // this successful installation instead of relying on node on that PATH.
    config.mcpServers.finder.command = process.execPath;
    fs.writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`, 'utf8');
    if (fs.existsSync(destination)) {
      const backupRoot = path.join(configRoot, 'plugin-backups');
      fs.mkdirSync(backupRoot, { recursive: true });
      backup = path.join(backupRoot, `finder-explorer-${Date.now()}-${process.pid}`);
      fs.renameSync(destination, backup);
    }
    try { fs.renameSync(staging, destination); }
    catch (error) {
      if (backup && !fs.existsSync(destination)) fs.renameSync(backup, destination);
      throw error;
    }
    console.log(`安装完成：${destination}`);
    console.log(`Node.js：${process.execPath}`);
    if (backup) console.log(`旧版备份：${backup}`);
    console.log('请完整退出并重新打开 Antigravity，然后启用「文件浏览器」。');
  } finally {
    if (fs.existsSync(staging)) fs.rmSync(staging, { recursive: true, force: true });
  }
}

try { main(); }
catch (error) { console.error(`安装失败：${error.message}`); process.exitCode = 1; }
