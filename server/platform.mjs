import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';

export function normalizeLocalPath(input, { home = os.homedir(), cwd = process.cwd(), env = process.env } = {}) {
  if (typeof input !== 'string' || !input.trim()) return '';
  let value = input.trim();
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    value = value.slice(1, -1);
  }
  if (value.includes('\0')) throw new Error('文件路径不能包含空字符。');
  if (/^file:/i.test(value)) value = fileURLToPath(new URL(value));
  else if (/^[a-z][a-z0-9+.-]*:\/\//i.test(value) && !/^[a-z]:[\\/]/i.test(value)) {
    throw new Error('请输入本地文件路径或 file:// 地址，不支持网页地址。');
  }
  if (process.platform === 'win32') {
    value = value.replace(/^%([^%]+)%(?=[\\/]|$)/, (match, name) => {
      const key = Object.keys(env).find(k => k.toLowerCase() === name.toLowerCase());
      return key ? env[key] : match;
    });
    if (/^[a-z]:(?![\\/])/i.test(value)) throw new Error('请使用完整盘符路径，例如 D:\\文件夹\\文件.txt。');
  }
  if (value === '~') return home;
  if (/^~[\\/]/.test(value)) return path.resolve(home, value.slice(2));
  return path.resolve(cwd, value);
}

export function createSystemActions({ platform = process.platform, env = process.env, spawn: spawnProcess = spawn, execFile: run = promisify(execFile) } = {}) {
  const options = { shell: false, windowsHide: true, timeout: 15000, maxBuffer: 1024 * 1024 };
  const windowsRoot = env.SystemRoot || env.WINDIR || 'C:\\Windows';
  return {
    async reveal(targetPath) {
      if (platform === 'darwin') return run('open', ['-R', targetPath], options);
      if (platform !== 'win32') throw new Error(`当前系统 (${platform}) 暂不支持文件管理器定位。`);
      const root = path.win32.parse(targetPath).root;
      if (targetPath === root) return this.open(targetPath);
      if (targetPath.includes('"')) throw new Error('Windows 路径不能包含双引号。');
      // Explorer expects a comma-separated switch with a quoted path, even
      // when the name contains commas but no spaces.
      const argument = `/select,"${targetPath.replace(/\\+$/, '')}"`;
      // Explorer delegates to an existing desktop process. Waiting for exit is
      // unreliable (it may return 1 on success, or remain open indefinitely).
      // Report successful dispatch; do not claim to verify the selected item.
      await new Promise((resolve, reject) => {
        const child = spawnProcess(path.win32.join(windowsRoot, 'explorer.exe'), [argument], {
          shell: false, windowsHide: true, windowsVerbatimArguments: true, detached: true, stdio: 'ignore',
        });
        child.once('error', reject);
        child.once('spawn', () => { child.unref(); resolve(); });
      });
    },
    async open(targetPath) {
      if (platform === 'darwin') return run('open', [targetPath], options);
      if (platform !== 'win32') throw new Error(`当前系统 (${platform}) 暂不支持默认程序打开。`);
      const powershell = path.win32.join(windowsRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
      // The script is fixed. Paths (including quotes, &, %, $, and commas) are
      // passed as an environment value, never interpolated into shell source.
      const script = "$ErrorActionPreference='Stop'; Invoke-Item -LiteralPath $env:FINDER_EXPLORER_TARGET -ErrorAction Stop";
      await run(powershell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script], {
        ...options, env: { ...env, FINDER_EXPLORER_TARGET: targetPath },
      });
    },
  };
}
