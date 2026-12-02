'use strict';
/* ============================================================
   СТРИГАЛЬ 3D — баланс, прогрессия и иконки.
   Всё, что хочется подкрутить (цены, интервалы, размеры), — здесь.
   ============================================================ */

const CFG = {
  FLOCK_TOTAL: 1000,   // размер всего стада (цель «остричь всех»)
  START_SHEEP: 5,      // сколько овец у вас в начале (убыточная ферма)
  PEN_START: 10,       // сколько овец вмещает загон в начале
  PEN_STEP: 8,         // +мест за уровень «Расширения загона» (максимум 10 + 8·6 = 58)
  REGROW_BASE: 75,     // секунд, пока у остриженной овцы отрастёт шерсть (было 45; -40% скорости по просьбе тестировщика)
  GOLD_MULT: 10,       // во сколько раз золотая овца богаче
  CELL_HP: 4,          // «прочность» шерсти: больше = дольше стрижка
};

// Покупка овец: цена = base × growth^(сколько уже куплено) × множитель цены шерсти (порода × прилавок × мастерская).
// Цена растёт вместе с экономикой, иначе овцы быстро стали бы копеечными (расчёт: отчёт по балансу).
const SHEEP_PRICE = { base: 60, growth: 1.25 };   // цена растёт на 25% с каждой купленной овцой (TASK-023, вариант А)
const sheepPrice = (n, M) => Math.round(SHEEP_PRICE.base * Math.pow(SHEEP_PRICE.growth, n) * M);
// Особые овцы (награды за задания): множитель к шерсти и цвет шерсти
const SHEEP_KINDS = { normal: { n: 'Обычная', m: 1, coat: '#fff1e8' }, bred: { n: 'Породистая', m: 2, coat: '#d9c6ff' }, champ: { n: 'Чемпионская', m: 4, coat: '#bff3ff' } };

// Инструменты. w, h — полуразмеры области стрижки в метрах (ширина, высота), s — скорость
// Размер зоны стрижки зависит и от инструмента, и от прокачки (TASK-026): w, h — полуразмеры (м) инструмента при нулевой
// «Ширине захвата»; «Ширина захвата» увеличивает ширину зоны на WIDE_STEP за уровень. Бритва и старше теперь заметно уже, чем раньше; шире зона становится прокачкой.
const WIDE_STEP = 0.35;
const TOOLS = [
  { n: 'Ножницы',            w: 0.08, h: 0.08, s: 3 },
  { n: 'Нож цирюльника',     w: 0.10, h: 0.06, s: 5,  cost: 80 },
  { n: 'Бритвенный станок',  w: 0.12, h: 0.07, s: 8,  cost: 350 },
  { n: 'Электромашинка',     w: 0.16, h: 0.09, s: 14, cost: 2500 },
  { n: 'Проф. оборудование', w: 0.21, h: 0.12, s: 26, cost: 20000 },
  { n: 'Ионный триммер',     w: 0.27, h: 0.16, s: 55, cost: 250000 },
];
const BREEDS = [
  { n: 'Дворовая', m: 1 }, { n: 'Меринос', m: 1.5 }, { n: 'Ангора', m: 2.5 }, { n: 'Розовая шерсть', m: 5 }, { n: 'Золотое руно', m: 10 },
];
const CARTS = [
  { n: 'Пешком', sp: 0 }, { n: 'Тачка', sp: 0.10 }, { n: 'Тележка', sp: 0.20 }, { n: 'Повозка', sp: 0.35 }, { n: 'Фургон', sp: 0.50 },   // sp: прибавка к скорости ходьбы и бега
];
const STALLS = [
  { n: 'Коврик на земле', m: 1 }, { n: 'Прилавок', m: 1.25 }, { n: 'Лавка', m: 1.6 }, { n: 'Магазин', m: 2.2 }, { n: 'Торговый дом', m: 3.5 },
];
const SHOPS = [
  { n: 'Сырая шерсть', m: 1 }, { n: 'Прялка (пряжа)', m: 1.5 }, { n: 'Ткацкий станок (ткань)', m: 2.5 }, { n: 'Швейная (одежда)', m: 5 }, { n: 'Бутик', m: 10 },
];
// Загон -> конвейер: int — секунд между автоматической подачей овцы на стол
const CONV = [
  { n: 'Нет',          int: 0,  d: 'Овец берёте на поводок вручную' },
  { n: 'Лоток',        int: 24, d: 'Овцы сами скатываются к столам, редко' },
  { n: 'Рампа',        int: 12, d: 'Подача вдвое чаще, овцы идут по рампе' },
  { n: 'Конвейер',     int: 6,  d: 'Движущаяся лента от ворот к столам' },
  { n: 'Автоконвейер', int: 3,  d: 'Столы заправляются сразу, золотые овцы идут первыми' },
];
// Столы: rot — скорость поворота овцы, speed — бонус к скорости стрижки, thr — доля шерсти, после которой овца считается остриженной
const TABLES = [
  { n: 'Колода',               rot: 1,   speed: 1,    thr: 0.04, d: 'Овцу поворачиваете вручную (Z/X, колёсико)' },
  { n: 'Поворотный круг',      rot: 2.4, speed: 1,    thr: 0.04, d: 'Овца вращается в 2,4 раза быстрее' },
  { n: 'Стол с подсветкой',    rot: 2.4, speed: 1,    thr: 0.04, d: 'Последняя шерсть (меньше 18%) мигает оранжевым' },
  { n: 'Авто-поворот',         rot: 2.4, speed: 1,    thr: 0.04, d: 'Стол сам поворачивает овцу непостриженной стороной к вам' },
  { n: 'Роботизированный стол', rot: 3.5, speed: 1.25, thr: 0.12, d: 'Стрижка на 25% быстрее, остаток до 12% срезается сам' },
];
const JUMPS = [0, 0.7, 1.2, 1.8];       // высота прыжка по уровням (м)
const DOG_INT = [14, 8, 4];             // сек между подачей овцы псом (Пастушья выучка 1..3)

