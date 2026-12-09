// Меню разработчика (пауза → «РАЗРАБОТЧИК»): вход по паролю, множители монет, веса, стрижки, отрастания и ходьбы,
// быстрые действия, значок DEV, пометка «с читами», сохранение на устройстве и закрытие доступа.
// Пароль в тест не вписан: он задаётся переменной DEV_PASS (у тестировщиков он есть); без неё проверяется только отказ.
const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-gl=angle'] });
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); let fails = 0;
  const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
  const file = path.resolve(__dirname, '..', 'index3d.html'), url = 'file://' + file + '?q=low';
  ok('пароль не лежит в сборке открытым текстом', !require('fs').readFileSync(file, 'utf8').includes(process.env.DEV_PASS || '\u0000none'));
  await p.goto(url); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(500);
  await p.keyboard.press('Enter'); await p.waitForTimeout(200); await p.keyboard.press('Enter'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(600);
  await p.evaluate(() => { if (!document.getElementById('modal').classList.contains('hidden')) document.getElementById('modal-ok').click(); __game.setFree(true); });
  await p.evaluate(() => openPause()); await p.waitForTimeout(100);
  ok('в паузе есть кнопка «РАЗРАБОТЧИК»', await p.evaluate(() => !!document.querySelector('[data-p="dev"]')));
  await p.click('[data-p="dev"]'); await p.waitForTimeout(100);
  ok('открывается окно пароля, поле в фокусе', await p.evaluate(() => document.activeElement && document.activeElement.id === 'dev-pass'));
  const muted0 = await p.evaluate(() => Sound.muted);
  await p.keyboard.type('wrong-m'); await p.keyboard.press('Enter'); await p.waitForTimeout(100);
  ok('неверный пароль: отказ и сообщение', await p.evaluate(() => !devOn() && /НЕВЕРНЫЙ ПАРОЛЬ/.test(document.getElementById('pause-view').textContent)));
  ok('ввод в поле не нажимает клавиши игры (M — звук)', await p.evaluate(m => Sound.muted === m, muted0));
  if (!process.env.DEV_PASS) { console.log('SKIP остальное: задайте DEV_PASS'); await b.close(); process.exit(fails ? 1 : 0); }
  await p.fill('#dev-pass', process.env.DEV_PASS); await p.press('#dev-pass', 'Enter'); await p.waitForTimeout(100);
  ok('верный пароль открывает меню', await p.evaluate(() => devOn() && !!document.querySelector('[data-dm="coins"]')));
  // множители: монеты 1→2→5, вес 1→2→5→10, стрижка 1→2
  const sp0 = await p.evaluate(() => ST.speed), mv0 = await p.evaluate(() => ST.move);
  for (const [id, n] of [['coins', 2], ['mass', 3], ['shear', 1], ['move', 1]]) for (let i = 0; i < n; i++) await p.click(`[data-dm="${id}"]`);
  const mul = await p.evaluate(() => ({ c: devMul('coins'), m: devMul('mass'), s: devMul('shear'), mv: devMul('move'), sp: ST.speed, move: ST.move }));
  ok('множители переключаются по шагам (монеты ×5, вес ×10, стрижка ×2, ходьба ×1.5)', mul.c === 5 && mul.m === 10 && mul.s === 2 && mul.mv === 1.5, JSON.stringify(mul));
  ok('стрижка ×2 удваивает скорость стрижки', Math.abs(mul.sp - sp0 * 2) < 1e-9, `${sp0} → ${mul.sp}`);
  ok('ходьба ×1.5 ускоряет игрока', Math.abs(mul.move - mv0 * 1.5) < 1e-9, `${mv0} → ${mul.move}`);
  // сдача на АК45: доход ×5, масса ×10 к обычному расчёту
  const acc = await p.evaluate(() => { const bt = { vol: 360, grams: 400000, mu: 10 }, base = E.acceptBatch(Object.assign({}, bt), { priceLevel: ST.priceLevel, dog: ST.dogMul, auto: ST.autoMul });
    S.bag = Object.assign({}, bt); S.hst = E.emptyBatch(); const c0 = S.coins, g0 = S.delivered; acceptWool(true); return { dc: S.coins - c0, dg: S.delivered - g0, bc: base.coins, bg: base.grams }; });
  ok('сдача: монеты ×5', acc.dc === Math.floor(acc.bc * 5) && acc.bc > 0, JSON.stringify(acc));
  ok('сдача: вес ×10', Math.abs(acc.dg - acc.bg * 10) < 1e-6);
  ok('прохождение помечено «с читами»', await p.evaluate(() => S.flags.dev === true));
  await p.waitForTimeout(300);
  ok('в HUD значок DEV со списком множителей', await p.evaluate(() => { const d = document.getElementById('h-dev'); return d.style.display !== 'none' && /МОН×5/.test(d.textContent) && /ВЕС×10/.test(d.textContent); }));
  // быстрые действия
  const q = await p.evaluate(() => { const c0 = S.coins, g0 = S.delivered; document.querySelector('[data-dv="c1m"]').click(); document.querySelector('[data-dv="t1000"]').click(); return { dc: S.coins - c0, dg: S.delivered - g0 }; });
  ok('«+1M монет» и «+1 000 т веса»', q.dc === 1e6 && q.dg === 1e9, JSON.stringify(q));
  await p.evaluate(() => { sheep.forEach(s => { if (s.state === 'pen') { s.ready = false; s.regrow = 500; } }); document.querySelector('[data-dv="ready"]').click(); closePause(false); });
  await p.waitForFunction(() => sheep.filter(s => s.state === 'pen').every(s => s.ready), null, { timeout: 15000 }).catch(() => {});
  ok('«Все овцы готовы»', await p.evaluate(() => sheep.filter(s => s.state === 'pen').every(s => s.ready)));
  // перезагрузка: доступ и множители на устройстве сохраняются
  await p.evaluate(() => save()); await p.reload(); await p.waitForTimeout(500);
  ok('после перезагрузки доступ и множители остаются', await p.evaluate(() => devOn() && devMul('coins') === 5 && devMul('mass') === 10));
  await p.evaluate(() => menuRender());
  ok('в меню у сохранения пометка «С ЧИТАМИ»', await p.evaluate(() => /С ЧИТАМИ/.test(document.getElementById('m-save').textContent)));
  await p.click('#m-load'); await p.waitForTimeout(600);
  await p.evaluate(() => { __game.setFree(true); openPause(); }); await p.click('[data-p="dev"]');
  ok('после перезагрузки пароль не спрашивается', await p.evaluate(() => !document.getElementById('dev-pass') && !!document.querySelector('[data-dm="coins"]')));
  await p.click('[data-dv="reset"]');
  ok('«Все множители ×1»', await p.evaluate(() => !devActive() && devOn()));
  await p.click('[data-dv="lock"]');
  ok('«Закрыть доступ»: снова нужен пароль', await p.evaluate(() => !devOn() && !!document.getElementById('dev-pass')));
  await p.evaluate(() => closePause(false)); await p.waitForTimeout(300);
  ok('значок DEV скрыт', await p.evaluate(() => document.getElementById('h-dev').style.display === 'none'));
  ok('нет ошибок страницы', errs.length === 0, errs.slice(0, 3).join(' | '));
  console.log(fails ? `FAILED ${fails}` : 'ALL OK'); await b.close(); process.exit(fails ? 1 : 0);
})();
