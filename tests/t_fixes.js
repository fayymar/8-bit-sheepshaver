// Пауза останавливает мир; остаток шерсти при уходе овцы (≤ порога стола) начисляется, а не теряется
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-gl=angle'] });
  const p = await (await b.newContext({ viewport: { width: 1190, height: 760 } })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  const ok = (n, c, x = '') => console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : ''));
  await p.goto('file://' + path.resolve(__dirname, '..', 'index3d.html') + '?q=low'); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(500);
  await p.keyboard.press('Enter'); await p.waitForTimeout(200); await p.keyboard.press('Enter'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(700);
  await p.evaluate(() => { document.getElementById('modal-ok').click(); __game.setFree(true); }); await p.waitForTimeout(300);

  // --- 1. пауза ---
  const g0 = await p.evaluate(() => gclock); await p.waitForTimeout(500);
  const g1 = await p.evaluate(() => gclock);
  ok('без паузы игровое время идёт', g1 > g0 + 0.05, `${g0.toFixed(2)} → ${g1.toFixed(2)}`);
  await p.evaluate(() => openPause()); await p.waitForTimeout(200);
  const g2 = await p.evaluate(() => gclock); await p.waitForTimeout(1000);
  const g3 = await p.evaluate(() => gclock);
  ok('в паузе игровое время стоит (помощники, конвейер, таймеры заданий)', g3 === g2, `${g2.toFixed(2)} → ${g3.toFixed(2)}`);
  await p.evaluate(() => closePause(false)); await p.waitForTimeout(500);
  ok('после паузы время снова идёт', (await p.evaluate(() => gclock)) > g3 + 0.05);

  // --- 2. остаток шерсти ---
  const r = await p.evaluate(() => {
    const out = {};
    for (const tm of [0, 4]) {
      S.levels = { tool: 0, bag: 6, tableModel: tm }; calcStats();
      const st = stations[0]; if (st.vox) { scene.remove(st.vox.g); st.vox = null; }
      const sh = sheep[0]; sh.mesh.visible = false; sh.state = 'onTable';
      const v = makeVoxSheep(false); v.g.position.set(st.x, TABLE_TOP, st.z); scene.add(v.g); st.vox = v; st.sheep = sh;
      S.bag = E.emptyBatch(); S.hst = E.emptyBatch();
      const full = E.harvest(1, lvl('weight'), false);
      let i = 0; while (v.alive > v.N * ST.finishThr) { if (v.hp[i] > 0) cutCube(v, i, 1, st); i++; }
      const before = S.bag.grams;
      finishSheep(st);
      out[tm] = { thr: ST.finishThr, fullG: full.grams, before, after: S.bag.grams, vox: !!st.vox };
    }
    return out;
  });
  for (const tm of ['0', '4']) {
    const x = r[tm];
    ok(`стол ${tm}: до ухода овцы в мешке < 100% (порог ${x.thr * 100}%)`, x.before < x.fullG * (1 - x.thr * 0.5), `${x.before.toFixed(1)} из ${x.fullG.toFixed(1)} г`);
    ok(`стол ${tm}: после ухода в мешке вся овца`, Math.abs(x.after - x.fullG) < x.fullG * 0.005, `${x.after.toFixed(1)} из ${x.fullG.toFixed(1)} г`);
    ok(`стол ${tm}: овца ушла со стола`, !x.vox);
  }
  // --- 3. прыжок со старта, в магазине его нет ---
  const j = await p.evaluate(async () => {
    const y0 = player.y; player.onGround = true; jump(); await new Promise(r => setTimeout(r, 250));
    shopTab = 'char'; openPanel('shop');
    const txt = document.getElementById('shop').textContent; closePanel(true);
    return { st: ST.jump, up: player.y - y0, shop: /Прыжок/.test(txt), cat: E.UPG.jump === undefined };
  });
  ok('прыжок есть со старта (0,7 м) и работает', j.st === 0.7 && j.up > 0.1, `высота ${j.st}, подъём ${j.up.toFixed(2)}`);
  ok('«Прыжка» нет ни в каталоге, ни в магазине', j.cat && !j.shop);
  // старое сохранение с купленным прыжком: монеты возвращаются
  const sv = await p.evaluate(() => { const sv = JSON.parse(JSON.stringify(S)); sv.levels = Object.assign({}, sv.levels, { jump: 2 }); sv.coins = 100; sv.phase = 'farming'; /* старые сохранения — без поля rev (ревизия 1) */ delete sv.rev; return sv; });
  await p.reload(); await p.waitForTimeout(400);
  await p.evaluate(sv => { localStorage.setItem('strigal_3d_v3_run', JSON.stringify(sv)); localStorage.removeItem('strigal_3d_v3_run.bak'); menuRender(); }, sv);
  await p.click('#m-load'); await p.waitForTimeout(700);
  const m = await p.evaluate(() => ({ coins: S.coins, jump: S.levels.jump }));
  ok('старое сохранение: за 2 уровня прыжка вернулось 3 180 монет', m.coins === 3280 && m.jump === undefined, JSON.stringify(m));
  ok('без ошибок JS', errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close();
})();
