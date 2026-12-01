'use strict';
/* Сценарии экономики для «второго плейтеста» (TASK-023…026).
   node tools/balance-economy.js            — все таблицы
   Две политики игрока: payback — жадная покупка по окупаемости (эффективный игрок, на ней откалиброван ETA),
   cheap — покупает самое дешёвое из доступного (казуальный игрок: так тестер максировал мешок за 20 минут). */
const M = require('./balance-model.js');
const { mk, simulate, itemsOf, ITEMS } = M;
const hms = s => s == null ? '-' : Math.floor(s / 3600) + 'ч' + String(Math.floor(s % 3600 / 60)).padStart(2, '0');
const base = { startSheep: 5, capBase: 10, capStep: 8, regrowBase: 75, helperBonus: 0.5, sellerGate: true };

// сценарий: sheepGrowth — рост цены овцы за покупку; aR — знаменатель геометрии «мягких» улучшений;
// str: {levels, cap(l), r} — мешок; extra — любые поля варианта
function scenario(o = {}) {
  const items = ITEMS.map(it => Object.assign({}, it));
  const set = (id, patch) => Object.assign(items.find(i => i.id === id), patch);
  const geoBy = (id, r) => { const b = ITEMS.find(i => i.id === id).cost(0); set(id, { cost: l => Math.round(b * Math.pow(r, l)) }); };
  if (o.aR) for (const id of ['wide', 'sharp', 'rhythm', 'pasture', 'pen', 'nose']) geoBy(id, o.aR);
  if (o.allMult) for (const it of items) { const c0 = it.cost; it.cost = l => Math.round(c0(l) * o.allMult); }
  if (o.lateMult) for (const id of ['breed', 'stall', 'shop', 'tabletier', 'conv', 'helper', 'seller', 'stations', 'tool', 'auto']) { const it = items.find(i => i.id === id), c0 = it.cost; it.cost = l => Math.round(c0(l) * Math.pow(o.lateMult, l + (id === 'auto' ? 3 : 0))); }
  const v = mk(Object.assign({}, base, { sheep: { price: o.sheepPrice || 60, growth: o.sheepGrowth || 1.08, mExp: 1 }, items }, o.extra || {}));
  if (o.str) {
    const b = o.str.base || 40;
    set('str', { max: o.str.levels, cost: l => Math.round(b * Math.pow(o.str.r, l) * (o.allMult || 1)) });
    v.strMax = o.str.levels; v.capFn = l => o.str.cap(Math.min(l, o.str.levels));
  } else if (o.aR) geoBy('str', o.aR);
  return v;
}
const fin = r => Math.max(r.milestones.t1000 || 0, r.milestones.tAuto || 0);
function line(name, o) {
  const v = scenario(o), a = simulate(v), c = simulate(v, { policy: 'cheap' });
  const done = (r, id) => { const ls = r.log.filter(e => e.id === id); return ls.length === itemsOf(v).find(i => i.id === id).max ? ls[ls.length - 1].t : null; };
  return { name, a, c, v, row: `${name.padEnd(46)} | ${hms(a.milestones.t1000)} | ${hms(a.milestones.tAuto)} | ${(100 * a.milestones.boundShare).toFixed(0).padStart(3)}% | Сила макс: ${hms(done(a, 'str'))} / ${hms(done(c, 'str'))}` };
}
function sheepTable(name, o, policy) {
  const v = scenario(o), r = simulate(v, policy ? { policy } : {});
  const sh = r.log.filter(e => e.id === 'sheep');
  const pick = [1, 5, 10, 20, 30, 40, 53].filter(n => n <= sh.length);
  return `${name.padEnd(14)} куплено: ${String(sh.length).padStart(2)} | минут дохода на покупку (№ овцы: мин; в какую минуту игры): ` + pick.map(n => `${n + 5}: ${(sh[n - 1].cost / sh[n - 1].income / 60).toFixed(2)} (${Math.round(sh[n - 1].t / 60)} мин)`).join(', ');
}
module.exports = { scenario, line, sheepTable, hms, fin, base };
if (require.main === module) {
  console.log('Сценарий | 1000 стрижек | автоферма | поток ограничен отрастанием | Сила на максимум (эффективный / казуальный игрок)');
  for (const [n, o] of [
    ['0. Сейчас', {}],
    ['овцы ×1,12', { sheepGrowth: 1.12 }], ['овцы ×1,18', { sheepGrowth: 1.18 }], ['овцы ×1,25', { sheepGrowth: 1.25 }], ['овцы ×1,35', { sheepGrowth: 1.35 }],
    ['мягкие улучшения r=2,0', { aR: 2.0 }], ['мягкие улучшения r=2,4', { aR: 2.4 }], ['мягкие улучшения r=3,0', { aR: 3.0 }],
  ]) console.log(line(n, o).row);
  for (const pol of [null, 'cheap']) {
    console.log('\nЦена овцы, игрок: ' + (pol ? 'казуальный (берёт самое дешёвое)' : 'эффективный (по окупаемости)'));
    for (const [n, g] of [['сейчас ×1,08', 1.08], ['×1,18', 1.18], ['×1,25', 1.25], ['×1,35', 1.35], ['×1,5', 1.5]]) console.log(sheepTable(n, { sheepGrowth: g }, pol));
  }
}
