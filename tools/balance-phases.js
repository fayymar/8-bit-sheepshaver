const M = require('./balance-model.js'); const { P, mk, simulate, flow, incomeOf, ITEMS } = M; P.ETA = 0.251;
const hms = s => { const h=Math.floor(s/3600), m=Math.floor(s%3600/60); return h+'ч'+String(m).padStart(2,'0'); };
const r = simulate(mk());
console.log('PHASES (baseline)'); 
for (const n of [10,50,100,300,600,1000]) { const e = r.log.find(x=>x.sheared>=n); if(e) console.log(`${n} sheared at ${hms(e.t)} (income ${e.income.toFixed(2)} coins/s, last buy ${e.id} L${e.lvl})`); }
console.log('AUTO at', r.milestones.tAuto ? hms(r.milestones.tAuto) : '-', '| t1000', hms(r.milestones.t1000));
// когда куплены ключевые вещи
const first = {}; r.log.forEach(e => { const k=e.id+e.lvl; if(!first[k]) first[k]=e; });
for (const k of ['helper1','conv1','conv3','seller2','tool2','tool4','tool5','stations1','stations3','tabletier4','jump1','dog1','auto1']) { const e=first[k]; console.log(k, e? hms(e.t)+' @'+e.sheared+' sheep' : 'not bought'); }
// рост окупаемости: цена следующего уровня / прирост эффекта, по категориям (отношение роста цены и роста эффекта за уровень)
console.log('\nPAYBACK GROWTH per level (cost growth / effect growth), from item tables');
const eff = { wide: 1.12, sharp: 1.15, rhythm: 1.1, str: 1.0, breed: Math.pow(10,1/4), stall: Math.pow(3.5,1/4), shop: Math.pow(10,1/4), helper: 1.5, tool: 1.8 };
for (const id of ['wide','sharp','rhythm','breed','stall','shop','tool']) { const it=ITEMS.find(i=>i.id===id); const g=Math.pow(it.cost(it.max-1)/it.cost(0),1/(it.max-1)); console.log(id.padEnd(8),'cost x'+g.toFixed(2),'effect x'+eff[id].toFixed(2),'payback grows x'+(g/eff[id]).toFixed(2)); }
