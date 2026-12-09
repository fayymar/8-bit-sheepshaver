'use strict';
/* ============================================================
   СТРИГАЛЬ v3: балансная модель длительности прохождения.
   ВАЖНО: это детерминированная «жидкая» модель с сидом и случайным золотом, а НЕ симуляция реального геймплея и НЕ плейтест.
   Все цены, значения и пороги берутся из src/econ3d.js (того же файла, который грузит игра), поэтому расхождения
   между моделью и игрой по каталогу невозможны. Параметры «темпа игрока» (pace) моделируют скорость руки и ходьбы.
   Золотые овцы (docs/golden-sheep-v3.md): шанс — ИТОГОВЫЙ по «Нюху» (2–5%), одна проверка на каждое полное отрастание;
   первая золотая гарантирована с письма (бритва). Золото стрижёт ТОЛЬКО игрок вручную: золотые копятся в очереди G,
   не отрастают заново и выпадают из оборота стада, пока игрок их не острижёт; подмастерья стригут только обычных.
   Профили: active — игрок всё время стрижёт руками; mixed — после первого подмастерья стрижёт 60% времени, после АВТОФЕРМЫ 35%;
   auto — после первого подмастерья 25%, после АВТОФЕРМЫ 10% (в основном ведёт стадо и покупает).
   Запуск: node tools/balance-v3.js [число_прогонов=30] [--md]
   ============================================================ */
const ECON = require('../src/econ3d.js');
const U = ECON.UPG, KEYS = ECON.IDS, GOAL_T = ECON.GOAL_G / 1e6;     // цель в тоннах
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function gauss(r) { return Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()); }
// число золотых овец за шаг: пуассоновское (Кнут), для больших средних нормальное приближение; среднее сохраняется
function poisson(r, lam) { if (lam <= 0) return 0; if (lam > 40) return Math.max(0, Math.round(lam + gauss(r) * Math.sqrt(lam))); const L = Math.exp(-lam); let k = 0, p = 1; do { k++; p *= r(); } while (p > L); return k - 1; }

// маршрут «обычного» игрока (бенчмарк, не принуждение): порядок покупок
const ROUTE = [
  'tool', 'bag', 'blades', 'width', 'leash', 'price', 'dog', 'weight', 'tool', 'bag', 'tables', 'pasture', 'rhythm', 'sheep', 'sheep', 'sheep',
  'tool', 'width', 'blades', 'conveyor', 'tableModel', 'bag', 'helpers', 'price', 'logistics', 'sniff', 'weight', 'sheep', 'sheep', 'pen', 'sheep', 'sheep', 'dogTrain',
  'tool', 'helpers', 'conveyor', 'tables', 'tableModel', 'bag', 'rhythm', 'pasture', 'sniff', 'price', 'weight', 'sheep', 'sheep', 'sheep', 'sheep', 'pen',
  'tool', 'width', 'blades', 'helpers', 'conveyor', 'tableModel', 'logistics', 'sniff', 'pasture', 'price', 'weight', 'sheep', 'sheep', 'sheep', 'sheep', 'sheep', 'sheep', 'sheep', 'sheep', 'pen',
  'helpers', 'tables', 'tableModel', 'conveyor', 'width', 'blades', 'rhythm', 'sniff', 'helpers', 'auto', 'weight', 'sniff',
];
const NODOG = ROUTE.filter(k => !['dog', 'dogTrain', 'sniff', 'treats'].includes(k));
const PRIORITY = ['price', 'weight', 'tool', 'bag', 'tables', 'conveyor', 'helpers', 'logistics', 'width', 'blades', 'pasture', 'dog', 'sniff', 'rhythm', 'dogTrain', 'tableModel', 'pen', 'auto'];
const MASSFIRST = ['weight', 'tool', 'bag', 'weight', 'conveyor', 'helpers', 'logistics', 'weight', 'blades', 'width', 'tables', 'tableModel'].concat(ROUTE);
const PRICEFIRST = ['price', 'tool', 'bag', 'price', 'conveyor', 'helpers', 'logistics', 'price', 'blades', 'width', 'tables', 'tableModel'].concat(ROUTE);

