'use strict';
/* ============================================================
   Расчётная модель баланса «Стригаля» (3D).
   Запуск:  node tools/balance-model.js [путь/к/index3d.html]
   Цены и эффекты берутся из конфига в index3d.html. Время стрижки откалибровано замерами бота (см. ПАРАМЕТРЫ).
   Модель ПРИБЛИЖЁННАЯ: она нужна, чтобы сравнивать варианты баланса друг с другом (относительные изменения),
   а не чтобы предсказать точные минуты.
   ============================================================ */
const fs = require('fs'), vm = require('vm');
const htmlPath = process.env.HTML || process.argv[2] || require('path').join(__dirname, '..', 'index3d.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const cfgSrc = [...html.matchAll(/<script>\n([\s\S]*?)<\/script>/g)][0][1];
const ctx = { document: { createElement: () => ({ getContext: () => ({}), toDataURL: () => '' }) } };
vm.createContext(ctx);
vm.runInContext(cfgSrc.replace(/^'use strict';/, '').replace(/const lvl[^\n]*\n/, '') +
  '\nvar __lv={}; function lvl(id){return __lv[id]||0;}\nglobalThis.E={WIDE_STEP:typeof WIDE_STEP==="undefined"?0.12:WIDE_STEP,STR_CAP:typeof STR_CAP==="undefined"?null:STR_CAP,CFG,TOOLS,BREEDS,CARTS,STALLS,SHOPS,CONV,TABLES,JUMPS,DOG_INT,PANELS,ITEMS,setLv:o=>{__lv=o;}};', ctx);
const { CFG, BREEDS, CARTS, STALLS, SHOPS, CONV, TABLES, DOG_INT, PANELS, ITEMS } = ctx.E;

// ---------------- ПАРАМЕТРЫ ----------------
const P = {
  // замер бота (игровые секунды на одну овцу, без умений): ножницы … ионный триммер
  // замер бота (игровые секунды на одну овцу, без умений): ножницы … ионный триммер. Зоны стрижки по сборке «TASK-026» (малые базовые зоны, ширина +35% за уровень)
  T0: [46.2, 31, 26.6, 21.9, 16.8, 9.1],
  // замеренный средний множитель комбо при Ритме 0 (шерсть с овцы / 36): доля набранного комбо
  PHI: [0.14, 0.25, 0.33, 0.39, 0.5, 0.56],
  ALPHA: [0.18, 0.2, 0.1, 0.1, 0.05, 0.1],   // как «Ширина захвата» сокращает время по инструментам (замер: ширина ×3,8 на 8 уровне; бот шире зоны почти не выигрывает: он водит по овце фиксированной полосой)
  BETA: [0.4, 0.45, 0.55, 0.75, 0.75, 0.75], // как «Острые лезвия» сокращают время. Замер: ножницы 48 -> 35 с, электромашинка 17 -> 9,4 с при +120% скорости
  TFLOOR: 3.0,           // «пол» времени на овцу у бота (скорость его взмахов); у человека может быть ниже
  TIER_T: [1, 1, 1, 0.95, 0.8],   // эффект моделей стола на время стрижки (ДОПУЩЕНИЕ, не замерено)
  TH: 7,                 // сек на поход «взять овец и поставить на столы» (допущение)
  TSELL: 12,             // сек на поход на рынок туда-обратно (допущение)
  BONUS_CLEAN: 18,       // бонус чистой стрижки, шерсти
  WOOL: 36,              // шерсти с овцы
  HAPPY_UPTIME: 0.7,     // доля времени, когда пёс счастлив (допущение)
  ETA: 0.251,            // эффективность игрока относительно бота; калибровка по плейтесту («3 часа до 1000 овец» на сборке плейтеста)
  CELL: 1,
};
// ---------------- ВАРИАНТЫ СБОРКИ ----------------
// BASE = актуальные правила игры. Покупка овец: startSheep/capBase/capStep/sheep{price,growth} (null = старая схема «загон сам даёт овец»).
const BASE = { penStart: CFG.PEN_START, penStep: CFG.PEN_STEP, tWalk: 8, regrowBase: CFG.REGROW_BASE, helperBonus: 0.5, helperMode: 'current', convMode: 'conv', sellerGate: true, skillMult: 1, tiers: true,
  startSheep: null, capBase: null, capStep: null, sheep: { price: 60, growth: 1.08, mExp: 1 } };
const mk = o => Object.assign({}, BASE, o || {});
const itemsOf = v => v.items || ITEMS;           // сценарий может подменить таблицу улучшений (цены, число уровней)
const strMaxOf = v => v.strMax || STRMAX;

const Mstatic = L => BREEDS[L.breed || 0].m * STALLS[L.stall || 0].m * SHOPS[L.shop || 0].m;
function geoCost(it, l, variant, L) {                       // цена с возможной переоценкой умений
  if (it.id === 'sheep') return Math.round(variant.sheep.price * Math.pow(variant.sheep.growth, l) * Math.pow(Mstatic(L || {}), variant.sheep.mExp));
  let c = it.cost(l);
  if (variant.skillMult !== 1 && ['str', 'wide', 'sharp', 'rhythm', 'herd'].includes(it.id)) c = Math.round(c * Math.pow(variant.skillMult, l));
  return c;
}
function reqOk(it, L, variant) {
  const lv = id => L[id] || 0;
  if (it.id === 'helper' && lv('tool') < 2) return false;
  if (it.id === 'seller') { if (lv('helper') < 1) return false; if (variant.sellerGate && !(lv('str') >= strMaxOf(variant) || lv('cart') >= 4)) return false; }
  if (it.id === 'sheep') { const cap = variant.capBase + variant.capStep * lv('pen'); if (variant.startSheep + lv('sheep') >= cap) return false; }
  if (['shepherd', 'nose', 'treats'].includes(it.id) && lv('dog') < 1) return false;
  if (it.id === 'auto' && (lv('helper') < 5 || lv('conv') < 4 || lv('seller') < 2)) return false;
  return true;
}
const STRMAX = ITEMS.find(i => i.id === 'str').max;
const maxOf = (it, variant) => it.max;

// ---------------- МОДЕЛЬ ПОТОКА ----------------
function derive(L, v) {
  const WS = ctx.E.WIDE_STEP;
  const lv = id => L[id] || 0;
  const t = lv('tool'), w = lv('wide'), sh = lv('sharp'), r = lv('rhythm'), tier = lv('tabletier');
  const Nt = 1 + lv('stations'), Lh = 1 + lv('herd'), cap = v.capFn ? v.capFn(lv('str')) : (ctx.E.STR_CAP ? ctx.E.STR_CAP[Math.min(lv('str'), STRMAX)] : 60 + 40 * Math.min(lv('str'), STRMAX)), speed = 1 + CARTS[lv('cart')].sp;
  const Pn = v.startSheep == null ? v.penStart + v.penStep * lv('pen') : v.startSheep + lv('sheep'), R = v.regrowBase / (1 + 0.3 * lv('pasture'));
  const auto = lv('auto') > 0, H = lv('helper');
  const convInt = v.convMode === 'drover' ? [0, 10, 5, 2.5][Math.min(3, lv('conv'))] * (auto ? 0.5 : 1) : CONV[lv('conv')].int * (auto ? 0.5 : 1);
  const dogInt = lv('shepherd') ? DOG_INT[lv('shepherd') - 1] : 0;
  const q = (convInt ? 1 / convInt : 0) + (dogInt ? 1 / dogInt : 0);
  const comboMax = 2 + 0.4 * r;
  const m = 1 + P.PHI[t] * (comboMax - 1);
  const g = 0.02 + 0.015 * lv('nose');
  const happy = lv('dog') ? (0.1 + 0.1 * lv('treats')) * P.HAPPY_UPTIME : 0;
  const M = BREEDS[lv('breed')].m * STALLS[lv('stall')].m * SHOPS[lv('shop')].m * (1 + happy) * (auto ? 1.25 : 1);
  const tf = v.tiers ? P.TIER_T[tier] : 1;
  const Tm = Math.max(P.TFLOOR, P.T0[t] * Math.pow(1 + WS * w, -P.ALPHA[t]) * Math.pow(1 + 0.15 * sh, -P.BETA[t]) * tf) / P.ETA;
  let hw = v.helperMode === 'old' ? (2.5 + 1.0 * t) : (0.45 + 0.25 * t);   // шерсти/с на подмастерье
  hw *= (1 + v.helperBonus * 0.15 * sh) * (1 + v.helperBonus * WS * w);   // доля бонусов игрока (предложение TASK-010)
  if (v.helperMode === 'half') hw = 0.5 * P.WOOL / (Tm * P.ETA);                // вариант: помощник = 50% скорости игрока с теми же бонусами
  if (auto) hw *= 2;
  const seller = lv('seller');
  return { speed, t, Nt, Lh, cap, Pn, R, auto, H, q, comboMax, m, g, M, Tm, hw, seller, tier, convInt, dogInt };
}
// Поток овец и доход (монет/с). Игрок распределяет время между стрижкой (u), походами на рынок (s) и походами за овцами (f = 1 - u - s).
// Овец на столах не больше, чем доставлено: inflow = автоподача + походы игрока. Стригут игрок (u/Tm) и помощники (Ch).
function flow(L, v) {
  const d = derive(L, v), k = Math.min(d.Lh, d.Nt), Th = P.TH / (P.ETA * d.speed), Ts = P.TSELL / (P.ETA * d.speed);
  const supply = d.Pn / d.R;                                    // овец/с, которые успевают отрасти
  const Ch = d.H * d.hw / P.WOOL;                               // сколько овец/с могут остричь помощники
  const wpS = P.WOOL * d.m;                                     // шерсти в мешок с овцы (комбо)
  const bonus = d.H === 0 ? P.BONUS_CLEAN : P.BONUS_CLEAN * 0.3;
  let best = null;
  const Tw = d.convInt && CONV && v.convMode !== 'drover' && d.convInt <= 6 ? v.tWalk * 0.6 : v.tWalk;   // дорога овцы из загона к столу (лента быстрее)
  for (let u = 0; u <= 1.0001; u += 0.02) {
    const cp = u / d.Tm;                                        // сколько овец/с мог бы остричь игрок
    let s = 0, res = null, ok = true;
    for (let it = 0; it < 8; it++) {                            // доля времени на рынок зависит от того, сколько шерсти набрал игрок
      const f = Math.max(0, 1 - u - s);
      const qEff = Math.min(d.q, d.Nt / (Tw + 1 / Math.max(1e-6, cp + Ch)));   // стол занят и пока к нему идёт овца: потолок подачи по столам
      const inflow = qEff + f * k / Th;
      const F = Math.min(supply, inflow, cp + Ch);
      const pr = cp + Ch > 0 ? F * cp / (cp + Ch) : 0, hr = F - pr;
      let blockF = 1, sNew = 0;
      if (d.seller >= 2) blockF = Math.min(1, d.cap / Math.max(1e-9, pr * wpS * 6));   // курьер раз в 6 с: мешок должен вмещать серию
      else sNew = pr * wpS / d.cap * Ts;
      res = { u, s, f, inflow, F, pr: pr * blockF, hr, sNew, blockF, supplyBound: F >= supply * 0.999 && supply < Math.min(inflow, cp + Ch) * 1.0001 };
      if (Math.abs(sNew - s) < 1e-4) break; s = Math.min(1, sNew);
    }
    if (u + res.s > 1.0001) continue;                           // нельзя одновременно стричь и ходить на рынок
    const wool = res.pr * (wpS + bonus) + res.hr * P.WOOL, Ftot = res.pr + res.hr;
    if (!best || Ftot > best.F + 1e-12 || (Math.abs(Ftot - best.F) < 1e-12 && wool > best.wool)) best = Object.assign({ F: Ftot, wool }, res);
  }
  if (!best) best = { F: 0, wool: 0, u: 0, s: 0, f: 0, inflow: 0, pr: 0, hr: 0, supplyBound: false };
  const income = best.wool * d.M * (1 + 9 * d.g);               // монет/с (золотые овцы: ожидаемый множитель 1+9g)
  return Object.assign({ income, supply, d }, best);
}
function incomeOf(L, v) { return flow(L, v).income; }

// ---------------- ЖАДНАЯ СИМУЛЯЦИЯ ЗАКУПОК ----------------
// На каждом шаге берётся покупка (или связка из двух покупок: «Поводок + Столы», «Помощник + Конвейер», два уровня подряд)
// с наименьшим сроком окупаемости = цена / прирост дохода. Если выгодных больше нет, докупаются условия АВТОФЕРМЫ и она сама.
const SHEEP_ITEM = { id: 'sheep', name: 'Овца', max: 1e9, cost: () => 0 };
const SIM_ITEMS = v => v.startSheep == null ? itemsOf(v) : itemsOf(v).concat([SHEEP_ITEM]);
function simulate(v, opts = {}) {
  const L = {}; let coins = 0, time = 0, sheared = 0, auto = false, boundTime = 0;
  const log = [], milestones = {};
  const stepOf = (Lc, it) => { const l = Lc[it.id] || 0; return (l >= it.max || !reqOk(it, Lc, v)) ? null : { it, l, cost: geoCost(it, l, v, Lc) }; };
  const buy = (c) => {
    const fl = flow(L, v), inc = fl.income;
    const wait = Math.max(0, (c.cost - coins) / Math.max(inc, 1e-9));
    sheared += fl.F * wait; coins += inc * wait - c.cost; time += wait; if (fl.supplyBound) boundTime += wait; L[c.it.id] = c.l + 1;
    log.push({ t: Math.round(time), id: c.it.id, lvl: c.l + 1, cost: c.cost, income: +inc.toFixed(3), sheared: Math.round(sheared), wait: Math.round(wait), L: Object.assign({}, L) });
    if (milestones.t1000 === undefined && sheared >= 1000) milestones.t1000 = Math.round(time);
    if (c.it.id === 'auto') { milestones.tAuto = Math.round(time); auto = true; }
  };
  for (let step = 0; step < 600 && !(auto && sheared >= 1000); step++) {
    const inc = flow(L, v).income;
    let best = null;
    const singles = SIM_ITEMS(v).map(it => stepOf(L, it)).filter(Boolean);
    if (opts.policy === 'cheap' && singles.length) {            // «казуальный» игрок: покупает самое дешёвое из доступного (как тестер, максировавший мешок за 20 минут)
      best = { seq: [singles.reduce((m, a) => a.cost < m.cost ? a : m)], pay: 0 };
    } else for (const a of singles) {
      const La = Object.assign({}, L, { [a.it.id]: a.l + 1 }), d1 = incomeOf(La, v) - inc;
      if (d1 > 1e-9) { const pay = a.cost / d1; if (!best || pay < best.pay) best = { seq: [a], pay }; }
      for (const it2 of SIM_ITEMS(v)) {                          // связка из двух шагов
        const b = stepOf(La, it2); if (!b) continue;
        const Lb = Object.assign({}, La, { [b.it.id]: b.l + 1 }), d2 = incomeOf(Lb, v) - inc;
        if (d2 > 1e-9) { const pay = (a.cost + b.cost) / d2; if (!best || pay < best.pay * 0.999) best = { seq: [a, b], pay }; }
      }
    }
    if (!best) {
      // выгодных покупок нет: докупаем условия АВТОФЕРМЫ и её саму
      const gateNeed = v.sellerGate && !((L.str || 0) >= strMaxOf(v) || (L.cart || 0) >= 4);
      let need = [['helper', 5], ['conv', 4], ['seller', 2], ['auto', 1]];
      if (gateNeed) {                                                   // дешевле: Транспорт до 4 или Сила до 12
        const cc = [0, 1, 2, 3].reduce((sum, l) => sum + (l >= (L.cart || 0) ? ITEMS.find(i => i.id === 'cart').cost(l) : 0), 0);
        const sc = Array.from({ length: strMaxOf(v) }, (_, l) => l >= (L.str || 0) ? geoCost(itemsOf(v).find(i => i.id === 'str'), l, v) : 0).reduce((x, y) => x + y, 0);
        need = [[cc <= sc ? 'cart' : 'str', cc <= sc ? 4 : strMaxOf(v)], ...need];
      }
      let forced = null;
      for (const [id, n] of need) { if ((L[id] || 0) < n) { const it = itemsOf(v).find(i => i.id === id); forced = stepOf(L, it) || (id === 'helper' ? stepOf(Object.assign({}, L, { tool: Math.max(L.tool || 0, 2) }), it) : null); break; } }
      if (!forced) break;
      best = { seq: [forced], pay: 0 };
    }
    for (const c of best.seq) { const cur = stepOf(L, c.it); if (cur) buy(cur); }
  }
  if (milestones.t1000 === undefined) { const fl = flow(L, v); if (fl.F > 0) milestones.t1000 = Math.round(time + (1000 - sheared) / fl.F); }
  milestones.boundShare = time > 0 ? boundTime / time : 0;
  return { milestones, log, L, income: flow(L, v).income };
}

module.exports = { ctx, P, BASE, mk, itemsOf, derive, flow, incomeOf, simulate, geoCost, reqOk, ITEMS, PANELS, CFG, BREEDS, STALLS, SHOPS, CARTS, CONV, TABLES, DOG_INT };
