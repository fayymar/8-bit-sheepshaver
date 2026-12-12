// Задание считает с нуля то, что сделано после его принятия: учебная овца не засчитывается в «Первые стрижки»,
// учебная приёмка — в «Первую поставку», серия чистых стрижек до принятия — в «Чистую работу». Владение (овец в стаде) — по факту.
const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-gl=angle'] });
  const p = await (await b.newContext({ viewport: { width: 1000, height: 650 } })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); let fails = 0;
  const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
  const url = 'file://' + path.resolve(__dirname, '..', 'index3d.html') + '?q=low';
  await p.goto(url); await p.evaluate(() => localStorage.clear()); await p.goto(url); await p.waitForTimeout(400);
  await p.keyboard.press('Enter'); await p.waitForTimeout(200); await p.keyboard.press('Enter'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(600);
  const r = await p.evaluate(() => {
    const G = __game, S = G.S, Q = G.quests, A = () => S.q.active, take = id => { S.q.offered[id] = true; Q.accept(id); Q.tick(0.01); };
    const out = {};
    S.sheared = 1; take('s1');                                         // учебная овца уже острижена
    out.s1start = A().s1 && A().s1.p;
    S.sheared = 3; Q.tick(0.01); out.s1mid = A().s1 && A().s1.p;
    S.sheared = 4; Q.tick(0.01); out.s1done = !!S.q.done.s1 && !A().s1;
    S.stat.deliveries = 1; take('s2'); out.s2start = A().s2 && A().s2.p;  // учебная приёмка уже была
    S.stat.deliveries = 2; Q.tick(0.01); out.s2done = !!S.q.done.s2;
    S.stat.cleanRun = 5; take('s6'); out.s6start = A().s6 && A().s6.p;    // серия до принятия не в счёт
    Q.track('clean', true); Q.tick(0.01); out.s6one = A().s6 && A().s6.p;
    Q.track('clean', false); Q.tick(0.01); out.s6reset = A().s6 && A().s6.p;
    take('s4'); out.s4 = A().s4 && A().s4.p; out.owned = S.owned;          // владение — по факту
    return out;
  });
  ok('«Первые стрижки»: учебная овца не засчитана (0/3)', r.s1start === 0, 'было ' + r.s1start);
  ok('«Первые стрижки»: две новые овцы → 2/3, задание ещё идёт', r.s1mid === 2);
  ok('«Первые стрижки»: третья новая овца завершает задание', r.s1done);
  ok('«Первая поставка»: учебная приёмка не засчитана, новая — засчитана', r.s2start === 0 && r.s2done);
  ok('«Чистая работа»: серия до принятия не в счёт, считается подряд и сбрасывается', r.s6start === 0 && r.s6one === 1 && r.s6reset === 0, JSON.stringify([r.s6start, r.s6one, r.s6reset]));
  ok('«Стадо растёт»: овцы в стаде считаются по факту', r.s4 === r.owned && r.owned > 0, r.s4 + ' / ' + r.owned);
  ok('без ошибок JS', errs.length === 0, errs.join(' | '));
  await b.close(); process.exit(fails ? 1 : 0);
})();
