// Тесты чистой экономики v3 (Node, без браузера): node tests/econ.test.js
const assert = require('assert'); const E = require('../src/econ3d.js');
let n = 0; const ok = (name, fn) => { try { fn(); n++; console.log('OK   ' + name); } catch (e) { console.log('FAIL ' + name + '  ' + e.message); process.exitCode = 1; } };
ok('в каталоге 79 уровневых покупок', () => assert.strictEqual(E.catalogLevels(), 79));
ok('сумма цен каталога 31 009 179', () => assert.strictEqual(E.catalogSum(), 31009179));
ok('вес: 5 покупок на 8 499 000, стоимость: 4 на 2 664 600', () => { const s = id => E.UPG[id].cost.reduce((a, b) => a + b, 0); assert.strictEqual(s('weight'), 8499000); assert.strictEqual(s('price'), 2664600); });
ok('разделы: инструменты 327 516, автоматизация 15 216 800', () => { const s = ids => ids.reduce((t, id) => t + E.UPG[id].cost.reduce((a, b) => a + b, 0), 0);
  assert.strictEqual(s(['tool']), 327516); assert.strictEqual(s(['helpers', 'logistics', 'auto']), 15216800);
  assert.strictEqual(s(['width', 'blades', 'rhythm']), 132126); assert.strictEqual(s(['bag', 'transport', 'leash']), 962822);
  assert.strictEqual(s(['pasture', 'pen']), 143455); assert.strictEqual(s(['tables', 'tableModel', 'conveyor']), 2837220);
  assert.strictEqual(s(['dog', 'dogTrain', 'sniff', 'treats']), 225640); assert.strictEqual(s(['weight', 'price']), 11163600); });
ok('обычная стрижка ур.0: 36 ед., 2000 г, 36 монет', () => { const h = E.harvest(1, 0, false); assert.strictEqual(h.vol, 36); assert.strictEqual(h.grams, 2000);
  assert.strictEqual(E.acceptBatch(h, { priceLevel: 0 }).coins, 36); });
ok('золотая ур.0: 36 ед., 20 000 г, 360 монет', () => { const h = E.harvest(1, 0, true); assert.strictEqual(h.vol, 36); assert.strictEqual(h.grams, 20000);
  assert.strictEqual(E.acceptBatch(h, { priceLevel: 0 }).coins, 360); });
ok('вес V: 25 000 кг и 250 000 кг, объём тот же', () => { assert.strictEqual(E.harvest(1, 5, false).grams, 25e6); assert.strictEqual(E.harvest(1, 5, true).grams, 250e6); assert.strictEqual(E.harvest(1, 5, true).vol, 36); });
ok('пример: 2 обычные + 1 золотая на весе II, стоимости II = 108 ед., 2400 кг, 4320 монет', () => {
  const b = E.emptyBatch(); [false, false, true].forEach(g => E.addBatch(b, E.harvest(1, 2, g)));
  assert.strictEqual(b.vol, 108); assert.strictEqual(b.grams, 2400e3); assert.strictEqual(E.acceptBatch(b, { priceLevel: 2 }).coins, 4320); });
ok('долевые срезы суммируются точно', () => { const b = E.emptyBatch(); for (let i = 0; i < 1000; i++) E.addBatch(b, E.harvest(1 / 1000, 1, false));
  assert.ok(Math.abs(b.grams - 20000) < 1e-6 && Math.abs(b.vol - 36) < 1e-9); });
ok('комбо множит только деньги: масса и объём не растут', () => { const h = E.harvest(1, 1, false); const b = { vol: h.vol, grams: h.grams, mu: h.mu * 3 };
  assert.strictEqual(E.acceptBatch(b, { priceLevel: 1 }).coins, 360); assert.strictEqual(b.grams, 20000); });
ok('бонус чистоты: 18 ед. денег, общий для обычной и золотой (без отдельного золотого бонуса)', () => { assert.strictEqual(E.cleanBonus(false), 18); assert.strictEqual(E.cleanBonus(true), 18); });
ok('множители собаки и автофермы перемножаются, монеты округляются вниз', () => {
  const r = E.acceptBatch({ vol: 36, grams: 0, mu: 36 }, { priceLevel: 0, dog: 1.1, auto: 1.25 }); assert.strictEqual(r.coins, Math.floor(36 * 1.1 * 1.25)); });
ok('цена овцы растёт от купленных: 60, 75, 94', () => { assert.deepStrictEqual([0, 1, 2].map(E.sheepPrice), [60, 75, 94]); });
ok('пороги веса: ур.1 при 0,1 т, ур.2 при 2 т, ур.5 при 15 000 т', () => { assert.ok(E.weightGateOk(1, 0.1e6)); assert.ok(!E.weightGateOk(1, 0.09e6)); assert.ok(!E.weightGateOk(2, 1.9e6)); assert.ok(E.weightGateOk(2, 2e6)); assert.ok(E.weightGateOk(5, 15000e6)); assert.ok(!E.weightGateOk(5, 14999e6)); });
ok('шанс золота: 0 до письма; Нюх 0–3 = 2/3/4/5%; потолок 5%', () => { assert.strictEqual(E.goldChance(false, 3), 0);
  [0.02, 0.03, 0.04, 0.05].forEach((p, l) => assert.ok(Math.abs(E.goldChance(true, l) - p) < 1e-12, 'ур.' + l));
  for (const l of [4, 5, 9, -1]) assert.ok(E.goldChance(true, l) <= 0.05 + 1e-12, 'ур.' + l); assert.strictEqual(E.GOLD_MAX, 0.05); });
