// Тесты чистой экономики v3 (Node, без браузера): node tests/econ.test.js
const assert = require('assert'); const E = require('../src/econ3d.js');
let n = 0; const ok = (name, fn) => { try { fn(); n++; console.log('OK   ' + name); } catch (e) { console.log('FAIL ' + name + '  ' + e.message); process.exitCode = 1; } };
ok('в каталоге 84 уровневые покупки', () => assert.strictEqual(E.catalogLevels(), 84));
ok('сумма цен каталога 31 046 737', () => assert.strictEqual(E.catalogSum(), 31046737));
ok('вес: 5 покупок на 8 499 000, стоимость: 4 на 2 664 600', () => { const s = id => E.UPG[id].cost.reduce((a, b) => a + b, 0); assert.strictEqual(s('weight'), 8499000); assert.strictEqual(s('price'), 2664600); });
ok('разделы: инструменты 327 516, автоматизация 15 216 800', () => { const s = ids => ids.reduce((t, id) => t + E.UPG[id].cost.reduce((a, b) => a + b, 0), 0);
  assert.strictEqual(s(['tool']), 327516); assert.strictEqual(s(['helpers', 'logistics', 'auto']), 15216800);
  assert.strictEqual(s(['width', 'blades', 'rhythm']), 132126); assert.strictEqual(s(['bag', 'transport', 'leash', 'jump']), 1014002);
  assert.strictEqual(s(['pasture', 'pen']), 143455); assert.strictEqual(s(['tables', 'tableModel', 'conveyor']), 2837220);
  assert.strictEqual(s(['dog', 'dogTrain', 'sniff', 'treats']), 212018); assert.strictEqual(s(['weight', 'price']), 11163600); });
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
ok('бонус чистоты: 18 ед. денег, золото ×10', () => { assert.strictEqual(E.cleanBonus(false), 18); assert.strictEqual(E.cleanBonus(true), 180); });
ok('множители собаки/одежды/автофермы перемножаются, монеты округляются вниз', () => {
  const r = E.acceptBatch({ vol: 36, grams: 0, mu: 36 }, { priceLevel: 0, dog: 1.1, outfit: 1.05, auto: 1.25 }); assert.strictEqual(r.coins, Math.floor(36 * 1.1 * 1.05 * 1.25)); });
ok('цена овцы растёт от купленных: 60, 75, 94', () => { assert.deepStrictEqual([0, 1, 2].map(E.sheepPrice), [60, 75, 94]); });
ok('пороги веса: ур.1 при 0,1 т, ур.2 при 2 т, ур.5 при 15 000 т', () => { assert.ok(E.weightGateOk(1, 0.1e6)); assert.ok(!E.weightGateOk(1, 0.09e6)); assert.ok(!E.weightGateOk(2, 1.9e6)); assert.ok(E.weightGateOk(2, 2e6)); assert.ok(E.weightGateOk(5, 15000e6)); assert.ok(!E.weightGateOk(5, 14999e6)); });
ok('шанс золота: 0 до бритвы, 2% с бритвой, максимум 9,5%, с талисманом 9,8%', () => { assert.strictEqual(E.goldChance(1, 5, 0), 0); assert.ok(Math.abs(E.goldChance(2, 0, 0) - 0.02) < 1e-12);
  assert.ok(Math.abs(E.goldChance(5, 5, 0) - 0.095) < 1e-12); assert.ok(Math.abs(E.goldChance(5, 5, 0.003) - 0.098) < 1e-12); });
ok('скорость помощника как в спецификации', () => { assert.ok(Math.abs(E.helperRate(2, 1, 1, false) - 0.95) < 1e-12); assert.ok(Math.abs(E.helperRate(5, 2.2, 3.8, true) - (0.45 + 1.25) * 1.6 * 2.4 * 2) < 1e-9); });
ok('формат массы', () => { assert.strictEqual(E.fmtMass(500), '500 г'); assert.strictEqual(E.fmtMass(2000), '2 кг'); assert.strictEqual(E.fmtMass(2350e3), '2,35 т'); assert.strictEqual(E.fmtMass(2000e6), '2 000 т');
  assert.strictEqual(E.fmtMass(99999.999e6), '99 999 т'); assert.strictEqual(E.fmtMass(E.GOAL_G), '100 000 т'); });
ok('99 999,999 т не округляется до цели', () => assert.ok(99999.999e6 < E.GOAL_G));
ok('письма по массе идут по возрастанию', () => { const t = E.MASS_LETTERS.map(x => x[0]); assert.deepStrictEqual(t, [...t].sort((a, b) => a - b)); assert.strictEqual(t[t.length - 1], 100000); });
console.log(n + ' проверок пройдено');
