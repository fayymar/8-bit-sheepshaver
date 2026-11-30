const M = require('./balance-model.js');
const { P, mk, simulate, flow, incomeOf, derive, ITEMS, CARTS } = M;
P.ETA = +(process.env.ETA || 0.225);
const hms = s => { const h=Math.floor(s/3600), m=Math.floor(s%3600/60); return h+'ч'+String(m).padStart(2,'0'); };
const f = (x, d=2) => (Math.abs(x)>=1000? Math.round(x).toLocaleString('ru-RU') : x.toFixed(d));
const base = simulate(mk());
const SN=[50, 200, 500, 900]; const snaps = SN.map(n => base.log.find(e => e.sheared >= n)).filter(Boolean);
const out = [];
const p = s => out.push(s);

p('## Базовая симуляция (текущая сборка)\n');
p(`Эффективность игрока ETA = ${P.ETA} (калибровка по плейтесту). 1000 овец: ${hms(base.milestones.t1000)}, АВТОФЕРМА: ${base.milestones.tAuto?hms(base.milestones.tAuto):'нет'}, доход в конце ≈ ${f(base.income,0)} монет/с.\n`);
p('Снимки состояния для расчётов ниже:\n');
p('| Снимок | Время | Остригли | Инструмент | Столы | Поводок | Помощники | Конвейер | Продавец | Мешок |\n|---|---|---|---|---|---|---|---|---|---|');
for (const e of snaps) { const d = derive(e.L, mk()); p(`| ~${SN[snaps.indexOf(e)]} овец | ${hms(e.t)} | ${e.sheared} | ур. ${e.L.tool||0} | ${d.Nt} | ${d.Lh} | ${e.L.helper||0} | ${e.L.conv||0} | ${e.L.seller||0} | ${d.cap} |`); }

// ---- TASK-005 Сила / Транспорт
p('\n## TASK-005. «Сила» и «Транспорт»\n');
p('Вместимость мешка за монету (чем выше, тем выгоднее покупать):\n');
p('| Улучшение | Уровень | Цена | Прирост мешка | Вместимость за 1 монету |\n|---|---|---|---|---|');
const str = ITEMS.find(i=>i.id==='str'), cart = ITEMS.find(i=>i.id==='cart');
for (const l of [0,1,2,3,5,8,11]) p(`| Сила | ${l+1} | ${f(str.cost(l),0)} | +40 | ${(40/str.cost(l)).toFixed(4)} |`);
for (let l=0;l<4;l++) { const inc=CARTS[l+1].b-CARTS[l].b; p(`| Транспорт | ${l+1} | ${f(cart.cost(l),0)} | +${inc} | ${(inc/cart.cost(l)).toFixed(4)} |`); }
p('\nОкупаемость следующего уровня на снимках (модель, секунды игрового времени):\n');
p('| Снимок | Сила: след. уровень | цена | окупаемость | Транспорт: след. уровень | цена | окупаемость |\n|---|---|---|---|---|---|---|');
for (const e of snaps) { const r=[]; for (const it of [str,cart]) { const l=e.L[it.id]||0; if (l>=it.max) { r.push('макс','-','-'); continue; } const L2=Object.assign({},e.L,{[it.id]:l+1}); const d=incomeOf(L2,mk())-incomeOf(e.L,mk()); r.push(l+1, f(it.cost(l),0), d>1e-9? Math.round(it.cost(l)/d)+' с' : 'нет эффекта'); }
  p(`| ${e.sheared} овец | ${r[0]} | ${r[1]} | ${r[2]} | ${r[3]} | ${r[4]} | ${r[5]} |`); }

// ---- TASK-011 Продавец и мешок
p('\n## TASK-011. Продавец и мешок\n');
p('Курьер забирает мешок раз в 6 с. Чтобы мешок не блокировал стрижку, он должен вмещать шерсть за 6 секунд (при скорости бота; игрок медленнее примерно в 1/ETA раз):\n');
p('| Инструмент | шерсти/с при стрижке | нужный мешок (6 с) | с Лезвиями 8, Шириной 8, столом 4 |\n|---|---|---|---|');
for (let t=0;t<6;t++) { const L={tool:t}; const d0=derive(L,mk()); const w0=36*d0.m/ (d0.Tm*P.ETA); const L2={tool:t,sharp:8,wide:8,tabletier:4,rhythm:5}; const d1=derive(L2,mk()); const w1=36*d1.m/(d1.Tm*P.ETA); p(`| ${M.ITEMS ? require('./balance-model.js').BREEDS && ['Ножницы','Нож','Бритва','Электро','Проф.','Ион'][t] : t} | ${w0.toFixed(2)} | ${Math.ceil(w0*6)} | ${Math.ceil(w1*6)} |`); }
p('\nМешок по умолчанию 60. «Сила» на максимуме даёт 60+480=540, «Транспорт» на максимуме 60+5000.\n');