const geo = (b, g) => l => Math.round(b * Math.pow(g, l));
const arr = a => l => a[l];
const cm = m => Math.round(m * 200);    // полуразмер (м) -> поперечник (см)
// Выкуп фермы: фиксированная сумма, не растёт. Вносить можно частями через банкомат в сарае.
const BUYOUT = 25000000;
const STR_MAX = 10;   // уровней «Силы»
const STR_CAP = [60, 80, 110, 160, 220, 300, 410, 570, 790, 1090, 1500];   // вместимость мешка по уровням: растёт в процентах (×1,38 за уровень)
// Цены улучшений (TASK-024, «пакет Д», расчёт в docs/economy-calc-2026-12-01.md): «мягкая» группа растёт ×2,2 за уровень,
// Сила ×2, остальные цены заданы таблицами; всё умножается на PRICE_MULT (подгонка длины игры к ~5 часам).
const PRICE_MULT = 1.2;
const SOFT_R = 2.2;
// Вещи для персонажа (гардероб в сарае): по 3 вещи в каждой ячейке, надевается одна на ячейку; небольшие бафы складываются с улучшениями.
// buff: price — цена шерсти, cap — вместимость мешка, move — скорость ходьбы, speed — скорость стрижки, combo — пауза серии, gold — шанс золотой овцы (доли).
const WEAR_SLOTS = [
  { id: 'hat',    n: 'ГОЛОВА',    icon: 'w_hat' },
  { id: 'coat',   n: 'ОДЕЖДА',    icon: 'w_coat' },
  { id: 'boots',  n: 'ОБУВЬ',     icon: 'w_boots' },
  { id: 'gloves', n: 'ПЕРЧАТКИ',  icon: 'w_gloves' },
  { id: 'charm',  n: 'ТАЛИСМАН',  icon: 'w_charm' },
];
const WEAR = [
  { id: 'hat1',    slot: 'hat',    n: 'Соломенная шляпа',   cost: 600,    buff: { price: 0.03 },             d: 'Цена шерсти +3%' },
  { id: 'hat2',    slot: 'hat',    n: 'Кепка стригаля',     cost: 9000,   buff: { price: 0.05 },             d: 'Цена шерсти +5%' },
  { id: 'hat3',    slot: 'hat',    n: 'Праздничный цилиндр', cost: 140000, buff: { price: 0.08 },            d: 'Цена шерсти +8%' },
  { id: 'coat1',   slot: 'coat',   n: 'Рабочий жилет',      cost: 500,    buff: { cap: 0.05 },               d: 'Мешок +5%' },
  { id: 'coat2',   slot: 'coat',   n: 'Куртка с карманами', cost: 8000,   buff: { cap: 0.10 },               d: 'Мешок +10%' },
  { id: 'coat3',   slot: 'coat',   n: 'Плащ-сумка',         cost: 120000, buff: { cap: 0.15 },               d: 'Мешок +15%' },
  { id: 'boots1',  slot: 'boots',  n: 'Резиновые сапоги',   cost: 400,    buff: { move: 0.04 },              d: 'Ходьба и бег +4%' },
  { id: 'boots2',  slot: 'boots',  n: 'Кожаные ботинки',    cost: 7000,   buff: { move: 0.08 },              d: 'Ходьба и бег +8%' },
  { id: 'boots3',  slot: 'boots',  n: 'Скороходы',          cost: 100000, buff: { move: 0.12 },              d: 'Ходьба и бег +12%' },
  { id: 'gloves1', slot: 'gloves', n: 'Тёплые варежки',     cost: 800,    buff: { speed: 0.03 },             d: 'Скорость стрижки +3%' },
  { id: 'gloves2', slot: 'gloves', n: 'Кожаные перчатки',   cost: 12000,  buff: { speed: 0.06 },             d: 'Скорость стрижки +6%' },
  { id: 'gloves3', slot: 'gloves', n: 'Перчатки мастера',   cost: 180000, buff: { speed: 0.09 },             d: 'Скорость стрижки +9%' },
  { id: 'charm1',  slot: 'charm',  n: 'Овечий колокольчик', cost: 1000,   buff: { combo: 0.06 },             d: 'Пауза серии +6%' },
  { id: 'charm2',  slot: 'charm',  n: 'Счастливая подкова', cost: 15000,  buff: { combo: 0.12 },             d: 'Пауза серии +12%' },
  { id: 'charm3',  slot: 'charm',  n: 'Золотое руно',       cost: 220000, buff: { combo: 0.18, gold: 0.003 }, d: 'Пауза серии +18%, шанс золотой овцы +0,3%' },
];
const WEAR_MAP = Object.fromEntries(WEAR.map(w => [w.id, w]));
// Достижения: заготовка. Ачивки будут придуманы позже; стенд в сарае уже показывает пустые ячейки.
// Условия проверяются в game3d.js (ACH_TESTS) по id; счётчики событий лежат в S.stat.
const ACHIEVEMENTS = [
  { id: 'first',    name: 'Первая стрижка',   desc: 'Остричь первую овцу',                        icon: 'tool0' },
  { id: 'golden',   name: 'Золотое руно',      desc: 'Остричь золотую овцу',                       icon: ['sheep', { w: '#ffec27', d: '#ffa300' }] },
  { id: 'clean',    name: 'Чистюля',           desc: '5 чистых стрижек подряд, без пропусков',    icon: 'sharp' },
  { id: 'rhythm',   name: 'В ритме',           desc: 'Разогнать серию стрижки до ×2',              icon: 'rhythm' },
  { id: 'friend',   name: 'Лучший друг',       desc: 'Погладить пса 25 раз',                       icon: 'dog' },
  { id: 'tranche',  name: 'Первый транш',      desc: 'Внести первые деньги в выкуп фермы',         icon: 'coin' },
  { id: 'fashion',  name: 'Модник',            desc: 'Надеть вещи во всех пяти ячейках',           icon: 'w_hat' },
  { id: 'hundred',  name: 'Сотня',             desc: 'Остричь 100 овец',                           icon: 'sheep' },
  { id: 'million',  name: 'Миллионер',         desc: 'Накопить 1 000 000 монет разом',             icon: 'coin' },
  { id: 'owner',    name: 'Хозяин фермы',      desc: 'Полностью выкупить ферму',                   icon: 'auto' },
];
const needDog = () => (lvl('dog') < 1 ? 'Сначала купите щенка' : null);

