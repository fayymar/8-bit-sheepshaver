// Золотые овцы v3 (docs/golden-sheep-v3.md, раздел «Проверки при реализации»)
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-gl=angle'] });
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0;
  const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
  const url = 'file://' + path.resolve(__dirname, '..', 'index3d.html') + '?q=low';
  const fresh = async () => {
    await p.goto(url); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(500);
    await p.keyboard.press('Enter'); await p.waitForTimeout(200); await p.keyboard.press('Enter'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(700);
    await p.evaluate(() => { if (!document.getElementById('modal').classList.contains('hidden')) document.getElementById('modal-ok').click(); __game.setFree(true); }); await p.waitForTimeout(300);
  };
  const reloadLoad = async (sv) => {
    await p.reload(); await p.waitForTimeout(400);
    await p.evaluate(sv => { if (sv) { localStorage.setItem('strigal_3d_v3_run', JSON.stringify(sv)); localStorage.removeItem('strigal_3d_v3_run.bak'); } menuRender(); }, sv || null);
    await p.click('#m-load'); await p.waitForTimeout(800);
    await p.evaluate(() => { if (!document.getElementById('modal').classList.contains('hidden')) document.getElementById('modal-ok').click(); __game.setFree(true); }); await p.waitForTimeout(200);
  };
  const goldCount = () => p.evaluate(() => sheep.filter(s => s.golden).length);

  // 1. Гарантированная первая золотая: только после письма, один раз, не повторяется после перезагрузки
  await fresh();
  ok('до письма «Золотая овца» золотых нет и шанс 0', (await goldCount()) === 0 && await p.evaluate(() => E.goldChance(goldOpen(), lvl('sniff')) === 0));
  await p.evaluate(() => { S.levels.tool = 2; S.equip = null; calcStats(); checkLetters(); }); await p.waitForTimeout(400);
  ok('после письма появилась ровно одна золотая, флаг записан', (await goldCount()) === 1 && await p.evaluate(() => S.flags.goldFirst === true), String(await goldCount()));
  await p.waitForTimeout(500);
  ok('гарантия не срабатывает повторно в той же игре', (await goldCount()) === 1);
  await p.evaluate(() => save()); await reloadLoad();
  ok('после перезагрузки: та же одна золотая (сохранилась), новая гарантированная не появилась', (await goldCount()) === 1 && await p.evaluate(() => S.flags.goldFirst === true), String(await goldCount()));

  // 2. Шанс по уровням Нюха: 2/3/4/5%, не выше 5% даже при уровне > 3; текст магазина
  const ch = await p.evaluate(() => [0, 1, 2, 3, 4, 5].map(l => { S.levels.sniff = l; return Math.round(E.goldChance(goldOpen(), lvl('sniff')) * 1000) / 10; }));
  ok('шанс в игре по уровням: 2 / 3 / 4 / 5 / 5 / 5%', JSON.stringify(ch) === '[2,3,4,5,5,5]', JSON.stringify(ch));
  const shop = await p.evaluate(() => { S.levels.dog = 1; S.levels.sniff = 1; S.coins = 1e6; calcStats(); shopTab = 'pet'; openPanel('shop'); const t = document.getElementById('shop').textContent; closePanel(true); return t; });
  ok('магазин показывает текущий и следующий шанс («3%», «3% → 4%»)', /Шанс золотой овцы: 3%/.test(shop) && /3% → 4%/.test(shop));
  // статистика: одна проверка на полное отрастание, частота ≈ шансу
  const freq = await p.evaluate(() => { S.levels.sniff = 3; let g = 0; const n = 40000; for (let i = 0; i < n; i++) if (Math.random() < E.goldChance(goldOpen(), lvl('sniff'))) g++; return g / n; });
  ok('частота на уровне 3 ≈ 5% (40 000 проверок)', Math.abs(freq - 0.05) < 0.006, (freq * 100).toFixed(2) + '%');

  // 3. Автоматика не стрижёт и не дорезает золотую (подмастерья ×5, роботизированный стол, АВТОФЕРМА)
  await p.evaluate(() => {
    Object.assign(S.levels, { tool: 5, tables: 3, tableModel: 4, helpers: 5, logistics: 2, conveyor: 4, auto: 1, dog: 1, dogTrain: 3, bag: 6, pen: 6 });
    S.owned = 30; S.equip = null; syncWorld();
    for (const st of stations) if (st.vox) finishSheep(st);
    const sh = sheep.find(s => s.state === 'pen'); sh.ready = true; sh.golden = true; applyLook(sh); sh.x = stations[0].x; sh.z = stations[0].z + 0.5;
    sendToStation(sh, stations[0]);
  });
  await p.waitForTimeout(1500);
  const a0 = await p.evaluate(() => ({ on: !!(stations[0].vox && stations[0].vox.golden), sheared: S.sheared }));
  ok('золотая на столе 1', a0.on);
  await p.waitForTimeout(10000);
  const a1 = await p.evaluate(() => { const v = stations[0].vox; let other = 0; for (const st of stations.slice(1)) if (st.vox) other += [...st.vox.by].filter(x => x === 2).length;
    return { alive: v && v.alive, N: v && v.N, golden: v && v.golden, auto: [...(v ? v.by : [])].filter(x => x === 2).length, sheared: S.sheared, other }; });
  ok('за 10 с подмастерья (АВТОФЕРМА) не срезали с золотой ни клетки', a1.golden && a1.alive === a1.N && a1.auto === 0, JSON.stringify(a1));
  ok('обычные овцы при этом стригутся подмастерьями на других столах', a1.sheared > a0.sheared || a1.other > 0, `остр. ${a0.sheared} → ${a1.sheared}, клеток ${a1.other}`);
  // роботизированный стол дорезает обычную при 12%, а золотую — нет (только общий порог 4%)
  const r = await p.evaluate(() => { S.levels.logistics = 0; calcStats(); const st = stations[0], v = st.vox; const bag0 = S.bag.grams; /* курьер не должен увезти мешок во время замера */ const g0 = S.stat.gold || 0;
    const keep = Math.ceil(v.N * 0.1); for (let i = 0; i < v.N - keep; i++) cutCube(v, i, 1, st); return { bag0, g0, left: v.alive / v.N }; });
  await p.waitForTimeout(800);
  const r1 = await p.evaluate(() => ({ still: !!(stations[0].vox && stations[0].vox.golden) }));
  ok('10% золотой шерсти: роботизированный стол не завершил стрижку', r1.still, (r.left * 100).toFixed(1) + '%');
  const r2 = await p.evaluate(() => { const st = stations[0], v = st.vox, sh = st.sheep; for (let i = 0; i < v.N; i++) if (v.hp[i] > 0 && v.alive > v.N * 0.03) cutCube(v, i, 1, st); return { sh: sheep.indexOf(sh) }; });
  await p.waitForTimeout(600);
  const r3 = await p.evaluate(([bag0, g0, k]) => { const sh = sheep[k]; return { gold: sh.golden, stat: (S.stat.gold || 0) - g0, grams: S.bag.grams - bag0, need: E.harvest(1, lvl('weight'), true).grams, off: !stations[0].vox || !stations[0].vox.golden }; }, [r.bag0, r.g0, r2.sh]);
  ok('ниже 4% стрижка завершилась, овца снова обычная, засчитана 1 золотая', r3.off && !r3.gold && r3.stat === 1, JSON.stringify(r3));
  ok('в мешок пришла масса ровно ×10 от обычной овцы (без двойного умножения)', r3.grams <= r3.need + 1e-3 && r3.grams > r3.need * 0.999, `${r3.grams} / ${r3.need}`);

  // 4. Ручная стрижка золотой любым инструментом
  const tools = await p.evaluate(() => {
    const out = []; const st = stations[2];
    for (let L = 0; L <= 5; L++) {
      S.levels.tool = L; S.equip = null; calcStats(); S.bag.vol = 0;
      if (st.vox) finishSheep(st);
      const v = makeVoxSheep(true); v.g.position.set(st.x, TABLE_TOP, st.z); scene.add(v.g); st.vox = v; st.sheep = sheep.find(s => s.state === 'pen');
      const eye = new THREE.Vector3(st.x, 1.62, st.z + 1.45), C0 = new THREE.Vector3(st.x, TABLE_TOP + v.cy, st.z);
      mouse.down = true; const dt = 1 / 60;
      for (let f = 0; f < 240; f++) { v.g.rotation.y += 2.2 * dt; S.bag.vol = 0; const dir = C0.clone().add(new THREE.Vector3(0, Math.sin(f * 0.15) * 0.25, 0)).sub(eye).normalize();
        player.yaw = Math.atan2(-dir.x, -dir.z); player.pitch = Math.asin(dir.y); camera.position.copy(eye); camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ'); camera.updateMatrixWorld(true); manualShear(dt); }
      mouse.down = false; out.push(v.N - v.alive);
      scene.remove(v.g); st.vox = null; st.sheep = null;
    }
    return out;
  });
  ok('каждым из 6 инструментов игрок вручную срезает золотую шерсть', tools.every(n => n > 0), JSON.stringify(tools));

  // 5. Несколько золотых: под золото максимум один стол, обычная подача не ломается
  await p.evaluate(() => { for (const st of stations) if (st.vox) finishSheep(st); S.levels.tool = 5; S.equip = null; calcStats();
    sheep.filter(s => s.state === 'pen').slice(0, 12).forEach(s => { s.ready = true; s.golden = true; applyLook(s); });
    sheep.filter(s => s.state === 'pen' && !s.golden).forEach(s => { s.ready = true; applyLook(s); }); });
  let maxGold = 0; const s0 = await p.evaluate(() => S.sheared);
  for (let k = 0; k < 40; k++) { await p.waitForTimeout(250); maxGold = Math.max(maxGold, await p.evaluate(() => stations.filter(st => (st.sheep && st.sheep.golden) || (st.incoming && st.incoming.golden)).length)); }
  const s1 = await p.evaluate(() => S.sheared);
  ok('12 золотых в загоне: автоматика заняла золотом не больше одного стола', maxGold <= 1, 'макс. столов с золотом: ' + maxGold);
  ok('обычные овцы продолжают подаваться и стричься', s1 > s0, `${s0} → ${s1}`);
  // один стол: автоподача золото не ставит вовсе
  await p.evaluate(() => { for (const st of stations) if (st.vox) finishSheep(st); for (const st of stations) st.incoming = null;
    sheep.forEach(s => { if (s.state !== 'pen') { s.state = 'pen'; s.st = null; } });
    Object.assign(S.levels, { tables: 0, conveyor: 0, helpers: 0, auto: 0, logistics: 0 }); syncWorld();
    sheep.forEach(s => { s.ready = true; applyLook(s); }); });
  let one = 0;
  for (let k = 0; k < 30; k++) { await p.waitForTimeout(250); one = Math.max(one, await p.evaluate(() => (stations[0].sheep && stations[0].sheep.golden) || (stations[0].incoming && stations[0].incoming.golden) ? 1 : 0)); }
  ok('один стол: пёс подаёт только обычных, золотую не ставит', one === 0 && await p.evaluate(() => !!stations[0].sheep || !!stations[0].incoming || S.sheared > 0));
  ok('вручную игрок может поставить золотую на свободный стол', await p.evaluate(() => { S.levels.dogTrain = 0; calcStats(); const st = stations[0]; if (st.vox) finishSheep(st); st.incoming = null;
    sheep.forEach(s => { if (s.state === 'walk') { s.state = 'pen'; s.st = null; } });
    const sh = sheep.find(s => s.state === 'pen' && s.golden); sh.x = st.x; sh.z = st.z + 0.6; return sendToStation(sh, st) && st.incoming === sh; }));

  // 6. Золотая шерсть не исчезает: несданная партия и прогресс стрижки сохраняются, курьер доставляет
  await p.waitForTimeout(1500);
  const sv1 = await p.evaluate(() => { const st = stations[0], v = st.vox; if (!v) return null; for (let i = 0; i < Math.floor(v.N / 2); i++) cutCube(v, i, 1, st);
    save(); return { alive: v.alive, golden: v.golden, bag: S.bag.grams, mu: S.bag.mu }; });
  ok('золотая наполовину острижена вручную', sv1 && sv1.golden, JSON.stringify(sv1));
  await reloadLoad();
  const ld = await p.evaluate(() => { const v = stations[0].vox; return { alive: v && v.alive, golden: v && v.golden, bag: S.bag.grams, mu: S.bag.mu }; });
  ok('после перезагрузки: золотая на столе с тем же прогрессом', ld.golden && ld.alive === sv1.alive, JSON.stringify(ld));
  ok('несданная золотая шерсть в мешке сохранилась', Math.abs(ld.bag - sv1.bag) < 1e-3 && Math.abs(ld.mu - sv1.mu) < 1e-6);
  const del0 = await p.evaluate(() => { Object.assign(S.levels, { helpers: 0, logistics: 2 }); syncWorld(); S.hst = E.emptyBatch(); return { d: S.delivered, bag: S.bag.grams }; });
  for (let k = 0; k < 60 && await p.evaluate(() => S.bag.vol > 0); k++) await p.waitForTimeout(500);     // курьер ходит раз в 6 игровых секунд
  const del1 = await p.evaluate(() => ({ d: S.delivered, bag: S.bag.grams }));
  ok('курьер сдал мешок с золотой шерстью на АК45: масса пришла целиком', del1.bag < 1e-6 && Math.abs(del1.d - del0.d - del0.bag) < 1e-3, JSON.stringify([del0, del1]));

  // 7. Миграция старого сохранения: Нюх 5 → 3, лишние уровни возвращены монетами, овцы не теряются
  const old = await p.evaluate(() => { const sv = JSON.parse(JSON.stringify(S)); sv.levels.sniff = 5; sv.coins = 100; sv.owned = 12; delete sv.flock; delete sv.tableVox; delete sv.rev; return sv; });
  await reloadLoad(old);
  const mg = await p.evaluate(() => ({ sniff: S.levels.sniff, coins: S.coins, owned: S.owned, sheep: sheep.length, ch: E.goldChance(goldOpen(), lvl('sniff')) }));
  ok('старое сохранение: Нюх 5 → 3, вернулось 28 624 монеты, шанс 5%, овцы на месте', mg.sniff === 3 && mg.coins === 100 + 8945 + 19679 && mg.ch === 0.05 && mg.sheep === 12, JSON.stringify(mg));

  // 8. Достижения за золото и подсказка «Только ручная стрижка»
  const ach = await p.evaluate(() => { S.stat.gold = 100; checkAch(); return ['golden', 'gold10', 'gold50', 'gold100'].map(k => !!S.ach[k]); });
  ok('достижения 1 / 10 / 50 / 100 золотых', ach.every(Boolean), JSON.stringify(ach));
  const hint = await p.evaluate(() => { sheep.forEach(s => { if (s.state === 'pen' && s.ready) s.golden = true; }); const sh = sheep.find(s => s.state === 'pen'); sh.ready = true; sh.golden = true; leash.length = 0; player.x = sh.x + 0.6; player.z = sh.z; sh.tx = sh.x; sh.tz = sh.z;
    player.yaw = Math.atan2(0.6, 0); const c = context(); return c && c.label; });
  ok('у золотой овцы подсказка «ТОЛЬКО РУЧНАЯ СТРИЖКА»', /ЗОЛОТУЮ ОВЦУ.*ТОЛЬКО РУЧНАЯ СТРИЖКА/.test(hint || ''), hint);
  ok('нет ошибок страницы', errs.length === 0, errs.slice(0, 3).join(' | '));
  console.log(fails ? `FAILED ${fails}` : 'ALL OK');
  await b.close(); process.exit(fails ? 1 : 0);
})();
