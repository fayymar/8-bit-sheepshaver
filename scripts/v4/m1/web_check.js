// Проверка Web-сборки M1 настоящим вводом через DevTools: node web_check.js <webDir> <outDir> [headless|headed] [edge|chrome]
// Отдельный временный профиль браузера. exit 0: PASS; 1: есть FAIL; 2: не удалось запустить.
// Это автоматическая проверка, ручную игру она не заменяет.
const { spawn } = require('child_process'), fs = require('fs'), path = require('path'), os = require('os');
const serve = require('../smoke/serve');
const [dir, out, mode = 'headless', browserName = 'edge'] = process.argv.slice(2);
const exe = { edge: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', chrome: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' }[browserName];
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  if (!dir || !out || !fs.existsSync(path.join(dir, 'index.html'))) throw new Error('no web build in ' + dir);
  fs.mkdirSync(out, { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'strigal-web-'));
  const server = await serve(dir);
  const args = ['--remote-debugging-port=0', '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check',
    // окно может быть закрыто другими: без этих флагов браузер замедляет его до кадра в несколько секунд
    // расширение, которое система подставляет в новые профили Edge, открывает свою вкладку и забирает фокус
    '--disable-extensions', '--disable-sync', '--disable-features=msImplicitSignin',
    '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--window-size=1280,800', 'about:blank'];
  if (mode === 'headless') args.unshift('--headless=new', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist');
  const browser = spawn(exe, args, { stdio: 'ignore' });
  const lines = [`browser=${browserName} mode=${mode}`], prefix = `web_${browserName}_${mode}`;
  let failed = 0, finished = false;
  const trace = [], t0 = Date.now();
  const check = (name, ok, detail = '') => { if (!ok) failed++; const l = `${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ': ' + detail : ''}`; lines.push(l); console.log(l); };
  try {
    let port, page;
    for (let i = 0; i < 80 && !page; i++) {
      await sleep(250);
      try {
        port = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0];
        page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page' && t.url === 'about:blank');
      } catch {}
    }
    if (!page) throw new Error('DevTools not available');
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('websocket failed')); });
    let id = 0, state = {}, start = '', font = '', smokeOk = 0;
    const pending = new Map(), critical = [];
    ws.onmessage = e => {
      const d = JSON.parse(e.data), p = d.params;
      if (d.id) return pending.get(d.id)(d);
      if (d.method === 'Runtime.consoleAPICalled') {
        const line = p.args.map(a => a.value ?? a.description).join(' ');
        if (line.startsWith('SMOKE_STATE ')) state = Object.fromEntries(line.trim().split('\n')[0].split(' ').slice(1).map(kv => kv.split('=')));
        if (/^(LOCK|SMOKE_STATE) /.test(line)) trace.push(`${Date.now() - t0} ${line.split('\n')[0]}`);
        if (line.startsWith('SMOKE_START')) start = line.split('\n')[0];
        if (line.startsWith('SMOKE_FONT')) font = line.split('\n')[0];
        if (line.startsWith('SMOKE_OK')) smokeOk++;
        if (p.type === 'error' || p.type === 'assert' || /Exception:/.test(line)) critical.push(line.split('\n')[0]);
      }
      if (d.method === 'Runtime.exceptionThrown') critical.push((p.exceptionDetails.exception?.description || p.exceptionDetails.text).split('\n')[0]);
      if (d.method === 'Log.entryAdded' && p.entry.level === 'error') critical.push(p.entry.text);
      if (d.method === 'Inspector.targetCrashed') critical.push('page crashed');
    };
    const send = (method, params = {}) => new Promise((ok, no) => {
      const i = ++id, timer = setTimeout(() => no(new Error('timeout ' + method)), 30000);
      pending.set(i, r => { clearTimeout(timer); r.error ? no(new Error(method + ': ' + r.error.message)) : ok(r.result); });
      ws.send(JSON.stringify({ id: i, method, params }));
    });
    const js = async expression => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
    const until = async (f, ms = 5000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await f()) return true; await sleep(50); } return false; };
    const locked = () => js('!!document.pointerLockElement');
    const key = (type, code, k, vk) => send('Input.dispatchKeyEvent', { type, code, key: k, windowsVirtualKeyCode: vk });
    const W = t => key(t, 'KeyW', 'w', 87), E = t => key(t, 'KeyE', 'e', 69), Esc = t => key(t, 'Escape', 'Escape', 27);
    const shot = async n => fs.writeFileSync(path.join(out, `${prefix}_${n}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    const pos = () => ['x', 'y', 'z'].map(k => { const n = parseFloat(state[k]); if (Number.isNaN(n)) throw new Error('bad position ' + JSON.stringify(state)); return n; });
    const mustPlay = async why => { if (state.state !== 'Playing' || !await locked()) throw new Error('not playing before: ' + why); };
    const clickPlay = async () => { // кнопка на 148 единиц выше центра, масштаб как у CanvasScaler (Expand, 1280×800)
      const [w, h] = await js('[innerWidth, innerHeight]');
      const x = w / 2, y = h / 2 - 148 * Math.min(w / 1280, h / 800), m = (type, extra) => send('Input.dispatchMouseEvent', { type, x, y, ...extra });
      await m('mouseMoved'); await sleep(150);
      await m('mousePressed', { button: 'left', buttons: 1, clickCount: 1 }); await sleep(80);
      await m('mouseReleased', { button: 'left', clickCount: 1 });
    };
    const load = async () => { const n = smokeOk, t = Date.now(); await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/index.html?smoke=1` }); return [await until(() => smokeOk > n || critical.length, 180000) && smokeOk > n, Date.now() - t]; };

    await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable'); await send('Page.bringToFront');
    // журнал захвата курсора: кто просил, что ответил браузер
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
      const say = m => console.log('LOCK ' + m + ' focus=' + document.hasFocus() + ' locked=' + !!document.pointerLockElement);
      const ask = Element.prototype.requestPointerLock, exit = Document.prototype.exitPointerLock;
      Element.prototype.requestPointerLock = function (...a) { say('request activation=' + navigator.userActivation.isActive); const r = ask.apply(this, a); r?.then(() => say('granted'), e => say('denied ' + e.name + ': ' + e.message)); return r; };
      Document.prototype.exitPointerLock = function () { say('exit'); return exit.call(this); };
      document.addEventListener('pointerlockchange', () => say('change'));
      for (const t of ['blur', 'focus']) window.addEventListener(t, () => say('window ' + t));
    })()` });
    const [ok, ms] = await load();
    check('load and SMOKE_OK', ok, `${ms} ms; ${start}`);
    check('version, platform, pipeline', /unity=6000\.3\.30f1 platform=WebGLPlayer pipeline=UniversalRenderPipelineAsset /.test(start));
    check('font has every RU and EN character', / missing=0$/.test(font), font);
    await shot('start');
    if (!ok) throw new Error('game did not start: ' + critical[0]);

    await W('keyDown'); await sleep(700); await W('keyUp');
    check('no input and no lock before click', state.state === 'Paused' && !await locked() && pos()[2] === -10, `z=${state.z}`);
    await clickPlay();
    check('click captures the pointer', await until(async () => state.state === 'Playing' && await locked()), JSON.stringify(state));

    // мышь: сдвиг на 10 пикселей — один градус
    let mx = 640, my = 300;
    const mouse = async (dx, dy) => { mx += dx; my += dy; await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: mx, y: my }); await sleep(60); };
    const yaw0 = +state.yaw;
    for (let i = 0; i < 10; i++) await mouse(12, 0);
    await sleep(300);
    const yaw1 = +state.yaw;
    check('mouse turns the view', Math.abs(yaw1 - yaw0) >= 8, `yaw ${yaw0} -> ${yaw1}`);
    const aim = async () => { for (let i = 0; i < 40; i++) { const d = ((+state.yaw + 180) % 360) - 180; if (Math.abs(d) < 1) return true; await mouse(-Math.sign(d) * (Math.abs(d) > 3 ? 20 : 5), 0); await sleep(120); } return false; };
    const aimed = await aim();
    for (let i = 0; i < 14; i++) await mouse(0, 20); // вниз примерно на 28 градусов: стол ниже глаз

    await W('keyDown');
    const reached = await until(() => state.target === 'table_manual_1', 90000);
    await W('keyUp'); await sleep(500);
    check('W walks from spawn to the table', aimed && reached && state.target === 'table_manual_1', `pos ${pos()} yaw ${state.yaw} target ${state.target}`);
    await shot('table');
    await E('keyDown'); await sleep(120); await E('keyUp');
    check('E uses the table, save is flushed to IndexedDB', await until(() => state.used?.includes('table_manual_1') && state.save === 'save.Ok'), `used=${state.used} save=${state.save}`);

    const stillPaused = async () => { const a = pos().join(); await W('keyDown'); await sleep(500); await W('keyUp'); return state.state === 'Paused' && !await locked() && state.menu === 'True' && pos().join() === a; };
    await key('keyDown', 'KeyS', 's', 83); await sleep(400);
    await mustPlay('Esc');
    await Esc('keyDown'); await Esc('keyUp');
    check('Esc key pauses and frees the pointer', await until(async () => state.state === 'Paused' && !await locked()));
    check('menu blocks game input', await stillPaused());
    await key('keyUp', 'KeyS', 's', 83);
    await sleep(1500);
    await clickPlay();
    check('click resumes', await until(() => state.state === 'Playing'), JSON.stringify(state));
    let p = pos().join(); await sleep(700);
    check('key released in the menu does not stick', pos().join() === p, `${p} -> ${pos()}`);

    await mustPlay('exitPointerLock');
    await js('document.exitPointerLock()');
    check('pointer released by the browser pauses', await until(() => state.state === 'Paused'));
    await sleep(1500);
    await clickPlay(); await until(() => state.state === 'Playing');
    await key('keyDown', 'KeyS', 's', 83); await sleep(300);
    await mustPlay('focus loss');
    const tab = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
    await sleep(1000);
    const hidden = await js('document.visibilityState + "/" + document.hasFocus()');
    await fetch(`http://127.0.0.1:${port}/json/close/${tab.id}`);
    await send('Page.bringToFront');
    check('focus loss (another tab) pauses', await until(() => state.state === 'Paused', 3000) && !await locked(), 'page was ' + hidden);
    await sleep(1500);
    check('return does not resume by itself', state.state === 'Paused');
    await clickPlay(); await until(() => state.state === 'Playing');
    p = pos().join(); await sleep(700);
    check('key released in another tab does not stick', state.state === 'Playing' && pos().join() === p, `${p} -> ${pos()}`);
    p = pos()[2]; await W('keyDown'); await sleep(900); await W('keyUp'); await sleep(500);
    check('W walks forward after return', pos()[2] > p, `z ${p} -> ${pos()[2]}`);
    p = pos().join(); await sleep(700);
    check('nothing is stuck after that', pos().join() === p);

    const fps = await js('new Promise(r => { let n = 0; const t = performance.now(); (function f() { n++; const d = performance.now() - t; d < 5000 ? requestAnimationFrame(f) : r(Math.round(n * 1000 / d)); })(); })');
    lines.push(`INFO requestAnimationFrame ${fps}/s (${mode === 'headless' ? 'software rendering, not a performance result' : 'capped by the display refresh rate'})`);
    await Esc('keyDown'); await Esc('keyUp'); await sleep(500);

    const fits = async () => js(`(() => { const c = document.getElementById('game'), r = c.getBoundingClientRect(), d = document.documentElement;
      return { ok: Math.abs(r.width - innerWidth) < 1 && Math.abs(r.height - innerHeight) < 1 && Math.abs(c.width - innerWidth * devicePixelRatio) < 2 && Math.abs(c.height - innerHeight * devicePixelRatio) < 2 && d.scrollWidth <= innerWidth && d.scrollHeight <= innerHeight,
        window: innerWidth + 'x' + innerHeight, canvas: c.width + 'x' + c.height }; })()`);
    let f = await fits();
    check('canvas fills the window, no scrollbars', f.ok, JSON.stringify(f));
    const { windowId } = await send('Browser.getWindowForTarget');
    for (const [width, height] of [[900, 640], [1100, 900]]) {
      await send('Browser.setWindowBounds', { windowId, bounds: { width, height } }); await sleep(1200);
      f = await fits();
      check(`resize to ${width}x${height}`, f.ok && state.screen === f.canvas, JSON.stringify(f) + ' game ' + state.screen);
    }
    await shot('resized');

    state = {};
    const [again] = await load();
    check('save is read after page reload', again && await until(() => state.used?.includes('table_manual_1') && state.save === 'save.Ok'), `used=${state.used} save=${state.save}`);
    const files = await js(`(async () => { const out = []; for (const d of await indexedDB.databases()) { if (d.name !== '/idbfs') continue;
      const db = await new Promise(r => { const q = indexedDB.open(d.name); q.onsuccess = () => r(q.result); });
      const keys = await new Promise(r => { const q = db.transaction('FILE_DATA').objectStore('FILE_DATA').getAllKeys(); q.onsuccess = () => r(q.result); }); db.close();
      out.push(...keys.map(k => k.split('/').pop())); } return out; })()`);
    check('save file exists in IndexedDB', files.includes('strigal_save.json'), files.join(', '));
    check('no console errors', !critical.length, critical.slice(0, 5).join(' | '));
    finished = true;
    ws.close();
  } catch (e) {
    failed++;
    lines.push('FAIL stopped: ' + e.message);
    console.log(lines[lines.length - 1]);
  } finally {
    lines.push(failed || !finished ? 'RESULT FAIL' : 'RESULT PASS');
    fs.writeFileSync(path.join(out, prefix + '_trace.txt'), trace.join('\n') + '\n');
    fs.writeFileSync(path.join(out, prefix + '.txt'), lines.join('\n') + '\n');
    browser.kill();
    await sleep(1500);
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }); } catch (e) { console.log('temp profile left: ' + e.code); }
    server.close();
  }
  console.log(failed ? `RESULT FAIL (${failed})` : 'RESULT PASS');
  return failed ? 1 : 0;
}
main().then(c => process.exit(c), e => { console.error('ERROR ' + e.message); process.exit(2); });