// ---------- панели (у каждого объекта в мире своя) ----------
const PANELS = {
  bench:   { title: 'ВЕРСТАК',      sub: 'Инструмент и техника стрижки', icon: 'tool0',    items: ['tool', 'wide', 'sharp', 'rhythm'] },
  bag:     { title: 'МЕШОК',        sub: 'Снаряжение стригаля',          icon: 'bag',      items: ['str', 'cart', 'herd', 'jump'] },
  kennel:  { title: 'БУДКА',        sub: 'Питомец',                      icon: 'dog',      items: ['dog', 'shepherd', 'nose', 'treats'] },
  pen:     { title: 'ЗАГОН',        sub: 'Стадо и конвейер',             icon: 'pen',      items: ['breed', 'pasture', 'pen', 'conv'] },
  tables:  { title: 'СТОЛЫ',        sub: 'Станции стрижки',              icon: 'stations', items: ['stations', 'tabletier'] },
  market:  { title: 'РЫНОК',        sub: 'Торговля',                     icon: 'stall',    items: ['stall', 'shop'] },
  atm:     { title: 'БАНКОМАТ',     sub: 'Выкуп фермы',                  icon: 'seller',   items: [] },
  inv:     { title: 'ИНВЕНТАРЬ',     sub: 'Внешний вид, инструменты, вещи', icon: 'bag',     items: [] },
  wear:    { title: 'ГАРДЕРОБ',     sub: 'Вещи с небольшими бафами',     icon: 'w_coat',   items: [] },
  ach:     { title: 'ДОСТИЖЕНИЯ',   sub: 'Стенд сарая',                  icon: 'w_charm',  items: [] },
  board:   { title: 'ДОСКА НАЙМА',  sub: 'Помощники, продавцы и автоферма',        icon: 'helper',   items: ['helper', 'seller', 'auto'] },
};

