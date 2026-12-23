// node cdp_smoke.js <webBuildDir> <unityVersion> <outDir> [timeoutSec]
// exit 0: PASS; 1: проверка не прошла; 2: проверку не удалось запустить.
const { spawn } = require('child_process'), fs = require('fs'), path = require('path');
const serve = require('./serve');
const [dir, version, out, timeoutSec = '180'] = process.argv.slice(2);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const edge = process.env.EDGE_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

async function main() {
  if (!dir || !version || !out) throw new Error('usage: cdp_smoke.js <webBuildDir> <unityVersion> <outDir> [timeoutSec]');
  if (!fs.existsSync(path.join(dir, 'index.html'))) throw new Error('no index.html in ' + dir);
  if (!fs.existsSync(edge)) throw new Error('Edge not found: ' + edge);
  fs.mkdirSync(out, { recursive: true });
  const profile = fs.mkdtempSync(path.join(require('os').tmpdir(), 'strigal-edge-'));
  const server = await serve(dir);
  const browser = spawn(edge, ['--headless=new', '--remote-debugging-port=0', '--enable-unsafe-swiftshader', '--use-angle=swiftshader',
    '--ignore-gpu-blocklist', '--no-first-run', '--user-data-dir=' + profile, '--window-size=800,600', 'about:blank'], { stdio: 'ignore' });
  try {
    let tabs = [];
    for (let i = 0; i < 60 && !tabs.length; i++) {
      await sleep(500);
      try {
        const port = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0];
        tabs = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).filter(t => t.type === 'page');
      } catch {}
    }
    if (!tabs.length) throw new Error('DevTools not available');
    const ws = new WebSocket(tabs[0].webSocketDebuggerUrl);
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('websocket failed')); });
    const logs = [], critical = [], pending = new Map();
    let id = 0;
    ws.onmessage = e => {
      const d = JSON.parse(e.data);
      if (d.id) return pending.get(d.id)?.(d.result);
      const p = d.params;
      if (d.method === 'Runtime.consoleAPICalled') {
        const line = p.args.map(a => a.value ?? a.description).join(' ');
        logs.push(p.type + ': ' + line);
        if (p.type === 'error' || p.type === 'assert' || /SMOKE_FAIL|Exception:/.test(line)) critical.push(line);
      }
      if (d.method === 'Runtime.exceptionThrown') critical.push(p.exceptionDetails.exception?.description || p.exceptionDetails.text);
      if (d.method === 'Log.entryAdded' && p.entry.level === 'error' && !/favicon/.test(p.entry.url || '')) critical.push(p.entry.text + ' ' + (p.entry.url || ''));
      if (d.method === 'Inspector.targetCrashed') critical.push('page crashed');
    };
    const send = (method, params = {}) => new Promise((ok, no) => {
      const i = ++id;
      const timer = setTimeout(() => no(new Error('DevTools timeout: ' + method)), 30000);
      pending.set(i, r => { clearTimeout(timer); ok(r); });
      ws.send(JSON.stringify({ id: i, method, params }));
    });
    await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
    const t0 = Date.now();
    await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/index.html` });
    while (Date.now() - t0 < timeoutSec * 1000 && !critical.length && !logs.some(l => l.includes('SMOKE_OK'))) await sleep(500);
    await sleep(1000);
    const failures = [];
    const start = logs.find(l => l.includes('SMOKE_START'));
    if (!start) failures.push('no SMOKE_START');
    else for (const want of [`unity=${version} `, 'platform=WebGLPlayer ', 'pipeline=UniversalRenderPipelineAsset '])
      if (!(start + ' ').includes(want)) failures.push('expected ' + want.trim());
    if (!logs.some(l => l.includes('SMOKE_OK'))) failures.push('no SMOKE_OK (timeout ' + timeoutSec + ' s)');
    for (const c of critical.slice(0, 10)) failures.push('critical: ' + String(c).split('\n')[0]);
    try {
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(out, 'web.png'), Buffer.from(shot.data, 'base64'));
    } catch (e) { failures.push('screenshot failed: ' + e.message); }
    const report = [`elapsed_s ${Math.round((Date.now() - t0) / 1000)}`, ...logs.filter(l => /SMOKE|rror|Exception|WebGL/.test(l)).slice(0, 20),
      ...failures.map(f => 'FAIL ' + f), failures.length ? 'RESULT FAIL' : 'RESULT PASS'].join('\n');
    fs.writeFileSync(path.join(out, 'web.txt'), report + '\n');
    console.log(report);
    ws.close();
    return failures.length ? 1 : 0;
  } finally {
    browser.kill();
    server.close();
  }
}
main().then(code => process.exit(code), e => { console.error('ERROR ' + e.message); process.exit(2); });
