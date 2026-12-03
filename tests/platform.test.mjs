import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { pathToFileURL } from 'node:url';

// Only the OS process boundary is faked: never launch a user's documents in tests.
const platformModule = await import('../server/platform.mjs').catch(() => ({}));

test('Windows paths support UNC, home shortcuts and leading environment variables', { skip: process.platform !== 'win32' }, () => {
  const normalize = platformModule.normalizeLocalPath;
  const options = { home: 'C:\\Users\\Demo', cwd: 'D:\\Work', env: { USERPROFILE: 'C:\\Users\\Demo' } };
  assert.equal(normalize('~\\文档', options), 'C:\\Users\\Demo\\文档');
  assert.equal(normalize('%userprofile%\\Desktop', options), 'C:\\Users\\Demo\\Desktop');
  assert.equal(normalize('file://server/share/%E4%B8%AD%E6%96%87%20a.txt', options), '\\\\server\\share\\中文 a.txt');
  assert.equal(normalize('\\\\server\\share\\文件.txt', options), '\\\\server\\share\\文件.txt');
  assert.equal(normalize(pathToFileURL('D:\\Work\\100%.txt').href, options), 'D:\\Work\\100%.txt');
  assert.throws(() => normalize('D:relative.txt', options), /完整盘符/);
  assert.throws(() => normalize('https://example.com/report', options), /本地文件路径/);
});

test('Windows reveal launches Explorer without a shell and keeps the entire path in one argument', async () => {
  assert.equal(typeof platformModule.createSystemActions, 'function', 'Windows system integration is missing');
  const launches = [];
  const actions = platformModule.createSystemActions({ platform: 'win32', env: { SystemRoot: 'C:\\Windows' }, spawn: (command, args, options) => {
    launches.push({ command, args, options });
    const child = new EventEmitter(); child.unref = () => {};
    process.nextTick(() => child.emit('spawn'));
    return child;
  } });
  await actions.reveal('D:\\中文 空格\\a,b & 100%.txt');
  assert.equal(launches[0].command, 'C:\\Windows\\explorer.exe');
  assert.deepEqual(launches[0].args, ['/select,"D:\\中文 空格\\a,b & 100%.txt"']);
  assert.equal(launches[0].options.windowsVerbatimArguments, true);
  assert.equal(launches[0].options.shell, false);
  assert.equal(launches[0].options.windowsHide, true);
});

test('default-open passes special characters as data, never as PowerShell source', async () => {
  assert.equal(typeof platformModule.createSystemActions, 'function', 'Windows system integration is missing');
  let launched;
  const target = "D:\\工作\\O'Brien & $() %TEMP%, 报告.txt";
  const actions = platformModule.createSystemActions({ platform: 'win32', env: { SystemRoot: 'C:\\Windows' }, execFile: async (command, args, options) => { launched = { command, args, options }; } });
  await actions.open(target);
  assert.equal(launched.options.env.FINDER_EXPLORER_TARGET, target);
  assert.equal(launched.options.shell, false);
  assert.ok(launched.command.endsWith('powershell.exe'));
  assert.equal(launched.args.includes(target), false);
  const script = launched.args.join(' ');
  assert.equal(script.includes(target), false);
  assert.match(script, /FINDER_EXPLORER_TARGET/);
});

test('Explorer launch errors are reported', async () => {
  assert.equal(typeof platformModule.createSystemActions, 'function', 'Windows system integration is missing');
  const actions = platformModule.createSystemActions({ platform: 'win32', spawn: () => {
    const child = new EventEmitter(); child.unref = () => {};
    process.nextTick(() => child.emit('error', new Error('Explorer unavailable')));
    return child;
  } });
  await assert.rejects(actions.reveal('D:\\report.txt'), /Explorer unavailable/);
});

test('macOS keeps native open and reveal behavior', async () => {
  assert.equal(typeof platformModule.createSystemActions, 'function', 'System integration is missing');
  const calls = [];
  const actions = platformModule.createSystemActions({ platform: 'darwin', execFile: async (command, args) => { calls.push({ command, args }); } });
  await actions.reveal('/tmp/报告.txt');
  await actions.open('/tmp/报告.txt');
  assert.deepEqual(calls, [{ command: 'open', args: ['-R', '/tmp/报告.txt'] }, { command: 'open', args: ['/tmp/报告.txt'] }]);
});