// ---------- улучшения ----------
// icon(l) -> ключ иконки или [ключ, {палитра}]; l — текущий уровень
const ITEMS = [
  // ===== ВЕРСТАК =====
  { id: 'tool', name: 'Инструмент', max: 5, cost: l => TOOLS[l + 1].cost, gate: 'q:s3',
    icon: l => 'tool' + Math.min(l + 1, 5),
    now:  l => `${TOOLS[l].n}: захват ${cm(TOOLS[l].w)}×${cm(TOOLS[l].h)} см, скорость ${TOOLS[l].s}`,
    next: l => `${TOOLS[l + 1].n}: захват ${cm(TOOLS[l + 1].w)}×${cm(TOOLS[l + 1].h)} см, скорость ${TOOLS[l + 1].s}` },
  { id: 'wide', name: 'Ширина захвата', max: 8, cost: geo(80, SOFT_R), icon: 'wide',
    now: l => `Зона стрижки шире на ${Math.round(100 * WIDE_STEP * l)}%`, next: () => `Зона стрижки шире ещё на ${Math.round(100 * WIDE_STEP)}%` },
  { id: 'sharp', name: 'Острые лезвия', max: 8, cost: geo(100, SOFT_R), icon: 'sharp',
    now: l => `Скорость стрижки +${15 * l}%`, next: () => 'Шерсть срезается на 15% быстрее' },
  { id: 'rhythm', name: 'Ритм', max: 5, cost: geo(300, SOFT_R), gate: 'rhythm', icon: 'rhythm',
    info: 'Стригите, не отрываясь от овцы: чем дольше без остановки, тем дороже каждая следующая шерстинка (цифра «×» в центре экрана). Остановились надолго, и цифра падает до единицы. «Ритм» поднимает потолок цифры и позволяет отдыхать подольше.',
    now: l => `Цена шерсти растёт до ×${(2 + 0.4 * l).toFixed(1)}, можно отдыхать до ${(1.5 + 0.25 * l).toFixed(2)} с`,
    next: l => `Цена шерсти растёт до ×${(2.4 + 0.4 * l).toFixed(1)}, можно отдыхать до ${(1.75 + 0.25 * l).toFixed(2)} с` },

  // ===== МЕШОК =====
  { id: 'str', name: 'Сила', max: STR_MAX, cost: geo(40, 2), icon: 'str',
    info: 'Крепкие руки носят больше: в мешок влезает больше шерсти, а на рынок можно ходить реже.',
    now: l => `Мешок на ${STR_CAP[l]} шерсти`, next: l => `Мешок на ${STR_CAP[l + 1]} шерсти (+${STR_CAP[l + 1] - STR_CAP[l]})` },
  { id: 'cart', name: 'Транспорт', max: 4, cost: arr([200, 2500, 30000, 400000]), icon: 'cart',
    info: 'Быстрее ходите и бегаете: дорога от загона к столам и рынку занимает меньше времени.',
    now: l => l ? `${CARTS[l].n}: ходьба и бег быстрее на ${Math.round(CARTS[l].sp * 100)}%` : 'Пока вы ходите пешком, скорость обычная',
    next: l => `${CARTS[l + 1].n}: ходьба и бег быстрее на ${Math.round(CARTS[l + 1].sp * 100)}%` + (l ? ` (сейчас на ${Math.round(CARTS[l].sp * 100)}%)` : '') },
  { id: 'herd', name: 'Поводок', max: 5, cost: arr([120, 700, 4500, 28000, 150000]), icon: 'herd',
    now: l => `Овец за раз: ${1 + l}`, next: l => `Овец за раз: ${2 + l}` },
  { id: 'jump', name: 'Прыжок', max: 3, cost: arr([150, 2500, 40000]), gate: 'jump', icon: 'jump',
    now: l => l ? `Пробел: прыжок на ${JUMPS[l]} м` : 'Прыгать пока не умеете',
    next: l => l ? `Прыжок на ${JUMPS[l + 1]} м: можно запрыгнуть на стол` : 'Пробел: прыжок на 0,7 м' },

  // ===== БУДКА =====
  { id: 'dog', name: 'Щенок', max: 1, cost: () => 500, gate: 'dog', icon: 'dog',
    now: () => 'Будка пока пуста', next: () => 'Пёс ходит за вами. Гладьте его [F]: он принесёт удачу' },
  { id: 'shepherd', name: 'Пастушья выучка', max: 3, cost: arr([900, 8000, 70000]), req: needDog, gate: 'dog2', icon: 'shepherd',
    now: l => l ? `Пёс гонит овцу на стол каждые ${DOG_INT[l - 1]} с` : 'Не обучен',
    next: l => `Пёс гонит овцу на стол каждые ${DOG_INT[l]} с` },
  { id: 'nose', name: 'Нюх на золото', max: 5, cost: geo(700, SOFT_R), req: needDog, gate: 'gold', icon: 'nose',
    now: l => `Шанс золотой овцы +${1.5 * l}%`, next: () => 'Шанс золотой овцы +1,5%' },
  { id: 'treats', name: 'Лакомства', max: 3, cost: arr([800, 7000, 60000]), req: needDog, gate: 'dog2', icon: 'treats',
    info: 'Пёс с лакомствами счастлив дольше. Пока шкала «ПЁС» вверху не пуста, шерсть продаётся дороже, а лакомства добавляют к этой надбавке. Гладьте пса [F], чтобы шкала не опустела.',
    now: l => `Пока пёс счастлив: цена шерсти +${10 + 10 * l}%, шкала падает на ${25 * l}% медленнее`, next: l => `Пока пёс счастлив: цена шерсти +${20 + 10 * l}%, шкала падает на ${25 * (l + 1)}% медленнее` },

  // ===== ЗАГОН =====
  { id: 'breed', name: 'Порода', max: 4, cost: arr([400, 5000, 80000, 1500000]),
    icon: l => ['sheep', { w: ['#fff1e8', '#f3e2bd', '#e8d8ff', '#ff9fc0', '#ffec27'][Math.min(l + 1, 4)] }],
    now: l => `${BREEDS[l].n}: шерсть ×${BREEDS[l].m}`, next: l => `${BREEDS[l + 1].n}: шерсть ×${BREEDS[l + 1].m}` },
  { id: 'pasture', name: 'Пастбище', max: 8, cost: geo(200, SOFT_R), icon: 'pasture',
    now: l => `Шерсть отрастает быстрее на ${30 * l}%`, next: () => 'Шерсть отрастает на 30% быстрее' },
  { id: 'pen', name: 'Расширение загона', max: 6, cost: geo(300, SOFT_R), icon: 'pen',
    info: 'Загон побольше: в нём помещается больше овец, и он заметно разрастается. Сами овцы покупаются в этом же окне, в карточке «Овцы на ферме».',
    now: l => `Загон вмещает ${CFG.PEN_START + CFG.PEN_STEP * l} овец`, next: l => `Загон вмещает ${CFG.PEN_START + CFG.PEN_STEP * (l + 1)} овец (+${CFG.PEN_STEP})` },
  { id: 'conv', name: 'Конвейер', max: 4, cost: arr([1500, 12000, 120000, 1500000]), gate: 'conv', icon: 'conv',
    now: l => `${CONV[l].n}${CONV[l].int ? ': подача каждые ' + CONV[l].int + ' с' : ''}. ${CONV[l].d}`,
    next: l => `${CONV[l + 1].n}: подача каждые ${CONV[l + 1].int} с. ${CONV[l + 1].d}` },

  // ===== СТОЛЫ =====
  { id: 'stations', name: 'Станции стрижки', max: 3, cost: arr([250, 4000, 60000]), icon: 'stations',
    now: l => `Столов: ${1 + l}`, next: l => `Столов: ${2 + l}` },
  { id: 'tabletier', name: 'Модель стола', max: 4, cost: arr([600, 6000, 60000, 600000]), gate: 'table', icon: 'tabletier',
    now: l => `${TABLES[l].n}. ${TABLES[l].d}`, next: l => `${TABLES[l + 1].n}. ${TABLES[l + 1].d}` },

  // ===== РЫНОК =====
  { id: 'stall', name: 'Прилавок', max: 4, cost: arr([500, 8000, 150000, 3000000]), icon: 'stall',
    now: l => `${STALLS[l].n}: цена ×${STALLS[l].m}`, next: l => `${STALLS[l + 1].n}: цена ×${STALLS[l + 1].m}` },
  { id: 'shop', name: 'Мастерская', max: 4, cost: arr([1500, 25000, 400000, 8000000]), gate: 'shop', icon: 'shop',
    info: 'В мастерской шерсть превращается в пряжу, ткань, одежду, а потом и в бутик. Вся проданная шерсть, и ваша, и помощников, стоит дороже. Надбавка складывается с породой и прилавком.',
    now: l => `${SHOPS[l].n}: цена шерсти ×${SHOPS[l].m}`, next: l => `${SHOPS[l + 1].n}: цена шерсти ×${SHOPS[l + 1].m} (сейчас ×${SHOPS[l].m})` },
  { id: 'seller', name: 'Продавец', max: 2, cost: arr([5000, 80000]), gate: 'seller', icon: 'seller',
    req: () => (lvl('helper') < 1 ? 'Сначала наймите подмастерье' : (lvl('str') < STR_MAX && lvl('cart') < 4) ? 'Сначала «Сила» или «Транспорт» на максимум' : null),
    now: l => ['Нет', 'Сам продаёт склад', 'Склад + курьер забирает мешок'][l],
    next: l => ['Сам продаёт шерсть со склада', 'Курьер забирает и мешок'][l] },

  // ===== ДОСКА НАЙМА =====
  { id: 'helper', name: 'Подмастерье', max: 5, cost: arr([4000, 25000, 150000, 1000000, 6000000]), gate: 'q:s7', icon: 'helper',
    req: () => (lvl('tool') < 2 ? 'Сначала бритвенный станок' : null),
    info: 'Подмастерье сам стрижёт овец на столах и перенимает половину ваших «Острых лезвий» и «Ширины захвата». Комбо и бонус за чистую стрижку остаются только у вас. Если овец на столах не хватает (помогают конвейер и пёс), лишние подмастерья стоят без дела.',
    now: l => `Подмастерьев: ${l}. Скорость каждого растёт вместе с вашими «Лезвиями» и «Шириной» (половина бонуса)`, next: () => 'Ещё один подмастерье стрижёт сам' },
  { id: 'auto', name: 'АВТОФЕРМА', max: 1, cost: () => 30000000, icon: 'auto',
    req: () => (lvl('helper') < 5 || lvl('conv') < 4 || lvl('seller') < 2) ? 'Нужны: подмастерья 5, автоконвейер, продавец 2' : null,
    now: l => l ? 'ЗАПУЩЕНА: подмастерья стригут вдвое быстрее, конвейер подаёт овец вдвое чаще, цена шерсти +25%' : 'Не запущена',
    next: () => 'Запустит ферму: подмастерья стригут вдвое быстрее, конвейер подаёт овец вдвое чаще, цена шерсти +25%' },
];
ITEMS.forEach(it => { const c0 = it.cost; it.cost = l => Math.round(c0(l) * PRICE_MULT); });