const MANUAL_SHARE = { active: [1, 1, 1], mixed: [1, 0.6, 0.35], auto: [1, 0.25, 0.1] };   // доля времени ручной стрижки: до помощников / с помощниками / с АВТОФЕРМОЙ
const CLEAN_PART = 0.25;   // доля бонуса чистой стрижки в ручном множителе (бонус 0,5 базы × ~50% чистых); у золота не ×10
function run({ pace = 1, strategy = 'route', seed = 1, noise = true, cap = 5000, profile = 'mixed' } = {}) {
  const r = rng(seed * 7919 + 13), L = Object.fromEntries(KEYS.map(k => [k, 0]));
  let sheep = 5, cash = 0, mass = 0, minutes = 0, cuts = 0, gold = 0, earned = 0, spent = 0, waitMin = 0, lastBuy = 0, maxGap = 0, goldSheared = 0, G = 0, Gmax = 0, goldMass = 0, guaranteed = false;
  const log = [], v = k => U[k].value[L[k]];
  const nextCost = k => k === 'sheep' ? ECON.sheepPrice(sheep - 5) : U[k].cost[L[k]];
  const unlocked = k => {
    if (k === 'sheep') return sheep < v('pen');
    if (!Number.isFinite(nextCost(k))) return false;
    if (k === 'weight' && mass + 1e-8 < U.weight.gate[L.weight + 1]) return false;
    if (['dogTrain', 'sniff', 'treats'].includes(k) && !L.dog) return false;
    if (k === 'helpers' && (L.tool < 2 || L.helpers >= v('tables') + 1)) return false;
    if (k === 'logistics' && !L.helpers) return false;
    if (k === 'conveyor' && L.tables < 1) return false;     // в игре нужно ≥ 2 стола (UI-требование); модель консервативнее не делает
    if (k === 'auto' && !(L.helpers === 5 && L.conveyor === 4 && L.logistics === 2)) return false;
    return true;
  };
  function rate(dtMin) {
    if (L.tool >= 2 && !guaranteed) { guaranteed = true; G += 1; }                     // гарантированная первая золотая с письма
    const goldP = L.tool >= 2 ? Math.min(ECON.GOLD_MAX, v('sniff')) : 0;
    const share = MANUAL_SHARE[profile][L.auto ? 2 : L.helpers ? 1 : 0];
    const handle = (L.conveyor ? 7 : 14) / v('transport') + (L.logistics === 2 ? 0 : 9 / Math.max(1, v('bag') / 60));
    const manualSeconds = v('tool') / Math.sqrt(v('width') * v('blades')) / (L.tableModel === 4 ? 1.25 : 1) + handle;
    const manualPotential = 60 / manualSeconds * 0.77 * pace * share;
    const helperSeconds = 36 / ECON.helperRate(L.tool, v('blades'), v('width'), false) * (L.auto ? 0.5 : 1);
    const helperPotential = Math.min(L.helpers, Math.max(0, v('tables') - 0.65 - (G > 0 && v('tables') >= 2 ? 1 : 0))) * 60 / helperSeconds * 0.68 * pace;   // стол под золотую простаивает для помощников
    const herd = Math.max(0, sheep - G), supply = herd * 60 / v('pasture');             // золотые ждут игрока и не отрастают заново
    const delivery = L.conveyor ? 60 / v('conveyor') * (L.auto ? 2 : 1) + manualPotential : manualPotential + helperPotential * 0.55 + (L.dogTrain ? 60 / v('dogTrain') : 0);
    const combined = manualPotential + helperPotential || 1e-9, capf = Math.min(1, supply / combined, delivery / combined);
    // ручная мощность сначала уходит на золотых (они ждут в загоне), остаток — на обычных
    const manualCap = manualPotential * Math.min(1, delivery / combined) * dtMin;      // овец за шаг, которые игрок может остричь руками
    const goldCut = Math.min(G, manualCap);
    const manualOrd = Math.max(0, manualPotential * capf * dtMin - goldCut), helper = helperPotential * capf * dtMin;
    const regrown = manualOrd + helper + goldCut;                                        // полные отрастания за шаг ≈ остриженные овцы
    let g = regrown * goldP; if (noise && g > 0) g = poisson(r, g);
    G = Math.min(sheep, G - goldCut + g); Gmax = Math.max(Gmax, G);
    const manualBonus = 1.55 + 0.25 * L.rhythm, dogBonus = L.dog ? 1 + v('treats') * 0.35 : 1, mul = v('price') * dogBonus * (L.auto ? 1.25 : 1);
    const goldBonus = 10 * (manualBonus - CLEAN_PART) + CLEAN_PART;                    // ×10 базы и серии, бонус чистоты общий
    const cutsN = (manualOrd + goldCut + helper) / dtMin, gm = goldCut * 10 * v('weight') / 1000;
    return { mass: ((manualOrd + helper) * v('weight') / 1000 + gm) / dtMin, coins: (manualOrd * manualBonus + goldCut * goldBonus + helper) * mul / dtMin,
      cuts: cutsN, g: goldCut / dtMin, gm: gm / dtMin, manual: (manualOrd + goldCut) / dtMin, helper: helper / dtMin };
  }
  let manualCuts = 0, helperCuts = 0;
  const adv = (dt, rt) => { cash += dt * rt.coins; earned += dt * rt.coins; mass += dt * rt.mass; cuts += dt * rt.cuts; gold += dt * rt.g; goldMass += dt * rt.gm; manualCuts += dt * rt.manual; helperCuts += dt * rt.helper; minutes += dt; };
  const buy = k => { const c = nextCost(k); cash -= c; spent += c; if (k === 'sheep') sheep++; else L[k]++; maxGap = Math.max(maxGap, minutes - lastBuy); lastBuy = minutes; log.push({ minute: minutes, key: k, level: k === 'sheep' ? sheep : L[k], mass, cost: c }); };
  const queue = (strategy === 'nodog' ? NODOG : strategy === 'massfirst' ? MASSFIRST : strategy === 'pricefirst' ? PRICEFIRST : ROUTE).slice();
  const dt0 = 0.25;
  while (mass < GOAL_T - 1e-7 && minutes < cap) {
    let k;
    if (strategy === 'greedy') {
      k = PRIORITY.find(x => unlocked(x) && nextCost(x) <= cash + 1e-8);
      if (!k && sheep < 16 && unlocked('sheep') && cash >= nextCost('sheep')) k = 'sheep';
      if (!k) { const rt = rate(dt0); adv(Math.min(dt0, (GOAL_T - mass) / Math.max(rt.mass, 1e-12)), rt); waitMin += dt0; continue; }
    } else {
      while (queue.length && queue[0] !== 'sheep' && !Number.isFinite(nextCost(queue[0]))) queue.shift();
      const idx = queue.findIndex(x => unlocked(x));
      if (idx < 0) { const rt = rate(dt0); adv(Math.min(dt0, (GOAL_T - mass) / Math.max(rt.mass, 1e-12)), rt); waitMin += dt0; continue; }
      k = queue[idx];
      if (cash + 1e-8 < nextCost(k)) { const rt = rate(dt0); adv(Math.min(dt0, (GOAL_T - mass) / Math.max(rt.mass, 1e-12)), rt); waitMin += dt0; continue; }
      queue.splice(idx, 1);
    }
    buy(k);
  }
  const first = key => (log.find(x => x.key === key) || {}).minute;
  const wMax = log.filter(x => x.key === 'weight' && x.level === 5)[0];
  return { done: mass >= GOAL_T - 1e-6, minutes, mass, cuts, gold, goldMassShare: goldMass / Math.max(mass, 1e-9), goldWaitMax: Gmax, goldWaitEnd: G, manualCuts, helperCuts, earned, spent, cash, waitShare: waitMin / Math.max(minutes, 1), maxGap, levels: L, sheep, log,
    firstPurchase: log[0] && log[0].minute, firstHelper: first('helpers'), autoAt: first('auto'), tail: wMax ? minutes - wMax.minute : null };
}
const pct = (arr, p) => { const a = arr.filter(x => x != null && Number.isFinite(x)).sort((x, y) => x - y); if (!a.length) return NaN; const i = (a.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i); return a[lo] + (a[hi] - a[lo]) * (i - lo); };
const h = m => (m / 60).toFixed(2) + ' ч';
const CASES = [['route', 'active', 1.15], ['route', 'active', 1], ['route', 'mixed', 1.15], ['route', 'mixed', 1], ['route', 'mixed', 0.88], ['route', 'auto', 1], ['route', 'auto', 0.88],
  ['greedy', 'mixed', 1], ['nodog', 'mixed', 1], ['massfirst', 'mixed', 1], ['pricefirst', 'mixed', 1]];
