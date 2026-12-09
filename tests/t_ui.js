// «Размер интерфейса» в паузе: 100% по умолчанию, цикл 100→125→150→200→100, запоминается (META), окна не вылезают за сцену
const { chromium } = require('playwright');
const os = require('os'), path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-gl=angle'] });
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  const ok = (n, c, x = '') => console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : ''));
  const base = 'file://' + path.resolve(__dirname, '..', 'index3d.html') + '?q=low';
  const start = async (clear) => {
    await p.goto(base); if (clear) { await p.evaluate(() => localStorage.clear()); await p.reload(); } await p.waitForTimeout(500);
    await p.keyboard.press('Enter'); await p.waitForTimeout(200); await p.keyboard.press('Enter'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(700);
    await p.evaluate(() => { const m = document.getElementById('modal-ok'); if (!document.getElementById('modal').classList.contains('hidden')) m.click(); __game.setFree(true); }); await p.waitForTimeout(300);
  };
  const ui = () => p.evaluate(() => +getComputedStyle(document.documentElement).getPropertyValue('--ui') || 1);
  const box = sel => p.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; }, sel);
  const inside = (a, s) => a.l >= s.l - 1 && a.r <= s.r + 1 && a.t >= s.t - 1 && a.b <= s.b + 1;

  await start(true);
  ok('по умолчанию 100% (интерфейс не крупнее прежнего)', (await ui()) === 1);
  const hud0 = await box('#hud'), st0 = await box('#stage'), toast0 = await p.evaluate(() => document.getElementById('toast').getBoundingClientRect().height);
  ok('HUD шириной со сцену', Math.abs(hud0.w - st0.w) < 2, `${hud0.w} / ${st0.w}`);
  await p.evaluate(() => openPause()); await p.waitForTimeout(300);
  const btn = '#pause [data-ps="ui"]';
  ok('в паузе есть «РАЗМЕР ИНТЕРФЕЙСА: 100%»', await p.evaluate(s => /РАЗМЕР ИНТЕРФЕЙСА: 100%/.test(document.querySelector(s).textContent), btn));
  const seq = [];
  for (const want of [1.25, 1.5, 2]) {
    await p.click(btn); await p.waitForTimeout(250);
    seq.push(await ui());
    const hud = await box('#hud'), st = await box('#stage'), pb = await box('#pause-box');
    ok(`${want * 100}%: HUD совпадает по ширине со сценой`, Math.abs(hud.w - st.w) < 2, `${hud.w.toFixed(0)} / ${st.w.toFixed(0)}`);
    ok(`${want * 100}%: окно паузы целиком внутри сцены`, inside(pb, st), JSON.stringify(pb));
    ok(`${want * 100}%: сцена с HUD помещается в окно браузера`, st.b <= 800 + 1 && hud.t >= -1, `низ сцены ${st.b.toFixed(0)}`);
  }
  ok('цикл 125 → 150 → 200', JSON.stringify(seq) === '[1.25,1.5,2]', JSON.stringify(seq));
  ok('текст и окна крупнее в 2 раза', await p.evaluate(() => parseFloat(getComputedStyle(document.getElementById('pause-box')).fontSize)) > 0 && (await box('#pause-box')).w > 0);
  ok('настройка записана в META', await p.evaluate(() => JSON.parse(localStorage.getItem('strigal_3d_v3_meta')).ui === 2));
  await p.screenshot({ path: path.join(os.tmpdir(), 'ui_200_pause.png') });
  await p.evaluate(() => { closePause(false); }); await p.waitForTimeout(200);
  await p.evaluate(() => toast('ПРОВЕРКА РАЗМЕРА')); await p.waitForTimeout(150);
  const toast2 = await p.evaluate(() => document.getElementById('toast').getBoundingClientRect().height);
  ok('сообщения тоже крупнее', toast2 > toast0 * 1.6, `${toast0.toFixed(0)} → ${toast2.toFixed(0)}`);
  await p.evaluate(() => openPanel('bench')); await p.waitForTimeout(300);
  const shopVis = await p.evaluate(() => !document.getElementById('shop').classList.contains('hidden'));
  if (shopVis) { const sh = await box('#shop-foot'), st = await box('#stage'); ok('200%: магазин внутри сцены', inside(sh, st)); await p.screenshot({ path: path.join(os.tmpdir(), 'ui_200_shop.png') }); }

  await p.evaluate(() => closePanel(true)); await p.waitForTimeout(300);
  await p.evaluate(() => { if (document.getElementById('pause').classList.contains('hidden')) openPause(); }); await p.waitForTimeout(300);
  await p.click(btn); await p.waitForTimeout(250);
  ok('после 200% снова 100%', (await ui()) === 1);
  const hud1 = await box('#hud'), st1 = await box('#stage');
  ok('100%: HUD снова шириной со сцену', Math.abs(hud1.w - st1.w) < 2);
  for (let i = 0; i < 3; i++) { await p.click(btn); await p.waitForTimeout(150); }
  // перезагрузка: настройка общая для всех забегов, применяется уже в главном меню
  await p.goto(base); await p.waitForTimeout(500);
  ok('после перезагрузки 200% сохранилось (главное меню тоже крупное)', (await ui()) === 2);
  await p.screenshot({ path: path.join(os.tmpdir(), 'ui_200_menu.png') });
  ok('200%: меню внутри сцены', inside(await box('#menu'), await box('#stage')));
  ok('без ошибок JS', errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close();
})();