// ---------- готовые модели персонажа: по 5 на каждый пол (пиксель-арт 12×16, рисуется кодом) ----------
const HEROES = {
  m: [
    { n: 'Фермер',    skin: '#ffccaa', hair: '#8a4326', style: 'short',  hat: 'straw', hatc: '#f2d36b', top: '#fff1e8', acc: '#29adff', overalls: true, pants: '#29adff', boots: '#5f574f' },
    { n: 'Бородач',   skin: '#f0b98d', hair: '#c9581e', style: 'short',  hat: 'cap',   hatc: '#008751', top: '#d6264f', acc: '#7e2553', plaid: true, beard: '#c9581e', pants: '#1d2b53', boots: '#3b2412' },
    { n: 'Старожил',  skin: '#ffd2b8', hair: '#c2c3c7', style: 'short',  hat: null,    top: '#83769c', acc: '#5f574f', vest: true, glasses: true, stache: '#c2c3c7', pants: '#5f574f', boots: '#3b2412' },
    { n: 'Юноша',     skin: '#8a5a3c', hair: '#1d1d2b', style: 'spiky',  hat: null,    top: '#ffa300', acc: '#fff1e8', pants: '#1d2b53', boots: '#fff1e8' },
    { n: 'Пастух',    skin: '#e8b48a', hair: '#5f3a1c', style: 'short',  hat: 'wide',  hatc: '#8a5a2b', top: '#c9a04a', acc: '#8a5a2b', stache: '#5f3a1c', pants: '#5f574f', boots: '#3b2412' },
  ],
  f: [
    { n: 'Фермерша',  skin: '#ffccaa', hair: '#f2c94c', style: 'braids', hat: 'straw', hatc: '#f2d36b', dress: '#ff77a8', acc: '#fff1e8', boots: '#ab5236' },
    { n: 'Рыжая',     skin: '#ffd2b8', hair: '#d9531e', style: 'pony',   hat: null,    top: '#fff1e8', acc: '#008751', overalls: true, pants: '#008751', boots: '#5f574f', freckles: true },
    { n: 'Бабушка',   skin: '#ffd2b8', hair: '#e8e8ee', style: 'bun',    hat: null,    dress: '#7e2553', acc: '#c9a04a', glasses: true, boots: '#3b2412' },
    { n: 'Студентка', skin: '#8a5a3c', hair: '#1d1d2b', style: 'bob',    hat: null,    top: '#29adff', acc: '#fff1e8', pants: '#5f574f', boots: '#ff004d' },
    { n: 'Пастушка',  skin: '#e8b48a', hair: '#5f3a1c', style: 'braids', hat: 'band',  hatc: '#ff004d', dress: '#ffa300', acc: '#8a4326', boots: '#3b2412' },
  ],
};
const _hc = {};
function heroCanvas(gender, idx) {
  const key = gender + idx; if (_hc[key]) return _hc[key];
  const sp = HEROES[gender][idx] || HEROES[gender][0], c = document.createElement('canvas'); c.width = 12; c.height = 16; const g = c.getContext('2d');
  const P = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  // ноги, обувь
  if (sp.dress) { P(3, 13, 2, 1, sp.skin); P(7, 13, 2, 1, sp.skin); } else { P(3, 12, 2, 2, sp.pants); P(7, 12, 2, 2, sp.pants); }
  P(3, 14, 2, 2, sp.boots); P(7, 14, 2, 2, sp.boots);
  // туловище
  if (sp.dress) { P(2, 8, 8, 2, sp.dress); P(1, 10, 10, 3, sp.dress); P(1, 12, 10, 1, sp.acc); P(5, 8, 2, 1, sp.acc); }
  else { P(2, 8, 8, 4, sp.top); P(1, 8, 1, 4, sp.top); P(10, 8, 1, 4, sp.top);
    if (sp.overalls) { P(3, 8, 1, 3, sp.acc); P(8, 8, 1, 3, sp.acc); P(3, 10, 6, 3, sp.acc); }
    if (sp.vest) { P(2, 8, 2, 4, sp.acc); P(8, 8, 2, 4, sp.acc); }
    if (sp.plaid) for (let x = 2; x < 10; x += 2) for (let y = 8; y < 12; y += 2) P(x, y, 1, 1, sp.acc);
    else if (!sp.overalls && !sp.vest) P(5, 8, 2, 1, sp.acc);
  }
  P(1, 12, 1, 1, sp.skin); P(10, 12, 1, 1, sp.skin);
  // голова
  const lum = parseInt(sp.skin.slice(1, 3), 16) * 0.3 + parseInt(sp.skin.slice(3, 5), 16) * 0.59 + parseInt(sp.skin.slice(5, 7), 16) * 0.11, eye = lum < 120 ? '#fff1e8' : '#1d2b53';   // на тёмной коже глаза светлые
  P(3, 3, 6, 5, sp.skin); P(4, 5, 1, 1, eye); P(7, 5, 1, 1, eye); P(5, 7, 2, 1, '#c0003c');
  if (sp.freckles) { P(4, 6, 1, 1, '#c97a4a'); P(7, 6, 1, 1, '#c97a4a'); }
  if (sp.beard) { P(3, 6, 6, 2, sp.beard); P(5, 7, 2, 1, '#c0003c'); }
  if (sp.stache) P(4, 6, 4, 1, sp.stache);
  if (sp.glasses) { P(3, 5, 3, 1, '#2b2b2b'); P(6, 5, 3, 1, '#2b2b2b'); P(4, 5, 1, 1, '#1d2b53'); P(7, 5, 1, 1, '#1d2b53'); }
  // причёска
  const h = sp.hair;
  P(3, 2, 6, 2, h); P(2, 3, 1, 3, h); P(9, 3, 1, 3, h);
  if (sp.style === 'braids') { P(2, 6, 1, 4, h); P(9, 6, 1, 4, h); P(2, 10, 1, 1, '#ff77a8'); P(9, 10, 1, 1, '#ff77a8'); }
  else if (sp.style === 'pony') { P(10, 4, 1, 5, h); P(11, 6, 1, 3, h); }
  else if (sp.style === 'bun') { P(5, 0, 2, 2, h); P(4, 1, 4, 1, h); }
  else if (sp.style === 'bob') { P(2, 6, 1, 3, h); P(9, 6, 1, 3, h); P(3, 3, 6, 1, h); }
  else if (sp.style === 'spiky') { P(3, 1, 1, 1, h); P(5, 1, 1, 1, h); P(7, 1, 1, 1, h); P(8, 1, 1, 1, h); }
  // головной убор
  if (sp.hat === 'straw') { P(1, 2, 10, 1, '#e0b84a'); P(3, 0, 6, 2, sp.hatc); P(3, 1, 6, 1, '#c0003c'); }
  else if (sp.hat === 'cap') { P(3, 1, 6, 2, sp.hatc); P(2, 3, 8, 1, sp.hatc); }
  else if (sp.hat === 'wide') { P(0, 2, 12, 1, sp.hatc); P(3, 0, 6, 2, sp.hatc); P(3, 1, 6, 1, '#3b2412'); }
  else if (sp.hat === 'band') { P(3, 2, 6, 1, sp.hatc); P(9, 2, 2, 2, sp.hatc); }
  return (_hc[key] = c);
}
const heroURL = (gender, idx) => heroCanvas(gender, idx).toDataURL();

