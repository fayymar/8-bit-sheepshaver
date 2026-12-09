// Табло плана над дверью №7: стоит над дверью, показывает нужные 100 000 т, принятую массу и остаток, обновляется при сдаче
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-gl=angle'] });
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0;
  const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
  await p.goto('file://' + path.resolve(__dirname, '..', 'index3d.html') + '?q=low'); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(500);
  await p.keyboard.press('Enter'); await p.waitForTimeout(200); await p.keyboard.press('Enter'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(700);
  await p.evaluate(() => { if (!document.getElementById('modal').classList.contains('hidden')) document.getElementById('modal-ok').click(); __game.setFree(true); }); await p.waitForTimeout(300);
  const pos = await p.evaluate(() => { const v = new THREE.Vector3(), d = new THREE.Vector3(); planBoard.getWorldPosition(v); door7.getWorldPosition(d); return { bx: v.x, by: v.y, dx: d.x, dy: d.y }; });
  ok('табло стоит над дверью №7', Math.abs(pos.bx - pos.dx) < 0.3 && pos.by > pos.dy + 2.6, JSON.stringify(pos));
  const key0 = await p.evaluate(() => planBoard.userData.key);
  ok('табло нарисовано на старте', /^false:0 г:/.test(key0), key0);
  await p.evaluate(() => { __game.S.delivered = 12345678; }); await p.waitForTimeout(400);
  const key1 = await p.evaluate(() => planBoard.userData.key);
  ok('после сдачи табло обновилось (12,34 т)', key1.includes('12,34 т'), key1);
  await p.evaluate(() => { __game.S.delivered = 1e11; __game.S.flags.doorOpen = true; }); await p.waitForTimeout(400);
  const key2 = await p.evaluate(() => planBoard.userData.key);
  ok('план выполнен: табло в режиме «ДВЕРЬ ОТКРЫТА»', key2.startsWith('true:') && key2.endsWith(':100.0'), key2);
  ok('старой маленькой таблички с процентом больше нет', await p.evaluate(() => !akSign.userData.plan));
  // карточка «РЕЗЕРВ» на следующем столе: доступность покупки видна текстом, а не только цветом
  const cardTxt = coins => p.evaluate(c => { __game.S.coins = c; const t = [], f = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (s) { t.push(String(s)); return f.apply(this, arguments); };
    stations.forEach(st => { if (st.card) st.card.userData.key = ''; }); tablePriceTick(); CanvasRenderingContext2D.prototype.fillText = f; return t.join(' | '); }, coins);
  const poor = await cardTxt(0), rich = await cardTxt(1e9);
  ok('карточка резерва без денег: «НЕ ХВАТАЕТ»', /НЕ ХВАТАЕТ/.test(poor) && !/КУПИТЬ/.test(poor), poor);
  ok('карточка резерва с деньгами: «[E] КУПИТЬ»', /\[E\] КУПИТЬ/.test(rich), rich);
  ok('нет ошибок страницы', errs.length === 0, errs.slice(0, 3).join(' | '));
  console.log(fails ? `FAILED ${fails}` : 'ALL OK');
  await b.close(); process.exit(fails ? 1 : 0);
})();
