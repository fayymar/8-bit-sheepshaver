// Собственные проверки Web-сборки: node web_herd.js <webDir> <outDir> [chrome|edge] [headed|headless] 5 60 250 gold crew auto plans
// Число — нагрузка стада: игра с ?smoke=1&herd=N сама обходит четыре вида и пишет SMOKE_HERD; gold, crew, auto, plans, look — золото с собакой, работники, автоцех, планы и шесть видов фермы, итог SMOKE_GOLD, SMOKE_CREW и так далее.
// Скрипт собирает строки и снимок. Окно держит кадр не чаще частоты экрана,
// поэтому запас виден по main_ms, а не по fps.
const { spawn, execFileSync } = require('child_process'), fs = require('fs'), path = require('path'), os = require('os');
const serve = require('../smoke/serve');
const [dir, out, browserName = 'chrome', mode = 'headed', ...counts] = process.argv.slice(2);
const exe = { edge: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', chrome: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' }[browserName];
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function measure(n, server) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'strigal-herd-'));
  const args = ['--remote-debugging-port=0', '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-features=msImplicitSignin',
    '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--window-size=1296,808', 'about:blank'];
  if (mode === 'headless') args.unshift('--headless=new');
  const browser = spawn(exe, args, { stdio: 'ignore' });
  const lines = [];
  try {
    let page;
    for (let i = 0; i < 80 && !page; i++) {
      await sleep(250);
      try {
        const port = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0];
        page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page' && t.url === 'about:blank');
      } catch {}
    }
    if (!page) throw new Error('DevTools not available');
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('websocket failed')); });
    let id = 0, done = false, started = 0;
    const pending = new Map();
    ws.onmessage = e => {
      const d = JSON.parse(e.data);
      if (d.id) return pending.get(d.id)(d.result);
      if (d.method === 'Runtime.exceptionThrown') lines.push('ERROR ' + d.params.exceptionDetails.text);
      if (d.method !== 'Runtime.consoleAPICalled') return;
      const line = d.params.args.map(a => a.value ?? a.description).join(' ').split('\n')[0];
      if (/^SMOKE_(START|HERD|PERF|GOLD|CREW|PLANS|LOOK|STORY|UI|BOT)/.test(line)) { lines.push(line); console.log(line); }
      if (/Exception:/.test(line)) lines.push('ERROR ' + line);
      if (line.startsWith('SMOKE_START')) lines.push('LOAD_MS ' + (Date.now() - started));
      if (line.startsWith('SMOKE_OK')) done = true;
    };
    const send = (method, params = {}) => new Promise(ok => { pending.set(++id, ok); ws.send(JSON.stringify({ id, method, params })); });
    await send('Runtime.enable'); await send('Page.enable'); await send('Page.bringToFront');
    await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/index.html?smoke=1&${+n ? 'herd=' + n : n.startsWith('perf') ? 'perf=1' + (+n.slice(4) ? '&herd=' + n.slice(4) : n.slice(4) ? '&' + n.slice(4) + '=1' : '') : n + '=1'}` });
    started = Date.now();
    let shot = false;
    for (let t = Date.now(); !done && Date.now() - t < (+n ? 180000 : 420000);) {
      await sleep(200);
      if (!shot && (+n ? lines.some(l => l.startsWith('SMOKE_HERD')) : Date.now() - t > 60000)) { shot = true; await sleep(2500); fs.writeFileSync(path.join(out, `herd_${browserName}_${n}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); }
    }
    // память всех процессов этого браузера
    const mb = execFileSync('powershell', ['-NoProfile', '-Command', `$s=0; Get-CimInstance Win32_Process -Filter "Name='${path.basename(exe)}'" | ? { $_.CommandLine -like '*${path.basename(profile)}*' } | % { $s += $_.WorkingSetSize }; [int]($s/1MB)`]).toString().trim();
    lines.push(`BROWSER_MEMORY sheep=${n} working_set_mb=${mb}`);
    ws.close();
    if (!done) lines.push('ERROR timeout');
    return lines;
  } finally {
    browser.kill();
    await sleep(1500);
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
  }
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const server = await serve(dir), all = [`browser=${browserName} mode=${mode}`];
  for (const n of counts) all.push(...await measure(n, server));
  server.close();
  fs.writeFileSync(path.join(out, `${counts.every(n => +n) ? 'herd' : counts.join('_')}_${browserName}_${mode}.txt`), all.join('\n') + '\n');
  const ok = all.filter(l => l.startsWith('SMOKE_HERD')).length === counts.filter(n => +n).length * 4 && all.filter(l => /^SMOKE_(GOLD|CREW|PLANS|LOOK|STORY|UI) PASS/.test(l)).length === counts.filter(n => !+n && !n.startsWith('perf')).length && all.filter(l => l.startsWith('SMOKE_PERF')).length === counts.filter(n => n.startsWith('perf')).length * 3 && !all.some(l => l.startsWith('ERROR'));
  console.log(ok ? 'RESULT DONE' : 'RESULT FAIL');
  process.exit(ok ? 0 : 1);
})().catch(e => { console.error(String(e)); process.exit(2); });