// ---------- иконки 10×10 (пиксель-арт) ----------
const ICON_PAL = { k: '#1d2b53', w: '#fff1e8', g: '#c2c3c7', d: '#5f574f', r: '#ff004d', o: '#ffa300', y: '#ffec27', l: '#00e436', e: '#008751',
  b: '#29adff', p: '#ff77a8', n: '#ab5236', t: '#c97a4a', c: '#7df9ff', v: '#7e2553', a: '#ffccaa', s: '#83769c' };
const ICONS = {
  tool0: ['.g......g.', '.gg....gg.', '..gg..gg..', '...gggg...', '....gg....', '...gggg...', '..gg..gg..', '.ooo..ooo.', '.o.o..o.o.', '.ooo..ooo.'],
  tool1: ['........gw', '.......gw.', '......gw..', '.....gw...', '....gw....', '...nn.....', '..ntn.....', '.ntn......', '.nn.......'],
  tool2: ['..gggggg..', '..gwwwwg..', '..dddddd..', '....nn....', '....nn....', '....nn....', '....nn....', '....nn....', '....kk....'],
  tool3: ['...bbbb...', '..bbbbbb..', '..bbwwbb..', '..bbbbbb..', '..bbbbbb..', '..bbbbbb..', '..kkkkkk..', '.gggggggg.', '.g.g.g.gg.', '.k.k.k.kk.'],
  tool4: ['..dddddd..', '.dkkkkkkd.', '.dkooookd.', '.dkkkkkkd.', '.dkkkkkkd.', '.dkkkkkkd.', '.dddddddd.', '.gggggggg.', '.wgwgwgwg.', '.k.k.k.k..'],
  tool5: ['..vvvvvv..', '.vvccccvv.', '.vvccccvv.', '.vvvvvvvv.', '.vvvvvvvv.', '.vvvvvvvv.', '..cccccc..', '.cwcwcwcw.', '.wcwcwcwc.'],
  wide:  ['..........', '..y....y..', '.yy....yy.', 'yyyyyyyyyy', 'yyyyyyyyyy', '.yy....yy.', '..y....y..', '..........', '.k......k.', '.k......k.'],
  sharp: ['.......y..', '......yyy.', '.......y..', '.....gg...', '....ggw...', '...ggw....', '..ggw.....', '.ggw..y...', '.nn..yyy..', 'nn....y...'],
  rhythm: ['...pppppp.', '...p....p.', '...p....p.', '...p....p.', '...p....p.', '.ppp..ppp.', 'pppp.pppp.', '.pp...pp..'],
  str:   ['..........', '.kk....kk.', 'kddk..kddk', 'kddkkkkddk', 'kddggggddk', 'kddkkkkddk', 'kddk..kddk', '.kk....kk.'],
  cart:  ['..........', '..tttttt..', '.tttttttt.', '.tnnnnnnt.', '..nnnnnn..', 'nn.nnnnn..', 'nn...kk...', '.....kdk..', '.....kk...'],
  herd:  ['..wwww....', '.wwwwwwdd.', 'wwwwwwwddr', 'wwwwwwwdrr', '.wwwwww.r.', '..k.k.k.r.', '..k.k.k.rr', '.......r..'],
  jump:  ['....yy....', '...yyyy...', '..yyyyyy..', '....yy....', '....yy....', '.nnnnn....', '.nnnnnn...', '.nnnnnnnn.', '.kkkkkkkk.'],
  dog:   ['nn......nn', 'nnn....nnn', '.nnnnnnnn.', '.nwknnkwn.', '.nnnnnnnn.', '..nnaaan..', '..naakaan.', '...naaan..', '....nnn...'],
  shepherd: ['..........', '.ggggggg..', 'gwwwwwwgg.', 'gwkkkkwgo.', 'gwwwwwwgo.', '.ggggggg.o', '.........o'],
  nose:  ['.aa..aa...', '.aa..aa...', '..........', 'aa.aaaa.aa', 'aa.aaaa.aa', '..aaaaaa.y', '..aaaaaayy', '...aaaa..y'],
  treats: ['..........', '.ww....ww.', 'wwwwwwwwww', 'wwwwwwwwww', '.ww....ww.'],
  w_hat:    ['..........', '...yyyy...', '..yyyyyy..', '.yyyyyyyy.', 'oooooooooo', '..........'],
  w_coat:   ['.nn....nn.', 'nnnnnnnnnn', 'nnbbbbbbnn', 'nnbbbbbbnn', '.nbbbbbbn.', '..bbbbbb..', '..bbbbbb..', '..bbbbbb..'],
  w_boots:  ['..........', '.nn.......', '.nn.......', '.nn.......', '.nnnnn....', 'nnnnnnn...', 'kkkkkkk...'],
  w_gloves: ['.w.w.w.w..', '.wwwwwww..', '.wwwwwww..', '.wwwwwww..', '..wwwww...', '..rrrrr...'],
  w_charm:  ['....yy....', '...yyyy...', '..yy..yy..', '..y....y..', '..yy..yy..', '...yyyy...', '....yy....', '....oo....'],
  hero_m: ['...yyyy...', '.yyyyyyyy.', '..aaaaaa..', '..akaaka..', '..aaaaaa..', '...aaaa...', '..bbbbbb..', '.bbbbbbbb.', '.bb.bb.bb.', '..bb..bb..'],
  hero_f: ['...yyyy...', '.yyyyyyyy.', 'n.aaaaaa.n', 'n.akaaka.n', 'n.aaaaaa.n', '..n.aa.n..', '..pppppp..', '.pppppppp.', '.pppppppp.', '..pp..pp..'],
  coin:  ['..........', '...yyyy...', '..yoooyy..', '.yoyyyoyy.', '.yoyooyoy.', '.yoyooyoy.', '.yoyyyoyy.', '..yoooyy..', '...yyyy...'],
  sheep: ['..........', '..wwww....', '.wwwwwwdd.', 'wwwwwwwddd', 'wwwwwwwdd.', '.wwwwww...', '..k.k.k...', '..k.k.k...'],
  pasture: ['..e..e..e.', '..e.ee.ee.', '.ee.ee.ee.', '.eeeleeeee', 'eeeeeeeeee', 'nnnnnnnnnn', 'nnnnnnnnnn'],
  pen:   ['..........', '.n..n..n..', '.n..n..n..', 'nnnnnnnnnn', '.n..n..n..', '.n..n..n..', 'nnnnnnnnnn', '.n..n..n..', '.n..n..n..', '.k..k..k..'],
  conv:  ['..........', '....y.....', '....yy....', 'yyyyyyy...', '....yy....', '....y.....', '.kkkkkkkkk', 'kdgdgdgdgd', '.kkkkkkkkk'],
  stations: ['..........', '..........', '..........', 'tttttttttt', 'tnnnnnnnnt', '.n......n.', '.n......n.', '.n......n.', '.n......n.', '.k......k.'],
  tabletier: ['....gg....', '.g.gggg.g.', '.gggddggg.', '..gd..dg..', 'ggdd..ddgg', 'ggdd..ddgg', '..gd..dg..', '.gggddggg.', '.g.gggg.g.', '....gg....'],
  stall: ['rrwwrrwwrr', 'rrwwrrwwrr', '.rwwrrwwr.', '..........', '.n......n.', '.n.wwww.n.', '.nttttttn.', '.nttttttn.', '.n......n.', '.k......k.'],
  shop:  ['..gggggg..', '..gwwwwg..', '...pppp...', '..pppppp..', '..pppppp..', '..pppppp..', '...pppp...', '..gwwwwg..', '..gggggg..'],
  seller: ['...yyyy...', '..yyyyyy..', '.yyooooyy.', '.yyoyyyyy.', '.yyooooyy.', '.yyyyyoyy.', '.yyooooyy.', '..yyyyyy..', '...yyyy...'],
  helper: ['...oooo...', '..oooooo..', '...aaaa...', '...akak...', '...aaaa...', '..llllll..', '.allllllla', '..llllll..', '..vv..vv..', '..kk..kk..'],
  auto:  ['....yy....', '....kk....', '.gggggggg.', '.gcwggwcg.', '.gggggggg.', '.gkkkkkkg.', '.gggggggg.', '..gggggg..', '.gg....gg.', '.kk....kk.'],
  bag:   ['...nnnn...', '..nnttnn..', '...nnnn...', '..nnnnnn..', '.nnttttnn.', '.nnttttnn.', '.nnttttnn.', '..nnnnnn..'],
  mail:  ['..........', '.wwwwwwww.', '.wkwwwwkw.', '.wwkwwkww.', '.wwwkkwww.', '.wwwwwwww.', '.wwwwwwww.'],
};
const _iconCache = {};
function iconURL(spec) {
  const key = Array.isArray(spec) ? spec[0] : spec, ov = Array.isArray(spec) ? spec[1] : null;
  const ck = key + (ov ? JSON.stringify(ov) : '');
  if (_iconCache[ck]) return _iconCache[ck];
  const pal = Object.assign({}, ICON_PAL, ov || {}), rows = ICONS[key] || [];
  const c = document.createElement('canvas'); c.width = 10; c.height = 10;
  const g = c.getContext('2d');
  rows.forEach((r, y) => [...r].slice(0, 10).forEach((ch, x) => { if (pal[ch]) { g.fillStyle = pal[ch]; g.fillRect(x, y, 1, 1); } }));
  return (_iconCache[ck] = c.toDataURL());
}