function suite(N) {
  const rows = [];
  for (const [strategy, profile, pace] of CASES) {
    const rs = Array.from({ length: N }, (_, i) => run({ strategy, profile, pace, seed: i + 1 }));
    const f = key => rs.map(x => x[key]);
    rows.push({ strategy, profile, pace, n: N, doneAll: rs.every(x => x.done), p10: pct(f('minutes'), 0.1), p50: pct(f('minutes'), 0.5), p90: pct(f('minutes'), 0.9),
      firstHelper50: pct(f('firstHelper'), 0.5), auto50: pct(f('autoAt'), 0.5), tail50: pct(f('tail'), 0.5), gap50: pct(f('maxGap'), 0.5), gap90: pct(f('maxGap'), 0.9),
      first50: pct(f('firstPurchase'), 0.5), spent50: pct(f('spent'), 0.5), gold50: pct(f('gold'), 0.5), sheep50: pct(f('sheep'), 0.5),
      goldShare50: pct(f('goldMassShare'), 0.5), goldWait90: pct(f('goldWaitMax'), 0.9), manualShare50: pct(rs.map(x => x.manualCuts / Math.max(1e-9, x.manualCuts + x.helperCuts)), 0.5) });
  }
  return rows;
}
if (require.main === module) {
  const N = +process.argv[2] || 30, md = process.argv.includes('--md'), rows = suite(N);
  console.log(`Каталог: ${ECON.catalogLevels()} уровней, сумма ${ECON.catalogSum().toLocaleString('ru-RU')} монет. Прогонов на вариант: ${N} (сиды 1…${N})`);
  const pc = x => (x * 100).toFixed(1).replace('.', ',') + '%';
  if (md) {
    console.log('\n| Маршрут | Профиль | Темп | p10 | p50 | p90 | АВТОФЕРМА p50 | Золотых остр. p50 | Доля золота в массе p50 | Ручных стрижек p50 | Очередь золота p90 | Пауза без покупок p50/p90 |\n|---|---|---|---|---|---|---|---|---|---|---|---|');
    for (const r of rows) console.log(`| ${r.strategy} | ${r.profile} | ×${r.pace} | ${h(r.p10)} | ${h(r.p50)} | ${h(r.p90)} | ${Number.isFinite(r.auto50) ? Math.round(r.auto50) + ' мин' : 'не куплена'} | ${Math.round(r.gold50)} | ${pc(r.goldShare50)} | ${pc(r.manualShare50)} | ${r.goldWait90.toFixed(1)} | ${Math.round(r.gap50)} / ${Math.round(r.gap90)} мин |`);
  } else for (const r of rows) console.log(`${r.strategy.padEnd(10)} ${r.profile.padEnd(6)} ×${r.pace} | p10 ${h(r.p10)} p50 ${h(r.p50)} p90 ${h(r.p90)} | авто ${Number.isFinite(r.auto50) ? Math.round(r.auto50) + ' мин' : 'нет'} | золото ${Math.round(r.gold50)} шт, ${pc(r.goldShare50)} массы | ручных ${pc(r.manualShare50)} | очередь p90 ${r.goldWait90.toFixed(1)} | все дошли: ${r.doneAll}`);
}
module.exports = { run, suite, ROUTE, CASES };
