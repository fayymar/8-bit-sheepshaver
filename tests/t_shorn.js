// Овца в загоне после стрижки: клочки шерсти по бокам и хвостик спрятаны (раньше в «кубиках» они оставались белыми на розовом теле).
// У шерстяной овцы клочки того же материала, что и туловище (порода, золото, текстура). Проверяется в обоих стилях.
const { chromium } = require('playwright'); const path = require('path'); const os = require('os');
const SHOT = process.env.SHOT_DIR || os.tmpdir();
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-gl=angle'] });
  const p = await (await b.newContext({ viewport: { width: 1000, height: 650 } })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); let fails = 0;
  const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
  const url = 'file://' + path.resolve(__dirname, '..', 'index3d.html') + '?q=low';
  const start = async q => {
    await p.goto(url); await p.evaluate(() => localStorage.clear()); await p.goto(url + q); await p.waitForTimeout(400);
    await p.keyboard.press('Enter'); await p.waitForTimeout(200); await p.keyboard.press('Enter'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(600);
    await p.evaluate(() => { if (!document.getElementById('modal').classList.contains('hidden')) document.getElementById('modal-ok').click(); });
  };
  await start('&style=blocks');
  let r = await p.evaluate(() => {
    const s = __game.sheep[0], u = s.mesh.userData, puffs = u.puffs || [];
    s.ready = true; __game.applyLook(s);
    const woolly = puffs.length === 8 && puffs.every(q => q.visible && q.material === u.wool.material);
    s.kind = 'bred'; __game.applyLook(s);
    const bred = puffs.every(q => q.visible && q.material === u.wool.material);
    s.ready = false; __game.applyLook(s);
    const shorn = puffs.every(q => !q.visible);
    s.ready = true; s.kind = 'normal'; __game.applyLook(s);
    const back = puffs.every(q => q.visible && q.material === u.wool.material);
    return { n: puffs.length, woolly, bred, shorn, back };
  });
  ok('кубики: 7 клочков и хвостик запомнены', r.n === 8, 'штук ' + r.n);
  ok('кубики: у шерстяной овцы клочки из материала туловища', r.woolly && r.bred);
  ok('кубики: у остриженной клочки и хвостик спрятаны', r.shorn);
  ok('кубики: после отрастания клочки снова видны', r.back);
  // снимок: остриженная овца крупно
  await p.evaluate(() => {
    const s = __game.sheep[0]; s.ready = false; s.regrow = 999; __game.applyLook(s); for (const id of ['tut', 'toast', 'plan', 'qtrack']) { const t = document.getElementById(id); if (t) t.style.display = 'none'; }
    const pl = __game.player, tx = s.mesh.position.x, tz = s.mesh.position.z, cx = tx + 1.3, cz = tz + 1.1; pl.x = cx; pl.z = cz; pl.yaw = Math.atan2(-(tx - cx), -(tz - cz)); pl.pitch = -0.42;
  });
  await p.waitForTimeout(700); await p.screenshot({ path: path.join(SHOT, 'shorn_pen.png') });
  await start('&style=lowpoly');
  r = await p.evaluate(() => { const s = __game.sheep[0], t = s.mesh.userData.tufts; s.ready = false; __game.applyLook(s); const a = t && !t.visible; s.ready = true; __game.applyLook(s); return a && t.visible; });
  ok('low poly: пух прячется у остриженной и возвращается', r);
  ok('без ошибок JS', errs.length === 0, errs.join(' | '));
  await b.close(); process.exit(fails ? 1 : 0);
})();
