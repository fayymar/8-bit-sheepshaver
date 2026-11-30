const M = require('./balance-model.js');
const { P, mk, simulate, flow, incomeOf, ITEMS } = M;
const hms = s => { const h=Math.floor(s/3600), m=Math.floor(s%3600/60); return h+'ч'+String(m).padStart(2,'0'); };
// --- калибровка эффективности игрока по плейтесту: «примерно 3 часа до 1000 стрижек» на ТЕСТИРУЕМОЙ сборке ---
const TESTED = mk({ helperMode: 'old', convMode: 'drover', tiers: false });
function calib(target){ let lo=0.05, hi=3; for(let i=0;i<40;i++){ const mid=(lo+hi)/2; P.ETA=mid; const t=simulate(TESTED).milestones.t1000; if(t>target) lo=mid; else hi=mid; } P.ETA=(lo+hi)/2; return P.ETA; }
const TARGET = +(process.env.TARGET||10800);
const eta = calib(TARGET);
console.log('ETA (эффективность игрока относительно бота), калибровка на сборке плейтеста =', eta.toFixed(3));
const row = (name, v) => { const r = simulate(v); return { name, t1000: r.milestones.t1000, tAuto: r.milestones.tAuto, inc: r.income, bound: r.milestones.boundShare }; };
const rows = [
  row('Сборка плейтеста (реконструкция)', TESTED),
  row('Текущая сборка (базовая)', mk()),
  row('Регроу: -30% скорости (R x1.43)', mk({ regrowBase: 45/0.7 })),
  row('Регроу: -40% (R x1.67)', mk({ regrowBase: 45/0.6 })),
  row('Регроу: -50% (R x2.0)', mk({ regrowBase: 45/0.5 })),
  row('Помощники: 50% бонусов игрока', mk({ helperBonus: 0.5 })),
  row('Помощники: 50% скорости игрока', mk({ helperMode: 'half' })),
  row('Продавец только при макс. Силе/Транспорте', mk({ sellerGate: true })),
  row('Умения: цены x1.3 за уровень', mk({ skillMult: 1.3 })),
  row('Умения: цены x1.5 за уровень', mk({ skillMult: 1.5 })),
  row('Регроу x2 (90 с) + загон с 10 овец (шаг 6)', mk({ regrowBase: 90, penStart: 10 })),
  row('Регроу x2 (90 с) + загон с 5 овец (шаг 8)', mk({ regrowBase: 90, penStart: 5, penStep: 8 })),
  row('Регроу x3 (135 с), загон 20', mk({ regrowBase: 135 })),
  row('Старт с 5 овец (шаг 8), регроу 45 с', mk({ penStart: 5, penStep: 8 })),
  row('Помощники 50% бонусов + продавец-гейт + регроу -40%', mk({ helperBonus: 0.5, sellerGate: true, regrowBase: 45/0.6 })),
];
console.log('\nСценарий | 1000 овец | АВТОФЕРМА | доход в конце, монет/с | доля времени, когда поток ограничен отрастанием');
for (const r of rows) console.log(`${r.name} | ${hms(r.t1000)} | ${r.tAuto?hms(r.tAuto):'-'} | ${r.inc.toFixed(1)} | ${(100*r.bound).toFixed(0)}%`);
module.exports = { rows, eta };
