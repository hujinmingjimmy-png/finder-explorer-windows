import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import readline from 'node:readline';

const root = fileURLToPath(new URL('../', import.meta.url));

export function startServer(t, { configured = false, cwd = root, env = {} } = {}) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'finder-explorer-test-'));
  const config = JSON.parse(fs.readFileSync(path.join(root, 'mcp_config.json'), 'utf8')).mcpServers.finder;
  const args = configured ? config.args.map(a => a.replaceAll('${PLUGIN_ROOT}', root).replaceAll('${PLUGIN_DATA}', temp)) : [path.join(root, 'server/index.mjs'), `--data_dir=${temp}`];
  const child = spawn(configured ? config.command : process.execPath, args, { cwd, windowsHide: true, env: { ...process.env, ...env } });
  let nextId = 1;
  const pending = new Map();
  let stderr = '';
  child.stderr.on('data', data => { stderr += data; });
  readline.createInterface({ input: child.stdout }).on('line', line => {
    const message = JSON.parse(line);
    const request = pending.get(message.id);
    if (!request) return;
    clearTimeout(request.timer);
    pending.delete(message.id);
    if (message.error) request.reject(new Error(message.error.message));
    else request.resolve(message.result);
  });
  child.on('error', error => { for (const request of pending.values()) request.reject(error); });
  child.on('exit', () => { for (const request of pending.values()) request.reject(new Error(`Server exited: ${stderr}`)); });
  t.after(async () => {
    child.kill();
    await new Promise(resolve => { if (child.exitCode !== null) resolve(); else { child.once('exit', resolve); setTimeout(resolve, 1000).unref(); } });
    for (const request of pending.values()) clearTimeout(request.timer);
    fs.rmSync(temp, { recursive: true, force: true });
  });
  function rpc(method, params = {}) {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { pending.delete(id); reject(new Error(`RPC timeout: ${method}; ${stderr}`)); }, 8000);
      pending.set(id, { resolve, reject, timer });
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    });
  }
  return { rpc, temp, call: (name, args = {}) => rpc('tools/call', { name, arguments: args }) };
}

test('file URL cards point to the actual Windows file, including Chinese and spaces', async t => {
  const server = startServer(t);
  const file = path.join(server.temp, '报告 & results, 100%.txt');
  fs.writeFileSync(file, 'sample');
  const result = await server.call('show_files_inline', { paths: [pathToFileURL(file).href] });
  assert.equal(result.structuredContent.items[0].exists, true);
  assert.equal(result.structuredContent.items[0].path, file);
});

test('quoted local paths work in inline cards', async t => {
  const server = startServer(t);
  const file = path.join(server.temp, '中文 文件.txt');
  fs.writeFileSync(file, 'sample');
  const result = await server.call('show_files_inline', { paths: [`"${file}"`] });
  assert.equal(result.structuredContent.items[0].exists, true);
});

test('explicit missing directory reports an error instead of showing another directory', async t => {
  const server = startServer(t);
  const result = await server.call('list_directory', { path: path.join(server.temp, 'does-not-exist') });
  assert.equal(result.isError, true);
});

test('drive-root breadcrumbs have a visible drive name and no parent', async t => {
  const server = startServer(t);
  const drive = path.parse(server.temp).root;
  const result = await server.call('list_directory', { path: drive });
  assert.equal(result.isError, undefined);
  assert.equal(result.structuredContent.listing.parentPath, null);
  assert.equal(result.structuredContent.listing.breadcrumbs[0].name, drive);
});

test('manifest launch command starts a real MCP server without Bash', async t => {
  const server = startServer(t, { configured: true });
  const result = await server.rpc('initialize', { protocolVersion: '2025-03-26' });
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'plugin.json'), 'utf8'));
  assert.equal(result.serverInfo.version, manifest.version);
  const tools = await server.rpc('tools/list');
  assert.ok(tools.tools.some(tool => tool.name === 'reveal_in_finder'));
  assert.ok(tools.tools.some(tool => tool.name === 'show_files_inline'));
});

test('both MCP Apps resources are readable and preserve their entrypoints', async t => {
  const server = startServer(t);
  const tools = (await server.rpc('tools/list')).tools;
  for (const name of ['open_finder_browser', 'show_files_inline']) {
    const tool = tools.find(tool => tool.name === name);
    const result = await server.rpc('resources/read', { uri: tool._meta.ui.resourceUri });
    assert.equal(result.contents[0].mimeType, 'text/html;profile=mcp-app');
    assert.ok(result.contents[0].text.includes('<html'));
  }
  assert.equal(tools.find(tool => tool.name === 'open_finder_browser')._meta['com.google.antigravity/ui'].entrypoints.length, 2);
});

test('favorites and preferences persist across server restarts', async t => {
  const server = startServer(t);
  await server.call('update_browser_prefs', { pinPath: server.temp, showHidden: true, folderDoubleClick: 'reveal' });
  const saved = JSON.parse(fs.readFileSync(path.join(server.temp, 'state.json'), 'utf8'));
  assert.ok(saved.pinnedPaths.includes(server.temp));
  assert.equal(saved.showHidden, true);
  assert.equal(saved.folderDoubleClick, 'reveal');
});
