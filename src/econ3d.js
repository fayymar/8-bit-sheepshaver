'use strict';
/* ============================================================
   СТРИГАЛЬ v3 — экономика: единственный источник чисел.
   Чистые функции без DOM и WebGL: подключаются в игру (build3d.py) и в Node (tests/econ.test.js, tools/balance-v3.js).
   Три независимых показателя (см. STRIGAL_CLAUDE_CODE_v3, раздел 3):
     coins          — расходуемая валюта;
     deliveredMass  — масса ПРИНЯТОЙ на АК45 шерсти в граммах, никогда не уменьшается (цель 100 000 т);
     объём (ед.)    — заполнение мешка и склада помощников, одна полная стрижка = 36 ед.
   Масса и деньги не зависят друг от друга: цена НЕ умножается на физический вес.
   ============================================================ */

const ECON = (() => {
  const VOL = 36;                              // объём шерсти с одной овцы, ед.
  const GOAL_G = 1e11;                         // 100 000 т = 1e8 кг = 1e11 г
  const GOLD_MULT = 10;                        // золотая шерсть: ×10 к массе и базовым деньгам, объём тот же; применяется ровно один раз (в harvest)
  const GOLD_MAX = 0.05;                       // потолок шанса золотой шерсти: 5% (не +5 п.п.)
  // Каталог уровневых покупок: cost[i] — цена перехода с уровня i на i+1, value[i] — эффект на уровне i
  const UPG = {
    tool:      { cost: [96, 420, 3000, 24000, 300000], value: [48, 28, 22, 17, 6, 4] },     // value — ориентировочное время стрижки, с
    width:     { cost: [96, 650, 4500, 35000],         value: [1, 1.7, 2.4, 3.1, 3.8] },
    blades:    { cost: [120, 800, 6000, 45000],        value: [1, 1.3, 1.6, 1.9, 2.2] },
    rhythm:    { cost: [360, 3600, 36000],             value: [2, 2.6, 3.3, 4] },
    weight:    { cost: [1000, 18000, 180000, 1800000, 6500000], value: [2, 20, 200, 2000, 10000, 25000],          // кг с обычной овцы
                 gate: [0, 0.1, 2, 60, 1200, 15000] },                                                              // минимум принятых тонн
    price:     { cost: [600, 24000, 240000, 2400000],  value: [36, 120, 360, 1080, 3600] },                         // монет с обычной овцы
    bag:       { cost: [48, 250, 1300, 7000, 35000, 180000], value: [60, 120, 240, 480, 960, 1500, 3000] },         // ед. объёма
    transport: { cost: [240, 3000, 36000, 480000],     value: [1, 1.1, 1.2, 1.35, 1.5] },
    leash:     { cost: [144, 840, 5400, 33600, 180000], value: [1, 2, 3, 4, 5, 6] },
    pasture:   { cost: [240, 1500, 12000, 96000],      value: [75, 47, 34, 27, 22.1] },                             // сек отрастания
    pen:       { cost: [360, 792, 1742, 3833, 8434, 18554], value: [10, 18, 26, 34, 42, 50, 58] },
    conveyor:  { cost: [1800, 14400, 144000, 1800000], value: [0, 24, 12, 6, 3] },                                  // сек между подачами
    tables:    { cost: [300, 4800, 72000],             value: [1, 2, 3, 4] },
    tableModel:{ cost: [720, 7200, 72000, 720000],     value: [0, 1, 2, 3, 4] },
    dog:       { cost: [600],                          value: [0, 1] },
    dogTrain:  { cost: [1080, 9600, 84000],            value: [0, 14, 8, 4] },                                      // сек между подачами псом
    sniff:     { cost: [1000, 8000, 40000],            value: [0.02, 0.03, 0.04, 0.05] },                         // ИТОГОВЫЙ шанс золотой (docs/golden-sheep-v3.md)
    treats:    { cost: [960, 8400, 72000],             value: [0.10, 0.20, 0.30, 0.40] },                           // надбавка к монетам при счастье
    helpers:   { cost: [4800, 30000, 180000, 1200000, 7200000], value: [0, 1, 2, 3, 4, 5] },
    logistics: { cost: [6000, 96000],                  value: [0, 1, 2] },
    auto:      { cost: [6500000],                      value: [0, 1] },
  };
  const IDS = Object.keys(UPG);
  const maxLevel = id => UPG[id].cost.length;
  const costOf = (id, level) => UPG[id].cost[level];                // цена следующего уровня (level — текущий), undefined на максимуме
  const valueOf = (id, level) => UPG[id].value[Math.min(level, maxLevel(id))];
  const catalogLevels = () => IDS.reduce((a, id) => a + maxLevel(id), 0);
  const catalogSum = () => IDS.reduce((a, id) => a + UPG[id].cost.reduce((x, y) => x + y, 0), 0);

  // Покупка обычных овец: цена растёт от числа КУПЛЕННЫХ (наградные овцы счётчик не двигают)
  const sheepPrice = purchased => Math.ceil(60 * Math.pow(1.25, purchased));

  // Одежда: 5 ячеек × 3 уровня, эффекты ячейки не суммируются между уровнями

  // Золотая шерсть: одна проверка на каждое полное отрастание. До письма «Золотая овца» (открывается с бритвы) — 0.
  // Шанс — итоговый по уровню «Нюха» (2/3/4/5%), никогда не выше GOLD_MAX; уровни выше 3 (старые сохранения) не дают больше.
  const goldChance = (open, sniffLevel) => (open ? Math.min(GOLD_MAX, valueOf('sniff', Math.max(0, Math.min(sniffLevel | 0, maxLevel('sniff'))))) : 0);

  // Что даёт срез доли f овцы: объём, масса (г), денежные единицы (до комбо). Золото не меняет объём.
  function harvest(f, weightLevel, golden) {
    const g = golden ? GOLD_MULT : 1;
    return { vol: VOL * f, grams: valueOf('weight', weightLevel) * 1000 * f * g, mu: VOL * f * g };
  }
  // Бонус за чистую стрижку (≥86% срезано вручную): только деньги, без массы и объёма. Общий для всех овец:
  // отдельного золотого бонуса нет (золото уже учтено ×10 в harvest, см. docs/golden-sheep-v3.md, «Ресурсы»)
  const cleanBonus = () => 18;

  // Сдача партии: монеты начисляются от суммы денежных единиц, масса — от суммы граммов, всё одним действием
  function acceptBatch(batch, o) {
    const mul = (o.dog || 1) * (o.auto || 1);
    const coins = Math.floor(batch.mu / VOL * valueOf('price', o.priceLevel) * mul + 1e-9);
    return { coins, grams: batch.grams };
  }
  const emptyBatch = () => ({ vol: 0, grams: 0, mu: 0 });
  const addBatch = (a, b) => { a.vol += b.vol; a.grams += b.grams; a.mu += b.mu; return a; };

  // Пороги веса: нужное число принятых тонн
  const weightGateOk = (nextLevel, deliveredG) => deliveredG + 1e-6 >= UPG.weight.gate[nextLevel] * 1e6;

  // Скорость помощника, ед. базового объёма/с
  const helperRate = (maxToolLevel, bladesMult, widthMult, auto) =>
    (0.45 + 0.25 * maxToolLevel) * (1 + 0.5 * (bladesMult - 1)) * (1 + 0.5 * (widthMult - 1)) * (auto ? 2 : 1);

  // Формат массы: граммы/кг/тонны, без округления до цели раньше времени
  function group(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
  function fmtMass(g) {
    if (g < 1000) return Math.floor(g) + ' г';
    if (g < 1e6) { const kg = Math.floor(g / 10) / 100; return String(kg).replace('.', ',') + ' кг'; }
    const t = g / 1e6;
    if (t < 1000) return String(Math.floor(t * 100) / 100).replace('.', ',') + ' т';
    return group(Math.floor(t)) + ' т';
  }

  // Письма по массе (граммы): [тонны, id письма]
  const MASS_LETTERS = [[10, 'm_10'], [100, 'm_100'], [1000, 'm_1000'], [5000, 'm_5000'], [10000, 'm_10000'], [25000, 'm_25000'],
    [50000, 'm_50000'], [75000, 'm_75000'], [90000, 'm_90000'], [99000, 'm_99000'], [100000, 'm_100000']];

  return { VOL, GOAL_G, GOLD_MULT, GOLD_MAX, UPG, IDS, maxLevel, costOf, valueOf, catalogLevels, catalogSum, sheepPrice,
    goldChance, harvest, cleanBonus, acceptBatch, emptyBatch, addBatch, weightGateOk, helperRate, fmtMass, group, MASS_LETTERS };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ECON;
