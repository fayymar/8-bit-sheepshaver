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
  // Настраиваемые константы: встроенные значения; удалённый конфиг (Supabase, см. applyConfig) может их заменить
  const K = {
    gold_mult: 10,             // золотая шерсть: ×10 к массе и базовым деньгам, объём тот же; применяется ровно один раз (в harvest)
    gold_max: 0.05,            // потолок шанса золотой шерсти: 5% (не +5 п.п.)
    sheep_price_base: 60,      // цена первой купленной овцы
    sheep_price_growth: 1.25,  // рост цены за каждую купленную
    clean_bonus: 18,           // бонус за чистую стрижку, денежных единиц
  };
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
  const sheepPrice = purchased => Math.ceil(K.sheep_price_base * Math.pow(K.sheep_price_growth, purchased));

  // Золотая шерсть: одна проверка на каждое полное отрастание. До письма «Золотая овца» (открывается с бритвы) — 0.
  // Шанс — итоговый по уровню «Нюха» (2/3/4/5%), никогда не выше GOLD_MAX; уровни выше 3 (старые сохранения) не дают больше.
  const goldChance = (open, sniffLevel) => (open ? Math.min(K.gold_max, valueOf('sniff', Math.max(0, Math.min(sniffLevel | 0, maxLevel('sniff'))))) : 0);

  // Что даёт срез доли f овцы: объём, масса (г), денежные единицы (до комбо). Золото не меняет объём.
  function harvest(f, weightLevel, golden) {
    const g = golden ? K.gold_mult : 1;
    return { vol: VOL * f, grams: valueOf('weight', weightLevel) * 1000 * f * g, mu: VOL * f * g };
  }
  // Бонус за чистую стрижку (≥86% срезано вручную): только деньги, без массы и объёма. Общий для всех овец:
  // отдельного золотого бонуса нет (золото уже учтено ×10 в harvest, см. docs/golden-sheep-v3.md, «Ресурсы»)
  const cleanBonus = () => K.clean_bonus;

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

  // ---------- удалённый конфиг (Supabase) ----------
  // Снимок { schema: 1, upg: { id: { cost: [], value: [], gate?: [] } }, const: { ключ: число } } заменяет числа каталога
  // и константы K. Структуру (набор улучшений и число уровней) задаёт код: в базе меняются только числа.
  // Невалидный снимок не применяется целиком — игра остаётся на встроенных значениях.
  const CONFIG_SCHEMA = 1;
  const DEFAULTS = JSON.parse(JSON.stringify({ UPG, K }));
  const num = x => typeof x === 'number' && isFinite(x);
  const LIMITS = { gold_mult: [1, 100], gold_max: [0, 1], sheep_price_base: [1, 1e9], sheep_price_growth: [1, 10], clean_bonus: [0, 1e6] };
  function validateConfig(c) {
    if (!c || typeof c !== 'object') return 'нет данных';
    if (c.schema !== CONFIG_SCHEMA) return 'схема ' + c.schema + ', игра понимает ' + CONFIG_SCHEMA;
    if (!c.upg || typeof c.upg !== 'object') return 'нет каталога улучшений';
    for (const id of IDS) {
      const u = c.upg[id], d = DEFAULTS.UPG[id];
      if (!u) return 'нет улучшения ' + id;
      if (!Array.isArray(u.cost) || u.cost.length !== d.cost.length) return id + ': уровней ' + (u.cost ? u.cost.length : 0) + ', в игре ' + d.cost.length;
      if (!Array.isArray(u.value) || u.value.length !== d.value.length) return id + ': значений ' + (u.value ? u.value.length : 0) + ', в игре ' + d.value.length;
      if (!u.cost.every(x => num(x) && x > 0 && Number.isInteger(x))) return id + ': цена должна быть целым числом больше нуля';
      if (!u.value.every(num)) return id + ': значение не число';
      if (d.gate && (!Array.isArray(u.gate) || u.gate.length !== d.gate.length || !u.gate.every(x => num(x) && x >= 0))) return id + ': пороги тонн';
    }
    for (const k in (c.const || {})) {
      if (!(k in K)) continue;                                   // незнакомые константы пропускаем: их понимает более новая игра
      const v = c.const[k], L = LIMITS[k];
      if (!num(v) || v < L[0] || v > L[1]) return k + ' = ' + v + ' вне допустимого ' + L[0] + '…' + L[1];
    }
    return null;
  }
  // Применяет валидный снимок; возвращает null или текст ошибки (тогда ничего не меняется)
  function applyConfig(c) {
    const err = validateConfig(c); if (err) return err;
    for (const id of IDS) { const u = c.upg[id]; UPG[id].cost = u.cost.slice(); UPG[id].value = u.value.slice(); if (UPG[id].gate) UPG[id].gate = u.gate.slice(); }
    for (const k in K) if (c.const && num(c.const[k])) K[k] = c.const[k];
    return null;
  }
  function resetConfig() { const d = JSON.parse(JSON.stringify(DEFAULTS)); for (const id of IDS) Object.assign(UPG[id], d.UPG[id]); Object.assign(K, d.K); }
  // Встроенный конфиг в формате снимка (им же наполняется база)
  const embeddedConfig = () => ({ schema: CONFIG_SCHEMA, upg: JSON.parse(JSON.stringify(DEFAULTS.UPG)), const: Object.assign({}, DEFAULTS.K) });

  return { VOL, GOAL_G, get GOLD_MULT() { return K.gold_mult; }, get GOLD_MAX() { return K.gold_max; }, K, UPG, IDS, maxLevel, costOf, valueOf, catalogLevels, catalogSum, sheepPrice,
    goldChance, harvest, cleanBonus, acceptBatch, emptyBatch, addBatch, weightGateOk, helperRate, fmtMass, group, MASS_LETTERS,
    CONFIG_SCHEMA, validateConfig, applyConfig, resetConfig, embeddedConfig };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ECON;
