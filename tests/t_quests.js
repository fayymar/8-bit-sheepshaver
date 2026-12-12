// Все задания (s1–s9, b1–b7, чемпионат): после принятия счёт с нуля для действий и по факту для владения (own, buy),
// действие игрока засчитывается, задание завершается и платит награду; тексты без незаполненных {…}.
// Отдельно: стол подмастерья не обнуляет серию чистых стрижек игрока; «Расширяем стадо» не предлагается, если загону некуда расти.
const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-gl=angle'] });
  const p = await (await b.newContext({ viewport: { width: 1000, height: 650 } })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); let fails = 0;
  const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
  const url = 'file://' + path.resolve(__dirname, '..', 'index3d.html') + '?q=low';
  await p.goto(url); await p.evaluate(() => localStorage.clear()); await p.goto(url); await p.waitForTimeout(400);
  await p.keyboard.press('Enter'); await p.waitForTimeout(200); await p.keyboard.press('Enter'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(600);
  const res = await p.evaluate(() => {
    const G = __game, S = G.S, Q = G.quests, A = () => S.q.active, out = [], rounds = {};
    let k = 1;
    // стрижка на столе тем же путём, что в игре: manual — сколько срезал игрок из 100
    const shear = manual => { const sh = G.sheep[k++ % G.sheep.length], st = { x: 0, z: 0, sheep: sh, vox: { N: 100, alive: 0, manual, hp: null, golden: false, g: new THREE.Group(), inst: {} } }; Q.finish(st); };
    const run = (id, before, act) => {
      const q = Q.list.find(x => x.id === id), r = { id, title: q.title };
      before && before();
      const coins0 = S.coins; S.q.offered[id] = true; Q.accept(id); Q.tick(0.01);
      const a = A()[id]; r.accepted = !!a; if (!a) return r;
      r.text = Q.fill(q, a); r.start = a.p; r.need = a.need.slice();
      act(a); Q.tick(0.01);
      r.done = !A()[id] && S.q.done[id] > 0; r.paid = S.coins - coins0; r.reward = q.reward.coins;
      return r;
    };
    S.levels.tool = 0; S.levels.helpers = 0; S.levels.conveyor = 0;
    out.push(run('s1', () => { S.sheared += 1; }, () => { S.sheared += 3; }));
    out.push(run('s2', () => { S.stat.deliveries = (S.stat.deliveries || 0) + 1; }, () => { S.stat.deliveries++; }));
    out.push(run('s3', null, () => { S.levels.tool = 1; }));
    out.push(run('s4', null, () => { S.owned = 8; }));
    out.push(run('s5', () => { S.stat.gold = (S.stat.gold || 0) + 1; }, () => { S.stat.gold++; }));
    out.push(run('s6', () => { S.stat.cleanRun = 5; }, () => { shear(100); shear(0); shear(100); shear(0); shear(95); }));   // между чистыми — столы подмастерьев
    out.push(run('s7', null, () => { S.levels.helpers = 1; }));
    out.push(run('s8', null, () => { S.levels.conveyor = 1; }));
    out.push(run('s9', () => { S.delivered += 50e6; }, () => { S.delivered += 100e6; }));
    out.push(run('b1', null, a => { for (let i = 0; i < a.need[0]; i++) Q.track('shear'); }));
    out.push(run('b2', null, a => Q.track('combo', a.need[0])));
    out.push(run('b3', null, a => { for (let i = 0; i < a.need[0]; i++) Q.track('pet'); }));
    out.push(run('b4', null, a => Q.track('sell', a.need[0])));
    out.push(run('b5', null, () => Q.track('gold')));
    out.push(run('b6', null, () => { shear(100); shear(0); shear(100); shear(100); }));
    out.push(run('b7', null, () => { S.owned += 2; }));
    out.push(run('champ', null, a => {
      for (let i = 0; i < a.need[0]; i++) Q.track('shear'); Q.tick(0.01);
      rounds.r2 = { stage: a.stage, p: a.p };
      for (let i = 0; i < a.need[1]; i++) { shear(100); shear(0); } Q.tick(0.01);
      rounds.r3 = { stage: a.stage, p: a.p };
      Q.track('sell', a.need[2]);
    }));
    const ch = rounds;
    // серия чистых: обычная нечистая стрижка игрока сбрасывает, стол подмастерья — нет
    S.q.offered.b6 = true; S.q.cd.b6 = 0; delete S.q.cd.b6; Q.accept('b6'); Q.tick(0.01);
    shear(100); shear(0); const helperKeeps = A().b6 && A().b6.p === 1; shear(60); const playerResets = A().b6 && A().b6.p === 0; delete S.q.active.b6;
    // «Расширяем стадо»: при 57 овцах из 58 возможных не предлагается, при 40 — да
    const lockB7 = () => { const q = Q.list.find(x => x.id === 'b7'); S.q.done.s4 = 1; S.sheared = Math.max(S.sheared, 30); return Q.unlocked(q); };
    S.owned = 57; const full = lockB7(); S.owned = 40; const room = lockB7();
    const texts = Q.list.map(q => [q.id, Q.fill(q, null)]).filter(([, t]) => /\{(?!имя\})[^}]*\}/.test(t));
    return { out, helperKeeps, playerResets, full, room, texts, champ: ch };
  });
  const startZero = { s1: 1, s2: 1, s5: 1, s6: 1, s9: 1, b1: 1, b2: 1, b3: 1, b4: 1, b5: 1, b6: 1, champ: 1 };
  for (const r of res.out) {
    ok(`${r.id} «${r.title}»: принято`, r.accepted);
    if (!r.accepted) continue;
    if (startZero[r.id]) ok(`${r.id}: счёт с нуля после принятия`, r.start === 0, 'старт ' + r.start);
    ok(`${r.id}: выполняется действием игрока и платит ${r.reward}`, r.done && r.paid === r.reward, `готово ${r.done}, выплачено ${r.paid}, цель ${JSON.stringify(r.need)}`);
  }
  const s3 = res.out.find(r => r.id === 's3'), s4 = res.out.find(r => r.id === 's4');
  ok('s3 / s4: владение считается по факту (уровень инструмента, овцы в стаде)', s3.start === 0 && s4.start === 5, `s3 ${s3.start}, s4 ${s4.start}`);
  ok('чемпионат: раунд 2 начинается с нуля, раунд 3 тоже', res.champ.r2 && res.champ.r2.stage === 1 && res.champ.r2.p === 0 && res.champ.r3 && res.champ.r3.stage === 2 && res.champ.r3.p === 0, JSON.stringify(res.champ));
  ok('серия чистых: стол подмастерья не обнуляет', res.helperKeeps);
  ok('серия чистых: нечистая стрижка игрока обнуляет', res.playerResets);
  ok('«Расширяем стадо» не предлагается, если загону некуда расти', res.full === false && res.room === true, `57 овец: ${res.full}, 40 овец: ${res.room}`);
  ok('тексты всех заданий заполнены', res.texts.length === 0, JSON.stringify(res.texts));
  ok('без ошибок JS', errs.length === 0, errs.join(' | '));
  await b.close(); process.exit(fails ? 1 : 0);
})();
