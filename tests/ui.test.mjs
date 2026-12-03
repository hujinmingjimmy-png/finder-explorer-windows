import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const browserPath = process.env.BROWSER_EXE || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const supported = typeof WebSocket !== 'undefined' && fs.existsSync(browserPath);
const fileName = "报告 & O'Brien, 100%.txt";
const filePath = `D:\\项目 空格\\${fileName}`;
const listing = {
  currentPath: 'D:\\项目 空格', parentPath: 'D:\\',
  breadcrumbs: [{ name: 'D:\\', path: 'D:\\' }, { name: '项目 空格', path: 'D:\\项目 空格' }],
  entries: [{ name: fileName, path: filePath, isDirectory: false, size: 13, mtimeMs: 1, ext: '.txt' }], totalCount: 1,
};

function harness(view, failInit) {
  const data = view === 'inline' ? { title: 'Windows 文件', sourceDir: listing.currentPath, items: listing.entries } : {
    mode: 'directory', listing, roots: [{ label: '磁盘 D:\\', path: 'D:\\', category: 'system' }],
    prefs: { pinnedPaths: [], folderDoubleClick: 'enter', showHidden: false },
  };
  return `<!doctype html><html><body><iframe id="plugin" src="/${view}.html" style="width:1000px;height:650px;border:0"></iframe><script>
  const initialData=${JSON.stringify(data)}; window.calls=[];
  window.addEventListener('message', event=>{
    const frame=document.getElementById('plugin'); if(event.source!==frame.contentWindow)return;
    const m=event.data; if(!m||m.jsonrpc!=='2.0')return;
    if(m.method==='ui/initialize'){
      frame.contentWindow.postMessage(${failInit ? "{jsonrpc:'2.0',id:m.id,error:{code:-1,message:'<img alt=error>初始化失败'}}" : "{jsonrpc:'2.0',id:m.id,result:{protocolVersion:'2026-01-26',hostCapabilities:{serverTools:{}},hostContext:{theme:'light'}}}"},'*');
    }else if(m.method==='ui/notifications/initialized'){
      frame.contentWindow.postMessage({jsonrpc:'2.0',method:'ui/notifications/tool-result',params:{structuredContent:initialData}},'*');
    }else if(m.method==='tools/call'){
      window.calls.push(m.params);
      frame.contentWindow.postMessage({jsonrpc:'2.0',id:m.id,result:{content:[],structuredContent:initialData}},'*');
    }
  });</script></body></html>`;
}

async function waitFor(condition, label) {
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    const result = await condition();
    if (result) return result;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  throw new Error(`Timed out: ${label}`);
}

async function launch(t) {
  const server = http.createServer((request, response) => {
    const url = new URL(request.url, 'http://localhost');
    response.setHeader('Content-Type', 'text/html; charset=utf-8');
    if (url.pathname === '/harness') response.end(harness(url.searchParams.get('view'), url.searchParams.has('failInit')));
    else if (['/inline.html', '/app.html'].includes(url.pathname)) response.end(fs.readFileSync(path.join(root, 'dist', url.pathname.slice(1))));
    else { response.statusCode = 404; response.end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'finder-ui-test-'));
  const browser = spawn(browserPath, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  let launchError;
  browser.on('error', error => { launchError = error; });
  t.after(async () => {
    browser.kill();
    await new Promise(resolve => { if (browser.exitCode !== null) resolve(); else { browser.once('exit', resolve); setTimeout(resolve, 1500).unref(); } });
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 15, retryDelay: 100 });
  });
  const portFile = path.join(profile, 'DevToolsActivePort');
  await waitFor(() => { if (launchError) throw launchError; return fs.existsSync(portFile); }, 'browser startup');
  const [port, endpoint] = fs.readFileSync(portFile, 'utf8').trim().split(/\r?\n/);
  const ws = new WebSocket(`ws://127.0.0.1:${port}${endpoint}`);
  await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', reject, { once: true }); });
  t.after(() => ws.close());
  let id = 0;
  const requests = new Map();
  ws.addEventListener('message', event => {
    const m = JSON.parse(event.data); const pending = requests.get(m.id); if (!pending) return;
    requests.delete(m.id); clearTimeout(pending.timer);
    if (m.error) pending.reject(new Error(m.error.message)); else pending.resolve(m.result);
  });
  function rpc(method, params = {}, sessionId) {
    const requestId = ++id;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`CDP timeout: ${method}`)), 10000);
      requests.set(requestId, { resolve, reject, timer });
      ws.send(JSON.stringify({ id: requestId, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }
  return async function page(view, failInit = false) {
    const url = `http://127.0.0.1:${server.address().port}/harness?view=${view}${failInit ? '&failInit=1' : ''}`;
    const { targetId } = await rpc('Target.createTarget', { url });
    const { sessionId } = await rpc('Target.attachToTarget', { targetId, flatten: true });
    return async expression => {
      const result = await rpc('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId);
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
      return result.result.value;
    };
  };
}

test('both real browser views handle Windows double-clicks and ignore unrelated message sources', { skip: !supported }, async t => {
  const page = await launch(t);
  for (const view of ['inline', 'app']) {
    const evaluate = await page(view);
    const selector = view === 'inline' ? '.row' : '.file-row';
    const doc = "document.getElementById('plugin').contentDocument";
    await waitFor(() => evaluate(`Boolean(${doc}?.querySelector('${selector}'))`), `${view} file row`);
    await evaluate(`${doc}.querySelector('${selector}').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))`);
    await waitFor(() => evaluate('window.calls.length>0'), `${view} reveal request`);
    const calls = await evaluate('window.calls');
    assert.deepEqual(calls.at(-1), { name: 'reveal_in_finder', arguments: { path: filePath } });
    const status = view === 'inline' ? '#status-bar' : '#toast';
    await waitFor(() => evaluate(`Boolean(${doc}.querySelector('${status}').textContent)`), `${view} status`);
    const message = await evaluate(`${doc}.querySelector('${status}').textContent`);
    assert.ok(message.endsWith(fileName), message);
    assert.equal(message.includes('D:\\项目'), false, message);
    await evaluate(`(()=>{const w=document.getElementById('plugin').contentWindow;w.dispatchEvent(new w.MessageEvent('message',{source:w,data:{jsonrpc:'2.0',method:'ui/notifications/tool-result',params:{structuredContent:{title:'forged',items:[]}}}}));})()`);
    assert.equal(await evaluate(`${doc}.querySelectorAll('${selector}').length`), 1, 'unrelated window changed the file list');
  }
});

test('inline initialization errors render as text, not HTML', { skip: !supported }, async t => {
  const page = await launch(t);
  const evaluate = await page('inline', true);
  const doc = "document.getElementById('plugin').contentDocument";
  await waitFor(() => evaluate(`Boolean(${doc}?.body?.textContent.includes('初始化失败'))`), 'initialization error');
  assert.equal(await evaluate(`${doc}.querySelectorAll('img').length`), 0);
});
