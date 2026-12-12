// Декор (цветы, трава, камни, кусты, грибы) не стоит на тропинках — в обоих стилях графики.
// Раньше отрезок тропинки к сараю (z от −5 до −2) не был исключён: в low poly на нём вырастали куст, камень и трава.
// Позиции берутся из __game.decor(): cube — [x, z, отступ, виден], lp — [x, z, отступ]; тропинки — [ширина, длина, x, z].
const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-gl=angle'] });
  const p = await (await b.newContext({ viewport: { width: 1000, height: 650 } })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); let fails = 0;
  const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
  const url = 'file://' + path.resolve(__dirname, '..', 'index3d.html') + '?q=low';
  const check = () => p.evaluate(() => {
    const D = __game.decor(), on = (x, z, m) => D.paths.some(([w, d, px, pz]) => Math.abs(x - px) <= w / 2 + m && Math.abs(z - pz) <= d / 2 + m);
    return { cubeShown: D.cube.filter(e => e[3]).length, cubeBad: D.cube.filter(e => e[3] && on(e[0], e[1], e[2])).length, cubeHidden: D.cube.filter(e => !e[3]).length,
      lp: D.lp.length, lpBad: D.lp.filter(e => on(e[0], e[1], e[2])).length, lpOnRoad: D.lp.filter(e => on(e[0], e[1], 0)).length,
      barnRoad: D.cube.filter(e => e[3] && on(e[0], e[1], 0)).length };
  });
  const start = async q => {
    await p.goto(url); await p.evaluate(() => localStorage.clear()); await p.goto(url + q); await p.waitForTimeout(400);
    await p.keyboard.press('Enter'); await p.waitForTimeout(200); await p.keyboard.press('Enter'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(600);
  };
  await start('&style=blocks');
  let r = await check();
  ok('кубики: декор построен', r.cubeShown > 500, 'видно ' + r.cubeShown);
  ok('кубики: ничего на тропинках с отступом', r.cubeBad === 0 && r.barnRoad === 0, 'плохих ' + r.cubeBad + ', спрятано ' + r.cubeHidden);
  await start('&style=lowpoly');
  r = await check();
  ok('low poly: декор построен', r.lp > 600, 'штук ' + r.lp);
  ok('low poly: ничего на тропинках с отступом', r.lpBad === 0 && r.lpOnRoad === 0, 'плохих ' + r.lpBad);
  ok('без ошибок JS', errs.length === 0, errs.join(' | '));
  await b.close(); process.exit(fails ? 1 : 0);
})();
