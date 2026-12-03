import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const installer = path.join(root, 'scripts/install.mjs');

test('Windows installer copies a complete package and records the absolute Node runtime', t => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'finder-install-test-'));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const destination = path.join(temp, 'plugins', 'finder-explorer');
  const result = spawnSync(process.execPath, [installer, '--destination', destination], { encoding: 'utf8', windowsHide: true });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(fs.existsSync(path.join(destination, 'server/platform.mjs')));
  assert.ok(fs.existsSync(path.join(destination, 'dist/inline.html')));
  assert.ok(fs.existsSync(path.join(destination, 'LICENSE')));
  const config = JSON.parse(fs.readFileSync(path.join(destination, 'mcp_config.json'), 'utf8'));
  assert.equal(config.mcpServers.finder.command, process.execPath);
  assert.equal(fs.existsSync(path.join(destination, '.git')), false);
});

test('upgrading backs up the previous plugin outside the discovery directory', t => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'finder-upgrade-test-'));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const destination = path.join(temp, 'plugins', 'finder-explorer');
  fs.mkdirSync(destination, { recursive: true });
  fs.writeFileSync(path.join(destination, 'old-custom-file.txt'), 'keep this');
  const result = spawnSync(process.execPath, [installer, '--destination', destination], { encoding: 'utf8', windowsHide: true });
  assert.equal(result.status, 0, result.stderr);
  const backupRoot = path.join(temp, 'plugin-backups');
  const backups = fs.readdirSync(backupRoot);
  assert.equal(backups.length, 1);
  assert.equal(fs.readFileSync(path.join(backupRoot, backups[0], 'old-custom-file.txt'), 'utf8'), 'keep this');
  assert.deepEqual(fs.readdirSync(path.dirname(destination)), ['finder-explorer']);
});

test('installer refuses a destination that would replace its own package ancestor', () => {
  const result = spawnSync(process.execPath, [installer, '--destination', path.dirname(root)], { encoding: 'utf8', windowsHide: true });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /安装包|source|ancestor/i);
});
