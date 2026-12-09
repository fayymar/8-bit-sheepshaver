// Удалённый конфиг экономики (src/remote3d.js): Supabase подменён в тесте (page.route), сеть не нужна.
// Проверяет: свежий снимок применяется в меню и кладётся в кэш; без сети работает кэш; битый снимок отклоняется целиком;
// снимок, пришедший после старта игры, не меняет цены до перезапуска; ?cfg=off и автотесты без ?cfg=on в сеть не ходят.
const { chromium } = require('playwright'); const path = require('path');
const ECON = require('../src/econ3d.js');
const RPC = 'https://khwymxhnuntlhhancrur.supabase.co/rest/v1/rpc/game_config';
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-gl=angle'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); let fails = 0;
  const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
  const file = path.resolve(__dirname, '..', 'index3d.html'), base = 'file://' + file + '?q=low';
  // ответ «сервера»: mode = 'good' | 'bad' | 'err' | 'abort' | 'late'
  let mode = 'good', hits = 0, release = null;
  const good = ECON.embeddedConfig(); good.upg.bag.cost[0] = 77; good.upg.tool.cost[0] = 111; good.const.sheep_price_base = 90; good.hash = 'testhash1';
  const bad = ECON.embeddedConfig(); bad.upg.bag.value.pop(); bad.hash = 'badhash';
  await ctx.route(RPC, async route => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    hits++;
    const h = route.request().headers();
    if (!h.apikey || !/^sb_publishable_/.test(h.apikey) || h.authorization) return route.fulfill({ status: 401, headers: CORS, body: '{}' });
    if (mode === 'abort') return route.abort('failed');
    if (mode === 'err') return route.fulfill({ status: 500, headers: CORS, body: '{}' });
    if (mode === 'late') await new Promise(r => { release = r; });
    return route.fulfill({ status: 200, headers: Object.assign({ 'Content-Type': 'application/json' }, CORS), body: JSON.stringify(mode === 'bad' ? bad : good) });
  });
  const settled = () => p.waitForFunction(() => !REMOTE.st.pending, null, { timeout: 8000 });
  const fresh = async q => { await p.goto(base); await p.evaluate(() => localStorage.clear()); await p.goto(base + q); await p.waitForTimeout(200); };
  const startGame = async () => {
    await p.keyboard.press('Enter'); await p.waitForTimeout(200); await p.keyboard.press('Enter'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(600);
    await p.evaluate(() => { if (!document.getElementById('modal').classList.contains('hidden')) document.getElementById('modal-ok').click(); });
  };

  // 1. свежий снимок, игрок в меню: применяется сразу и попадает в кэш
  mode = 'good'; hits = 0; await fresh('&cfg=on'); await settled();
  let r = await p.evaluate(() => ({ src: REMOTE.st.src, hash: REMOTE.st.hash, bag: E.costOf('bag', 0), tool1: TOOLS[1].cost, sheep: E.sheepPrice(0), cache: !!localStorage.getItem(REMOTE.CACHE), err: REMOTE.st.err }));
  ok('снимок из Supabase применён в меню', r.src === 'supabase' && r.hash === 'testhash1' && r.bag === 77 && r.sheep === 90, JSON.stringify(r));
  ok('цена инструмента в TOOLS читается из нового снимка', r.tool1 === 111);
  ok('снимок сохранён в кэш, ошибок нет', r.cache && r.err === null);
  ok('запрос ушёл с публикуемым ключом, без Authorization', hits === 1, 'запросов: ' + hits);
  await startGame();
  r = await p.evaluate(() => { const it = ITEMS.find(x => x.id === 'bag'); return { started: inited, shop: it.cost(0) }; });
  ok('магазин в игре показывает цену из снимка', r.started && r.shop === 77, JSON.stringify(r));
  r = await p.evaluate(() => { openPause(); META.dev = { on: true, m: {} }; pauseView = 'dev'; renderPause(); const d = document.getElementById('dev-cfg'); return d ? d.textContent : ''; });
  ok('меню разработчика показывает источник чисел', /SUPABASE/.test(r) && /testhash/.test(r), r);

  // 2. сервер недоступен: работает кэш, ошибка видна
  mode = 'err'; await p.goto(base + '&cfg=on'); await settled();
  r = await p.evaluate(() => ({ src: REMOTE.st.src, bag: E.costOf('bag', 0), err: REMOTE.st.err }));
  ok('без сервера действует кэш последнего снимка', r.src === 'cache' && r.bag === 77 && /HTTP 500/.test(r.err), JSON.stringify(r));
  mode = 'abort'; await p.goto(base + '&cfg=on'); await settled();
  r = await p.evaluate(() => ({ src: REMOTE.st.src, bag: E.costOf('bag', 0), err: REMOTE.st.err }));
  ok('обрыв сети: кэш, игра работает', r.src === 'cache' && r.bag === 77 && !!r.err, JSON.stringify(r));

  // 3. ?cfg=off: ни кэша, ни сети
  hits = 0; await p.goto(base + '&cfg=off'); await p.waitForTimeout(300);
  r = await p.evaluate(() => ({ src: REMOTE.st.src, bag: E.costOf('bag', 0), en: REMOTE.enabled }));
  ok('?cfg=off: встроенные числа, без запросов', r.src === 'embedded' && r.bag === 48 && !r.en && hits === 0, JSON.stringify(r) + ' запросов: ' + hits);
  // автотест без ?cfg=on (navigator.webdriver) тоже не ходит в сеть
  hits = 0; await p.goto(base); await p.waitForTimeout(300);
  r = await p.evaluate(() => ({ src: REMOTE.st.src, bag: E.costOf('bag', 0) }));
  ok('в автотестах по умолчанию загрузка выключена', r.src === 'embedded' && r.bag === 48 && hits === 0, JSON.stringify(r));

  // 4. битый снимок: отклонён целиком, числа встроенные, кэш не тронут битым
  mode = 'bad'; await fresh('&cfg=on'); await settled();
  r = await p.evaluate(() => ({ src: REMOTE.st.src, bag: E.costOf('bag', 0), cap: E.valueOf('bag', 0), err: REMOTE.st.err, cache: localStorage.getItem(REMOTE.CACHE) }));
  ok('битый снимок отклонён, встроенные числа на месте', r.src === 'embedded' && r.bag === 48 && r.cap === 60 && /отклонён/.test(r.err) && r.cache === null, JSON.stringify(r));
  // битый кэш (подменён руками) выбрасывается при запуске
  mode = 'abort'; await p.evaluate(b => localStorage.setItem('strigal_3d_v3_cfg', JSON.stringify({ at: 1, cfg: b })), bad); await p.goto(base + '&cfg=on'); await settled();
  r = await p.evaluate(() => ({ src: REMOTE.st.src, bag: E.costOf('bag', 0), cache: localStorage.getItem(REMOTE.CACHE) }));
  ok('битый кэш выброшен, встроенные числа', r.src === 'embedded' && r.bag === 48 && r.cache === null, JSON.stringify(r));

  // 5. снимок пришёл, когда игра уже идёт: цены не меняются до перезапуска, снимок ждёт в кэше
  mode = 'late'; release = null; await fresh('&cfg=on');
  await p.waitForFunction(() => REMOTE.st.pending); await startGame();
  ok('игра стартовала до ответа сервера', await p.evaluate(() => inited));
  for (let i = 0; i < 50 && !release; i++) await p.waitForTimeout(50);
  release(); await settled();
  r = await p.evaluate(() => ({ bag: E.costOf('bag', 0), later: REMOTE.st.later, cache: !!localStorage.getItem(REMOTE.CACHE), d: REMOTE.describe() }));
  ok('поздний снимок не меняет цены в идущей игре', r.bag === 48 && r.later && r.cache, JSON.stringify(r));
  ok('меню разработчика сообщает, что числа сменятся при перезапуске', /СЛЕДУЮЩЕГО ЗАПУСКА/.test(r.d));
  await p.evaluate(() => save());
  mode = 'abort'; await p.goto(base + '&cfg=on'); await settled();
  r = await p.evaluate(() => ({ src: REMOTE.st.src, bag: E.costOf('bag', 0) }));
  ok('после перезапуска действуют новые числа (из кэша)', r.src === 'cache' && r.bag === 77, JSON.stringify(r));

  ok('без ошибок страницы', errs.length === 0, errs.join(' | '));
  await b.close(); process.exit(fails ? 1 : 0);
})();