// ---- TASK-009 отрастание
p('\n## TASK-009. Отрастание шерсти\n');
p('Кто ограничивает поток овец: готовые овцы (пастбище/загон) или игрок и помощники? Предложение считается так: `предложение овец = размер загона / время отрастания`; `спрос = сколько овец/с реально стригут`. Если предложение меньше спроса, улучшения пастбища и загона начинают работать.\n');
p('| Снимок | Спрос (овец/мин) | Предложение при 45 с | -30% (64 с) | -40% (75 с) | -50% (90 с) | -50% и Пастбище 4 |\n|---|---|---|---|---|---|---|');
for (const e of snaps) { const vU=mk({regrowBase:1e-6}); const Fu=flow(e.L,vU).F; const d=derive(e.L,mk()); const sup=R=>d.Pn/(R/(1+0.3*(e.L.pasture||0)));
  p(`| ${e.sheared} овец | ${(Fu*60).toFixed(1)} | ${(sup(45)*60).toFixed(1)} | ${(sup(45/0.7)*60).toFixed(1)} | ${(sup(45/0.6)*60).toFixed(1)} | ${(sup(45/0.5)*60).toFixed(1)} | ${(d.Pn/(90/(1+0.3*4))*60).toFixed(1)} |`); }
p('\nПредложение, превышающее спрос, делает пастбище и загон ненужными. Предложение ниже спроса отмечено числом меньше спроса в той же строке.\n');

// ---- TASK-010 помощники
p('\n## TASK-010. Помощники\n');
p('Что получает один подмастерье и чем ограничен весь отряд (из 5):\n');
p('| Снимок | Инструмент | шерсти/с у подмастерья | 5 подмастерьев (шерсти/с) | поток овец на столы (овец/с) | потолок по доставке: что реально стригут помощники |\n|---|---|---|---|---|---|');
for (const e of snaps) { const L=Object.assign({},e.L,{helper:5}); const d=derive(L,mk()); const fl=flow(L,mk()); p(`| ${e.sheared} овец | ${d.t} | ${d.hw.toFixed(2)} | ${(5*d.hw).toFixed(2)} | ${fl.inflow.toFixed(3)} | помощники стригут ${(fl.hr*36).toFixed(2)} шерсти/с |`); }
p('\nВлияние предложений на время (сводка в отчёте): «50% бонусов игрока» и «50% скорости игрока».\n');

// ---- TASK-012 цены умений
p('\n## TASK-012. Цены умений\n');
p('| Улучшение | Категория | Уровней | Цена 1-го | Цена последнего | Рост цены за уровень (×) | Суммарно за все уровни |\n|---|---|---|---|---|---|---|');
for (const it of ITEMS) { const c0=it.cost(0), cl=it.cost(it.max-1), tot=Array.from({length:it.max},(_,l)=>it.cost(l)).reduce((a,b)=>a+b,0); const g=it.max>1?Math.pow(cl/c0,1/(it.max-1)):1; const cat=Object.entries(M.PANELS).find(([k,P2])=>P2.items.includes(it.id))[1].title; p(`| ${it.name} | ${cat} | ${it.max} | ${f(c0,0)} | ${f(cl,0)} | ${it.max>1?g.toFixed(2):'-'} | ${f(tot,0)} |`); }
const skillIds=['str','wide','sharp','rhythm','herd'];
const lastBought = {}; base.log.forEach(e => { lastBought[e.id] = e; });
p('\nКогда в базовой симуляции куплены последние уровни умений:\n');
p('| Умение | последний купленный уровень | в какой момент | к этому времени остригли |\n|---|---|---|---|');
for (const id of skillIds) { const e=lastBought[id]; p(`| ${ITEMS.find(i=>i.id===id).name} | ${e?e.lvl:'не куплено'} | ${e?hms(e.t):'-'} | ${e?e.sheared:'-'} |`); }
p('\nДоля всех трат, ушедшая на умения: ' + (()=>{ let sk=0, all=0; base.log.forEach(e=>{ all+=e.cost; if(skillIds.includes(e.id)) sk+=e.cost; }); return (100*sk/all).toFixed(2)+'%'; })() + '\n');

// ---- TASK-022 монотонные участки
p('\n## TASK-022. Однообразные участки (самые долгие ожидания между покупками)\n');
p('| № | Время начала | Ждали | Что купили потом | Остригли к этому моменту |\n|---|---|---|---|---|');
base.log.map((e,i)=>({e,i})).sort((a,b)=>b.e.wait-a.e.wait).slice(0,8).forEach((x,k)=>p(`| ${k+1} | ${hms(x.e.t-x.e.wait)} | ${hms(x.e.wait)} | ${ITEMS.find(i=>i.id===x.e.id).name} ур. ${x.e.lvl} (${f(x.e.cost,0)}) | ${x.e.sheared} |`));
console.log(out.join('\n'));
