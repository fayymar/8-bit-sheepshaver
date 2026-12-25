// Ручной цикл M2 в Web-сборке настоящим вводом браузера (DevTools): node web_cycle.js <webDir> <outDir> [headless|headed] [chrome|edge] [cycle|tools]
// tools — тестовый режим M3 (?tools=1): панель 1–6, срез и мотор каждого инструмента, сейв игрока не тронут.
// Edge в чистом профиле открывает окно edge://sync-confirmation-dialog, оно забирает фокус и ломает захват мыши: синхронизация отключена, вкладка ищется по адресу.
// Игра с ?smoke=1 только сообщает своё состояние; ходьбу, мышь, колесо и кнопки подаёт этот скрипт. Ручную игру не заменяет.
const { spawn } = require('child_process'), fs = require('fs'), path = require('path'), os = require('os');
const serve = require('../smoke/serve');
const [dir, out, mode = 'headless', browserName = 'chrome', scenario = 'cycle'] = process.argv.slice(2);
const exe = { edge: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', chrome: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' }[browserName];
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  if (!dir || !out || !fs.existsSync(path.join(dir, 'index.html'))) throw new Error('no web build in ' + dir);
  fs.mkdirSync(out, { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'strigal-cycle-')), server = await serve(dir);
  const args = ['--remote-debugging-port=0', '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-features=msImplicitSignin',
    '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--window-size=1280,800', 'about:blank'];
  if (mode === 'headless') args.unshift('--headless=new', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist');
  const browser = spawn(exe, args, { stdio: 'ignore' });
  const prefix = `${scenario}_${browserName}_${mode}`, lines = [`browser=${browserName} mode=${mode}`];
  let failed = 0, finished = false;
  const say = l => { lines.push(l); console.log(l); };
  const check = (name, ok, detail = '') => { if (!ok) failed++; say(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ': ' + detail : ''}`); if (!ok) throw new Error('stopped at: ' + name); };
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
    let id = 0, s = {}, smokeOk = 0, version = 0;
    const pending = new Map(), critical = [];
    ws.onmessage = e => {
      const d = JSON.parse(e.data), p = d.params;
      if (d.id) return pending.get(d.id)(d);
      if (d.method === 'Runtime.consoleAPICalled') {
        const line = p.args.map(a => a.value ?? a.description).join(' ');
        if (line.startsWith('SMOKE_STATE ')) { s = Object.fromEntries(line.trim().split('\n')[0].split(' ').slice(1).map(kv => kv.split('='))); version++; }
        if (line.startsWith('SMOKE_OK')) smokeOk++;
        if (line.startsWith('INPUT_EVENT')) say(`INFO ${new Date().toTimeString().slice(0, 8)} ${line}`);
        if (p.type === 'error' || p.type === 'assert' || /Exception:/.test(line)) critical.push(line.split('\n')[0]);
      }
      if (d.method === 'Runtime.exceptionThrown') critical.push((p.exceptionDetails.exception?.description || p.exceptionDetails.text).split('\n')[0]);
      if (d.method === 'Log.entryAdded' && p.entry.level === 'error') critical.push(p.entry.text);
    };
    const send = (method, params = {}) => new Promise((ok, no) => {
      const i = ++id, timer = setTimeout(() => no(new Error('timeout ' + method)), 30000);
      pending.set(i, r => { clearTimeout(timer); r.error ? no(new Error(method + ': ' + r.error.message)) : ok(r.result); });
      ws.send(JSON.stringify({ id: i, method, params }));
    });
    const js = async expression => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
    const until = async (f, ms = 5000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await f()) return true; await sleep(30); } return false; };
    const shot = async n => fs.writeFileSync(path.join(out, `${prefix}_${n}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    const num = k => { const n = parseFloat(s[k]); if (Number.isNaN(n)) throw new Error('bad ' + k + ' ' + JSON.stringify(s)); return n; };

    // ---------- ввод ----------
    let mx = 640, my = 300, left = false;
    const mouse = (type, extra = {}) => send('Input.dispatchMouseEvent', { type, x: mx, y: my, buttons: left ? 1 : 0, ...extra });
    const move = async (dx, dy) => { mx += dx; my += dy; await mouse('mouseMoved', { button: left ? 'left' : 'none' }); };
    const press = async on => { if (on === left) return; left = on; await mouse(on ? 'mousePressed' : 'mouseReleased', { button: 'left', clickCount: 1 }); };
    const key = (type, k) => send('Input.dispatchKeyEvent', { type, code: (k >= '0' && k <= '9' ? 'Digit' : 'Key') + k.toUpperCase(), key: k, windowsVirtualKeyCode: k.toUpperCase().charCodeAt(0) });
    const tap = async k => { await key('keyDown', k); await sleep(150); await key('keyUp', k); await sleep(150); };
    const fresh = async () => { const v = version; await until(() => version > v, mode === 'headless' ? 1500 : 400); };
    const wrap = a => ((a + 540) % 360) - 180;
    /** Один шаг мыши к углам; 0,1 градуса на пиксель. */
    const turn = async (yaw, pitch, max, tolerance) => {
      const dy = wrap(yaw - num('yaw')), dp = pitch - num('pitch');
      if (Math.abs(dy) < tolerance && Math.abs(dp) < tolerance) return true;
      const k = Math.min(1, max / Math.hypot(dy, dp)) * 0.9 * 10;
      await move(Math.round(dy * k) || Math.sign(dy) * (Math.abs(dy) >= tolerance), Math.round(dp * k) || Math.sign(dp) * (Math.abs(dp) >= tolerance));
      await fresh();
      return false;
    };
    const angles = (x, y, z) => { const dx = x - num('x'), dz = z - num('z'), h = y - num('y') - 1.65; return [Math.atan2(dx, dz) * 180 / Math.PI, -Math.atan2(h, Math.hypot(dx, dz)) * 180 / Math.PI]; };
    const look = async (x, y, z) => { for (let i = 0; i < 120; i++) if (await turn(...angles(x, y, z), 20, 1)) return; throw new Error(`cannot look at ${x},${y},${z}: ${JSON.stringify(s)}`); };
    const far = (x, z) => Math.hypot(x - num('x'), z - num('z'));
    const walk = async (x, z) => {
      const eye = () => num('y') + 1.65;
      await look(x, eye(), z);
      await key('keyDown', 'w');
      const t = Date.now();
      while (far(x, z) > 0.35 && Date.now() - t < 60000) { if (far(x, z) > 1) await turn(...angles(x, eye(), z), 10, 1.5); await sleep(15); }
      await key('keyUp', 'w');
      await sleep(400);
      if (far(x, z) > 0.9) throw new Error(`cannot walk to ${x},${z}: ${JSON.stringify(s)}`);
    };
    const use = async (x, y, z, target) => { await look(x, y, z); if (!await until(() => s.target === target, 3000)) throw new Error(`no target ${target}: ${JSON.stringify(s)}`); await tap('e'); };
    const play = async () => { await send('Page.bringToFront'); // кнопка на 148 единиц выше центра (Expand, 1280×800)
      const [w, h] = await js('[innerWidth, innerHeight]');
      mx = w / 2; my = h / 2 - 148 * Math.min(w / 1280, h / 800);
      await mouse('mouseMoved'); await sleep(150); await press(true); await sleep(80); await press(false);
      return until(async () => s.state === 'Playing' && await js('!!document.pointerLockElement'));
    };
    const load = async (query = scenario === 'tools' ? '&tools=1' : '') => { const n = smokeOk; s = {}; await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/index.html?smoke=1${query}` }); return await until(() => smokeOk > n, 180000) && until(() => s.state); };
    let wheels = 0;
    const wheel = async () => { wheels++; await mouse('mouseWheel', { deltaX: 0, deltaY: 100 }); await sleep(400); };
    const fetchSheep = async (x, target, stand) => {
      await walk(-3.4, 4);
      await walk(-7.4, 4);
      if (Math.abs(stand + 7.4) > 0.5) await walk(stand, 4);
      await use(...target, x);
      check('sheep follows ' + x, await until(() => s.led !== '-', 3000));
      await walk(-7.4, 4); await walk(-3.4, 4); await walk(0, 5.8);
      await until(() => s.led === 'InTransit', 10000);
      await use(0, 0.8, 7.1, 'table_manual_1');
      check('sheep is on the table ' + x, await until(() => s.table === x && s.aim !== '-', 5000));
    };
    /** Экран магазина: E у прилавка, клик по карточке и по кнопке, E — обратно в игру. */
    const click = async name => {
      const at = Object.fromEntries((s.ui || '').split(',').map(x => { const [n, x1, y1] = x.split(':'); return [n, [+x1, +y1]]; }))[name];
      if (!at) throw new Error('no button ' + name);
      const [w, h] = await js('[innerWidth, innerHeight]');
      mx = Math.round(at[0] * w); my = Math.round(at[1] * h);
      await mouse('mouseMoved'); await sleep(200); await press(true); await sleep(150); await press(false); await sleep(200);
    };
    const buy = async id => {
      await use(7.5, 1, -3, 'shop_main');
      check('E opens the shop and frees the cursor', await until(async () => s.state === 'Browsing' && s.ui && !await js('!!document.pointerLockElement')));
      await click(id);
      check('card is selected: ' + id, await until(() => s.shop === id), `block=${s.block}`);
      await click('buy');
      await until(() => s.block !== 'None');
      await shot('shop');
      await tap('e');
      check('E returns to the game with the cursor captured', await until(async () => s.state === 'Playing' && await js('!!document.pointerLockElement')), s.state);
    };
    /** Стричь, пока stop не вернёт true. */
    const shear = async stop => {
      const t = Date.now();
      let grams = s.grams, cutAt = t;
      while (!stop()) {
        if (s.grams !== grams) { grams = s.grams; cutAt = Date.now(); }
        // прицел в пределах допуска, но срез не идёт: навестись точнее
        const tolerance = Date.now() - cutAt > 3000 ? 0.3 : 1.5;
        if (Date.now() - t > 400000) throw new Error('shearing takes too long: ' + JSON.stringify(s));
        await press(true);
        if (s.aim === '-') { await wheel(); continue; }
        const [yaw, pitch] = s.aim.split(',').map(Number);
        if (await turn(yaw, pitch, 6, tolerance)) await sleep(60);
      }
      await press(false);
      return ((Date.now() - t) / 1000).toFixed(0);
    };

    await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable'); await send('Page.bringToFront');
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `const seen = n => () => console.log('INPUT_EVENT ' + n + ' hasFocus=' + document.hasFocus() + ' visible=' + document.visibilityState + ' locked=' + !!document.pointerLockElement);
      for (const n of ['blur', 'focus']) addEventListener(n, seen(n)); for (const n of ['pointerlockchange', 'visibilitychange']) document.addEventListener(n, seen(n));
      window.__wheel = []; addEventListener('wheel', e => setTimeout(() => __wheel.push(e.defaultPrevented)), { passive: true });` });
    check('load', await load());
    const doc = await js('({ focus: document.hasFocus(), visible: document.visibilityState })');
    check('click captures the pointer', await play(), JSON.stringify(doc));
    if (scenario === 'tools') {
      check('six tools in the test mode', s.tools.split(',').length === 6 && s.save === 'save.test', s.tools);
      await walk(-3.4, 4);
      await use(-5, 0.9, 4, 'pen_main');
      await sleep(700);
      await fetchSheep('sheep_004', [-9.8, 0.7, 2.4], -9.8);
      const ids = ['shears_spring', 'clipper_mechanical', 'clipper_electric', 'clipper_pro', 'clipper_industrial', 'shearing_system'];
      const aim = async () => { for (let i = 0; i < 60; i++) { if (s.aim === '-') { await wheel(); continue; } if (await turn(...s.aim.split(',').map(Number), 10, 1.5)) return; } throw new Error('cannot aim'); };
      for (let i = 0; i < 6; i++) {
        await tap(String(i + 1));
        check('key ' + (i + 1) + ' selects ' + ids[i], await until(() => s.tool === ids[i], 2000), s.tool);
        await aim();
        const g = num('grams');
        await press(true);
        const cut = await until(() => num('grams') > g || s.table === '-', 5000);
        const motor = s.motor;
        await shot('tool_' + (i + 1));
        if (i === 2) { // смена с зажатой кнопкой
          await tap('1');
          const held = s.grams;
          await sleep(700);
          check('switching stops the cut until the next press', s.grams === held && s.motor === 'False' && s.tool === ids[0], `${held} -> ${s.grams}`);
        }
        await press(false);
        check('tool ' + (i + 1) + ' cuts, motor ' + (i > 0), cut && motor === (i > 0 ? 'True' : 'False'));
        check('motor stops on release', await until(() => s.motor === 'False', 1000));
      }
      if (s.table !== '-') await shear(() => s.table === '-');
      check('sheep cut by six tools gives exactly 2000 g', s.bag === '2000', s.bag);
      check('normal game after the test mode', await load(''));
      check('player save is not touched', s.tools === ids[0] && s.coins === '0' && s.bag === '0', `tools=${s.tools} coins=${s.coins} bag=${s.bag}`);
      check('no console errors', !critical.length, critical.slice(0, 5).join(' | '));
      finished = true;
      ws.close();
      console.log(failed ? 'RESULT FAIL' : 'RESULT PASS');
      return failed ? 1 : 0;
    }
    await walk(-3.4, 4);
    await use(-5, 0.9, 4, 'pen_main');
    await sleep(700);
    await fetchSheep('sheep_004', [-9.8, 0.7, 2.4], -9.8);
    await shear(() => num('shorn') >= 450);
    await sleep(2600); // короткие срезы пишутся не чаще раза в 2 с
    check('progress is saved to IndexedDB', await until(() => s.save === 'save.Ok'), `shorn=${s.shorn} bag=${s.bag}`);
    await shot('half');
    const before = { shorn: s.shorn, bag: s.bag, table: s.table };
    check('reload in the middle of shearing', await load());
    check('wool, bag and sheep are the same after reload', Object.keys(before).every(k => s[k] === before[k]), JSON.stringify(before) + ' -> ' + JSON.stringify({ shorn: s.shorn, bag: s.bag, table: s.table }));
    check('click captures the pointer again', await play());
    await walk(0, 0); await walk(0, 5.8); await look(0, 1.2, 7.1);
    await shear(() => s.table === '-');
    check('first sheep gives exactly 2000 g', s.bag === '2000', s.bag);
    await walk(0, 4);
    await walk(-3.4, 4);
    if (await (async () => { await look(-5, 0.9, 4); return until(() => s.target === 'pen_main', 1500); })()) await tap('e'); // калитка после загрузки закрыта
    await sleep(700);
    await fetchSheep('sheep_005', [-9.8, 0.7, 5.6], -9.8);
    say(`INFO second sheep sheared in ${await shear(() => s.table === '-')} s (script time)`);
    check('second sheep: 4000 g', s.bag === '4000', s.bag);
    await fetchSheep('sheep_001', [-7.2, 0.7, 2.4], -7.4);
    await shear(() => s.bag === '5000');
    const part = s.shorn;
    check('full bag stops the cut', Math.abs(part - 500) < 5, 'shorn=' + part);
    await press(true); await sleep(1500); await press(false);
    check('nothing is cut into a full bag', s.shorn === part && s.bag === '5000');
    await shot('bag_full');
    await walk(0, 4); await walk(9, 4.8);
    await use(9, 1, 7, 'intake_ak45');
    check('delivery pays', await until(() => s.coins === '50' && s.fact === '5000' && s.bag === '0'), `coins=${s.coins} fact=${s.fact} bag=${s.bag}`);
    await tap('e'); await sleep(300);
    check('second E pays nothing', s.coins === '50' && s.fact === '5000');
    await shot('delivery');
    await walk(5.4, -3);
    await buy('shear_speed');
    check('purchase', await until(() => s.sharp === 'True' && s.coins === '10'), `coins=${s.coins}`);
    await walk(0, -3); await walk(0, 5.8); await look(0, 1.2, 7.1);
    check('progress waited for the player', s.shorn === part, s.shorn);
    await shear(() => s.table === '-');
    check('mass adds up: 3 sheep = 6000 g', +s.bag + +s.fact === 6000, `bag=${s.bag} fact=${s.fact}`);
    const w = await js('({ all: __wheel.length, stopped: __wheel.filter(Boolean).length, y: scrollY + document.documentElement.scrollTop })');
    check('wheel turns the table and does not scroll the page', wheels > 0 && w.all > 0 && w.all === w.stopped && w.y === 0, JSON.stringify(w));
    await until(() => s.save === 'save.Ok');
    const end = { bag: s.bag, coins: s.coins, fact: s.fact, sharp: s.sharp };
    await sleep(2500);
    check('reload at the end', await load());
    check('coins, mass and purchase are the same after reload', Object.keys(end).every(k => s[k] === end[k]), JSON.stringify(end));
    check('no console errors', !critical.length, critical.slice(0, 5).join(' | '));
    finished = true;
    ws.close();
  } catch (e) { failed++; say('FAIL ' + e.message); } finally {
    lines.push(failed || !finished ? 'RESULT FAIL' : 'RESULT PASS');
    fs.writeFileSync(path.join(out, prefix + '.txt'), lines.join('\n') + '\n');
    browser.kill();
    await sleep(1500);
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }); } catch (e) { console.log('temp profile left: ' + e.code); }
    server.close();
  }
  console.log(failed ? 'RESULT FAIL' : 'RESULT PASS');
  return failed ? 1 : 0;
}
main().then(c => process.exit(c), e => { console.error('ERROR ' + e.message); process.exit(2); });
