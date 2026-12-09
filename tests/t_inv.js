// Панель инструментов 1..N внизу экрана (вместо инвентаря), одежды больше нет, возврат монет за старую одежду
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-gl=angle'] });
  const p = await (await b.newContext({ viewport: { width: 1190, height: 760 } })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  const ok = (n, c, x = '') => console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : ''));
  await p.goto('file://' + path.resolve(__dirname, '..', 'index3d.html') + '?q=low'); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(500);
  await p.keyboard.press('Enter'); await p.waitForTimeout(200); await p.keyboard.press('Enter'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(700);
  await p.evaluate(() => { document.getElementById('modal-ok').click(); __game.setFree(true); S.coins = 1e7; }); await p.waitForTimeout(400);
  const hb = () => p.evaluate(() => ({ n: document.querySelectorAll('#hotbar .hslot').length, on: [...document.querySelectorAll('#hotbar .hslot')].findIndex(e => e.classList.contains('on')), eq: eqTool(), name: (document.querySelector('#hotbar .hslot.on span') || {}).textContent }));

  let h = await hb();
  ok('на старте в панели одна ячейка (ножницы), она выбрана', h.n === 1 && h.on === 0 && h.name === 'Ножницы', JSON.stringify(h));
  const r = await p.evaluate(() => { const box = document.getElementById('hotbar').getBoundingClientRect(), st = document.getElementById('stage').getBoundingClientRect(); return { bottom: st.bottom - box.bottom, cx: Math.abs((box.left + box.right) / 2 - (st.left + st.right) / 2) }; });
  ok('панель внизу по центру сцены', r.bottom >= 0 && r.bottom < 20 && r.cx < 3, JSON.stringify(r));
  for (let i = 0; i < 3; i++) await p.evaluate(() => buy('tool'));
  await p.waitForTimeout(300); h = await hb();
  ok('после покупки трёх инструментов — 4 ячейки, в руках новейший', h.n === 4 && h.on === 3 && h.eq === 3, JSON.stringify(h));
  await p.keyboard.press('Digit1'); await p.waitForTimeout(250); h = await hb();
  ok('клавиша 1 — ножницы в руках', h.eq === 0 && h.on === 0 && h.name === 'Ножницы', JSON.stringify(h));
  ok('скорость стрижки — у ножниц', await p.evaluate(() => Math.abs(ST.speed - TOOLS[0].s) < 1e-9));
  await p.keyboard.press('Digit3'); await p.waitForTimeout(250); h = await hb();
  ok('клавиша 3 — бритвенный станок', h.eq === 2 && h.on === 2, JSON.stringify(h));
  await p.keyboard.press('Digit6'); await p.waitForTimeout(250); h = await hb();
  ok('клавиша 6 без купленного триммера ничего не меняет', h.eq === 2, JSON.stringify(h));
  await p.evaluate(() => document.querySelector('#hotbar [data-hot="1"]').click()); await p.waitForTimeout(250); h = await hb();
  ok('клик по ячейке выбирает инструмент', h.eq === 1 && h.on === 1);
  await p.keyboard.press('Digit4'); await p.waitForTimeout(250);
  ok('выбор лучшего инструмента сбрасывает S.equip', await p.evaluate(() => S.equip === null && eqTool() === 3));
  await p.screenshot({ path: require('os').tmpdir() + '/hotbar.png' });

  // инвентаря и одежды больше нет
  await p.keyboard.press('KeyI'); await p.waitForTimeout(300);
  ok('клавиша I ничего не открывает', await p.evaluate(() => document.getElementById('shop').classList.contains('hidden')));
  ok('в магазине нет вкладки «ОДЕЖДА»', await p.evaluate(() => !SHOP_TABS.some(t => /ОДЕЖД/.test(t.n)) && typeof WEAR === 'undefined'));
  ok('в сарае нет гардероба', await p.evaluate(() => !OBJ.wear));
  ok('в управлении: 1–N выбор инструмента, клавиши I нет', await p.evaluate(() => { openPause(); document.querySelector('#pause [data-p="controls"]').click(); const t = document.getElementById('pause-view').textContent; closePause(false); return /1.{0,3}6/.test(t) && !/\bI\b/.test(t); }));

  // старое сохранение с одеждой: монеты за вещи возвращаются
  const sv = await p.evaluate(() => { const sv = JSON.parse(JSON.stringify(S)); sv.coins = 10; sv.wearOwned = { hat1: true, boots2: true }; sv.wear = { hat: 'hat1' }; sv.ach = { fashion: 1 }; delete sv.rev; return sv; });
  await p.reload(); await p.waitForTimeout(400);
  await p.evaluate(sv => { localStorage.setItem('strigal_3d_v3_run', JSON.stringify(sv)); localStorage.removeItem('strigal_3d_v3_run.bak'); menuRender(); }, sv);
  await p.click('#m-load'); await p.waitForTimeout(700);
  const m = await p.evaluate(() => ({ coins: S.coins, w: S.wearOwned, ach: S.ach.fashion }));
  ok('старая одежда: вернулось 400 + 12 000 монет, вещи и «Модник» убраны', m.coins === 12410 && m.w === undefined && m.ach === undefined, JSON.stringify(m));
  ok('без ошибок JS', errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close();
})();
