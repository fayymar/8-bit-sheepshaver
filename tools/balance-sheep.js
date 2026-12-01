// сравнение параметров покупки овец (запуск: node tools/balance-sheep.js)
const M=require('./balance-model.js'); const { mk, simulate, ITEMS } = M;
const hms = s => { const h=Math.floor(s/3600), m=Math.floor(s%3600/60); return h+'ч'+String(m).padStart(2,'0'); };
function run(name, v) { const r = simulate(v); const sheepBuys = r.log.filter(e=>e.id==='sheep'); const spendAll=r.log.reduce((a,e)=>a+e.cost,0), spendSheep=sheepBuys.reduce((a,e)=>a+e.cost,0);
  const first20 = sheepBuys[14] ? hms(sheepBuys[14].t) : '-'; const tFirst = r.log.find(e=>e.id==='sheep');
  return { name, t1000: r.milestones.t1000, tAuto: r.milestones.tAuto, bound: r.milestones.boundShare, nSheep: r.L.sheep||0, spendShare: spendSheep/spendAll, pen: r.L.pen||0, past: r.L.pasture||0, first: tFirst?hms(tFirst.t):'-' }; }
const NEW = { startSheep: 5, capBase: 10, capStep: 8 };
const rows = [];
rows.push(run('Старые правила загона (решения 1,3,4)', mk()));
for (const R of [45, 64, 75, 90]) for (const [price, growth] of [[40,1.06],[60,1.08],[120,1.10]])
  rows.push(run(`R=${R}с, цена ${price}×${growth}^n×M`, mk(Object.assign({}, NEW, { regrowBase: R, sheep: { price, growth, mExp: 1 } }))));
console.log('Сценарий | 1000 | АВТО | поток ограничен отрастанием | куплено овец | доля трат на овец | загон ур. | пастбище ур. | 1-я покупка овцы');
for (const r of rows) console.log(`${r.name} | ${hms(r.t1000)} | ${r.tAuto?hms(r.tAuto):'-'} | ${(100*r.bound).toFixed(0)}% | ${r.nSheep} | ${(100*r.spendShare).toFixed(1)}% | ${r.pen} | ${r.past} | ${r.first}`);