ok('Нюх: 3 уровня, 1 000 / 8 000 / 40 000 (всего 49 000)', () => { assert.deepStrictEqual(E.UPG.sniff.cost, [1000, 8000, 40000]); assert.strictEqual(E.maxLevel('sniff'), 3); });
ok('золото ×10 ровно один раз: масса и деньги ×10, объём тот же; смешанная партия', () => {
  for (const w of [0, 3, 5]) { const n = E.harvest(1, w, false), g = E.harvest(1, w, true); assert.strictEqual(g.vol, n.vol); assert.strictEqual(g.grams, 10 * n.grams); assert.strictEqual(g.mu, 10 * n.mu); }
  const b = E.emptyBatch(); for (let i = 0; i < 240; i++) E.addBatch(b, E.harvest(1 / 240, 2, i < 120));   // половина овцы золотая, половина обычная
  assert.ok(Math.abs(b.grams - 200e3 * 5.5) < 1e-3); assert.ok(Math.abs(b.mu - 36 * 5.5) < 1e-9);
  assert.strictEqual(E.acceptBatch({ vol: 72, grams: 0, mu: 36 * 11 }, { priceLevel: 0 }).coins, 36 * 11); });
ok('ориентир баланса: при p = 5% базовый множитель 1 + 9p = 1,45, доля золотой шерсти 34,48%', () => { const p = 0.05, m = 1 + 9 * p;
  assert.ok(Math.abs(m - 1.45) < 1e-12); assert.ok(Math.abs(10 * p / m - 0.3448) < 1e-4); });
ok('скорость помощника как в спецификации', () => { assert.ok(Math.abs(E.helperRate(2, 1, 1, false) - 0.95) < 1e-12); assert.ok(Math.abs(E.helperRate(5, 2.2, 3.8, true) - (0.45 + 1.25) * 1.6 * 2.4 * 2) < 1e-9); });
ok('формат массы', () => { assert.strictEqual(E.fmtMass(500), '500 г'); assert.strictEqual(E.fmtMass(2000), '2 кг'); assert.strictEqual(E.fmtMass(2350e3), '2,35 т'); assert.strictEqual(E.fmtMass(2000e6), '2 000 т');
  assert.strictEqual(E.fmtMass(99999.999e6), '99 999 т'); assert.strictEqual(E.fmtMass(E.GOAL_G), '100 000 т'); });
ok('99 999,999 т не округляется до цели', () => assert.ok(99999.999e6 < E.GOAL_G));
ok('письма по массе идут по возрастанию', () => { const t = E.MASS_LETTERS.map(x => x[0]); assert.deepStrictEqual(t, [...t].sort((a, b) => a - b)); assert.strictEqual(t[t.length - 1], 100000); });
// удалённый конфиг (Supabase): проверка, применение, откат
ok('встроенный снимок валиден и применяется без изменений', () => { const c = E.embeddedConfig(); assert.strictEqual(E.validateConfig(c), null);
  assert.strictEqual(E.applyConfig(c), null); assert.strictEqual(E.catalogSum(), 31009179); assert.strictEqual(E.sheepPrice(1), 75); });
ok('снимок с другими числами меняет цены, константы и шанс золота; resetConfig возвращает встроенные', () => {
  const c = E.embeddedConfig(); c.upg.bag.cost[0] = 50; c.upg.sniff.value[3] = 0.06; c.const.gold_max = 0.06; c.const.sheep_price_base = 100; c.const.clean_bonus = 20;
  assert.strictEqual(E.applyConfig(c), null);
  assert.strictEqual(E.costOf('bag', 0), 50); assert.strictEqual(E.sheepPrice(0), 100); assert.strictEqual(E.cleanBonus(), 20);
  assert.ok(Math.abs(E.goldChance(true, 3) - 0.06) < 1e-12); assert.strictEqual(E.GOLD_MAX, 0.06);
  E.resetConfig(); assert.strictEqual(E.costOf('bag', 0), 48); assert.strictEqual(E.sheepPrice(0), 60); assert.strictEqual(E.GOLD_MAX, 0.05); assert.strictEqual(E.catalogSum(), 31009179); });
ok('невалидный снимок не применяется ни частично, ни целиком', () => {
  const bad = [
    c => { c.schema = 2; }, c => { delete c.upg.tool; }, c => { c.upg.bag.cost.push(999); }, c => { c.upg.bag.value.pop(); },
    c => { c.upg.price.cost[1] = -5; }, c => { c.upg.price.cost[1] = 1.5; }, c => { c.upg.pen.value[2] = 'x'; }, c => { c.upg.weight.gate = [0, 1]; },
    c => { c.const.gold_max = 2; }, c => { c.const.sheep_price_growth = 0.5; },
  ];
  for (const f of bad) { const c = E.embeddedConfig(); c.upg.bag.cost[0] = 77; f(c); assert.notStrictEqual(E.applyConfig(c), null, f.toString()); assert.strictEqual(E.costOf('bag', 0), 48, f.toString()); }
  assert.notStrictEqual(E.validateConfig(null), null); });
ok('незнакомые константы и улучшения пропускаются (их понимает более новая игра)', () => { const c = E.embeddedConfig(); c.const.future_thing = 5; c.upg.future = { cost: [1], value: [0, 1] };
  assert.strictEqual(E.applyConfig(c), null); assert.ok(!('future_thing' in E.K)); assert.ok(!E.UPG.future); E.resetConfig(); });
console.log(n + ' проверок пройдено');
