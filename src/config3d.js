'use strict';
/* ============================================================
   СТРИГАЛЬ 3D — баланс, прогрессия и иконки.
   Всё, что хочется подкрутить (цены, интервалы, размеры), — здесь.
   ============================================================ */

const CFG = {
  START_SHEEP: 5,      // сколько овец у вас в начале
  PEN_START: 10,       // сколько овец вмещает загон в начале (дальше — ECON.UPG.pen)
  CELL_HP: 4,          // «прочность» шерсти: больше = дольше стрижка
  JITTER: 0.2,         // разброс времени отрастания шерсти (±20%)
};
// Покупка овец: ECON.sheepPrice(купленных) = ceil(60 · 1,25^n). Наградные овцы счётчик не двигают.
// Особые овцы больше нет: только обычная и золотая (золотая — временное состояние отрастания, не порода).
const SHEEP_KINDS = { normal: { n: 'Обычная', m: 1, coat: '#fff1e8' } };

// Инструменты. w, h — полуразмеры области стрижки в метрах (ширина, высота), s — скорость
// Размер зоны стрижки зависит и от инструмента, и от прокачки (TASK-026): w, h — полуразмеры (м) инструмента при нулевой
// «Ширине захвата»; «Ширина захвата» умножает зону по ECON.upg.width.value. Скорость s откалибрована ботом tools/shear-calib.js
// под ECON.upg.tool.value (48/28/22/17/6/4 с на овцу); cost здесь справочный — цены берутся из ECON.
const TOOLS = [
  { n: 'Ножницы',            w: 0.08, h: 0.08, s: 1.2 },
  { n: 'Нож цирюльника',     w: 0.10, h: 0.06, s: 2.4,  cost: 80 },
  { n: 'Бритвенный станок',  w: 0.12, h: 0.07, s: 3.9,  cost: 350 },
  { n: 'Электромашинка',     w: 0.16, h: 0.09, s: 6.5, cost: 2500 },
  { n: 'Проф. оборудование', w: 0.21, h: 0.12, s: 26, cost: 20000 },
  { n: 'Ионный триммер',     w: 0.27, h: 0.16, s: 55, cost: 250000 },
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

const cm = m => Math.round(m * 200);    // полуразмер (м) -> поперечник (см)
const E = ECON;                          // цены и эффекты лежат в src/econ3d.js (единый источник чисел)
TOOLS.forEach((t, i) => { if (i) t.cost = E.UPG.tool.cost[i - 1]; });
const RHYTHM_WIN = [1.5, 1.9, 2.3, 2.75];   // сколько секунд можно отдыхать, не теряя серию
const rus = n => String(n).replace('.', ',');
const kg = e => E.fmtMass(e * 1000);       // килограммы -> строка «20 кг», «2 т»
// Вещи для персонажа (гардероб в сарае): по 3 вещи в каждой ячейке, надевается одна на ячейку; покупаются во вкладке «Одежда» магазина.
// buff: price — цена шерсти (монеты), cap — вместимость мешка, move — скорость ходьбы, speed — скорость стрижки, combo — пауза серии, gold — шанс золотой овцы (доли).
const WEAR_SLOTS = [
  { id: 'hat',    n: 'ГОЛОВА',    icon: 'w_hat' },
  { id: 'coat',   n: 'ОДЕЖДА',    icon: 'w_coat' },
  { id: 'boots',  n: 'ОБУВЬ',     icon: 'w_boots' },
  { id: 'gloves', n: 'ПЕРЧАТКИ',  icon: 'w_gloves' },
  { id: 'charm',  n: 'ТАЛИСМАН',  icon: 'w_charm' },
];
const WEAR = [
  { id: 'hat1',    slot: 'hat',    n: 'Соломенная шляпа',   cost: E.WEAR_COST.hat[0],    buff: { price: 0.03 },             d: 'Монет за шерсть +3%' },
  { id: 'hat2',    slot: 'hat',    n: 'Кепка стригаля',     cost: E.WEAR_COST.hat[1],    buff: { price: 0.05 },             d: 'Монет за шерсть +5%' },
  { id: 'hat3',    slot: 'hat',    n: 'Праздничный цилиндр', cost: E.WEAR_COST.hat[2],   buff: { price: 0.08 },             d: 'Монет за шерсть +8%' },
  { id: 'coat1',   slot: 'coat',   n: 'Рабочий жилет',      cost: E.WEAR_COST.coat[0],   buff: { cap: 0.05 },               d: 'Мешок +5%' },
  { id: 'coat2',   slot: 'coat',   n: 'Куртка с карманами', cost: E.WEAR_COST.coat[1],   buff: { cap: 0.10 },               d: 'Мешок +10%' },
  { id: 'coat3',   slot: 'coat',   n: 'Плащ-сумка',         cost: E.WEAR_COST.coat[2],   buff: { cap: 0.15 },               d: 'Мешок +15%' },
  { id: 'boots1',  slot: 'boots',  n: 'Резиновые сапоги',   cost: E.WEAR_COST.boots[0],  buff: { move: 0.04 },              d: 'Ходьба и бег +4%' },
  { id: 'boots2',  slot: 'boots',  n: 'Кожаные ботинки',    cost: E.WEAR_COST.boots[1],  buff: { move: 0.08 },              d: 'Ходьба и бег +8%' },
  { id: 'boots3',  slot: 'boots',  n: 'Скороходы',          cost: E.WEAR_COST.boots[2],  buff: { move: 0.12 },              d: 'Ходьба и бег +12%' },
  { id: 'gloves1', slot: 'gloves', n: 'Тёплые варежки',     cost: E.WEAR_COST.gloves[0], buff: { speed: 0.03 },             d: 'Скорость стрижки +3%' },
  { id: 'gloves2', slot: 'gloves', n: 'Кожаные перчатки',   cost: E.WEAR_COST.gloves[1], buff: { speed: 0.06 },             d: 'Скорость стрижки +6%' },
  { id: 'gloves3', slot: 'gloves', n: 'Перчатки мастера',   cost: E.WEAR_COST.gloves[2], buff: { speed: 0.09 },             d: 'Скорость стрижки +9%' },
  { id: 'charm1',  slot: 'charm',  n: 'Овечий колокольчик', cost: E.WEAR_COST.charm[0],  buff: { combo: 0.06 },             d: 'Пауза серии +6%' },
  { id: 'charm2',  slot: 'charm',  n: 'Счастливая подкова', cost: E.WEAR_COST.charm[1],  buff: { combo: 0.12 },             d: 'Пауза серии +12%' },
  { id: 'charm3',  slot: 'charm',  n: 'Золотое руно',       cost: E.WEAR_COST.charm[2],  buff: { combo: 0.18, gold: 0.003 }, d: 'Пауза серии +18%, шанс золотой овцы +0,3%' },
];
const WEAR_MAP = Object.fromEntries(WEAR.map(w => [w.id, w]));
// Достижения. Условия проверяются в game3d.js (ACH_TESTS) по id; счётчики событий лежат в S.stat.
const ACHIEVEMENTS = [
  { id: 'first',    name: 'Первая стрижка',   desc: 'Остричь первую овцу',                        icon: 'tool0' },
  { id: 'delivery', name: 'Первая поставка',  desc: 'Сдать первую партию шерсти на АК45',         icon: 'coin' },
  { id: 'golden',   name: 'Золотое руно',      desc: 'Остричь золотую овцу',                       icon: ['sheep', { w: '#ffec27', d: '#ffa300' }] },
  { id: 'clean',    name: 'Чистюля',           desc: '5 чистых стрижек подряд, без пропусков',    icon: 'sharp' },
  { id: 'rhythm',   name: 'В ритме',           desc: 'Разогнать серию стрижки до ×2',              icon: 'rhythm' },
  { id: 'friend',   name: 'Лучший друг',       desc: 'Погладить пса 25 раз',                       icon: 'dog' },
  { id: 'fashion',  name: 'Модник',            desc: 'Надеть вещи во всех пяти ячейках',           icon: 'w_hat' },
  { id: 'hundred',  name: 'Сотня',             desc: 'Остричь 100 овец',                           icon: 'sheep' },
  { id: 'million',  name: 'Миллионер',         desc: 'Накопить 1 000 000 монет разом',             icon: 'coin' },
  { id: 'autofarm', name: 'Автоферма',         desc: 'Запустить АВТОФЕРМУ',                        icon: 'auto' },
  { id: 'plan',     name: 'План выполнен',     desc: 'Сдать 100 000 тонн шерсти',                  icon: 'stall' },
  { id: 'ending_positive', ending: 'positive', name: 'Достаточно',               desc: 'Закрыть ошибочный заказ',            icon: 'mail' },
  { id: 'ending_neutral',  ending: 'neutral',  name: 'Рабочий день окончен',     desc: 'Получить вознаграждение и уехать',   icon: 'coin' },
  { id: 'ending_negative', ending: 'negative', name: 'В этот раз точно последний', desc: 'Согласиться на ещё один цикл',    icon: 'sheep' },
  { id: 'ending_stay',     ending: 'stay',     name: 'Я дома',                   desc: 'Отключить участок и остаться',       icon: 'dog' },
  { id: 'ending_secret',   ending: 'secret',   name: 'Оно того стоило',          desc: 'Найти оригинал заявки и сшить носки', icon: 'w_boots' },
];
const needDog = () => (lvl('dog') < 1 ? 'Сначала купите щенка' : null);

// ---------- панели ----------
// Единый магазин улучшений (внутри сарая) с вкладками. Прилавок «МАГАЗИН», загон, столы и будка — входы в него на нужной вкладке.
const SHOP_TABS = [
  { id: 'tools', n: 'ИНСТРУМЕНТЫ',   items: ['tool'] },
  { id: 'cut',   n: 'СТРИЖКА',       items: ['width', 'blades', 'rhythm'] },
  { id: 'wool',  n: 'ШЕРСТЬ',        items: ['weight', 'price'] },
  { id: 'char',  n: 'ПЕРСОНАЖ',      items: ['bag', 'transport', 'leash', 'jump'] },
  { id: 'sheep', n: 'ОВЦЫ',          items: ['pasture', 'pen'], sheepCard: true },
  { id: 'equip', n: 'ОБОРУДОВАНИЕ',  items: ['tables', 'tableModel', 'conveyor'] },
  { id: 'pet',   n: 'ПИТОМЕЦ',       items: ['dog', 'dogTrain', 'sniff', 'treats'] },
  { id: 'auto',  n: 'АВТОМАТИЗАЦИЯ', items: ['helpers', 'logistics', 'auto'] },
  { id: 'wear',  n: 'ОДЕЖДА',        items: [], wear: true },
];
const SHOP_ENTRY = { bench: 'tools', pen: 'sheep', tables: 'equip', kennel: 'pet' };   // объект фермы -> вкладка единого магазина
const PANELS = {
  shop:    { title: 'МАГАЗИН УЛУЧШЕНИЙ', sub: 'Сарай: всё для фермы в одном месте', icon: 'tool0', items: [] },
  kennel:  { title: 'БУДКА',        sub: 'Питомец',                      icon: 'dog',      items: [] },
  inv:     { title: 'ИНВЕНТАРЬ',     sub: 'Внешний вид, инструменты, вещи', icon: 'bag',     items: [] },
  wear:    { title: 'ГАРДЕРОБ',     sub: 'Вещи с небольшими бафами',     icon: 'w_coat',   items: [] },
  ach:     { title: 'ДОСТИЖЕНИЯ',   sub: 'Стенд сарая',                  icon: 'w_charm',  items: [] },
};

// ---------- улучшения ----------
// Цена и эффект берутся из ECON.UPG (src/econ3d.js). icon(l) -> ключ иконки или [ключ, {палитра}]; l — текущий уровень.
// req() — механическое требование (письма покупки НЕ блокируют); lock-текст показывается на кнопке.
const U_ = id => E.UPG[id];
const mk = (id, name, icon, now, next, extra) => Object.assign({ id, name, icon, max: E.maxLevel(id), cost: l => E.costOf(id, l), now, next }, extra || {});
const ITEMS = [
  mk('tool', 'Инструмент', l => 'tool' + Math.min(l + 1, 5),
    l => `${TOOLS[l].n}: захват ${cm(TOOLS[l].w)}×${cm(TOOLS[l].h)} см, скорость ${String(TOOLS[l].s).replace('.', ',')}`,
    l => `${TOOLS[l + 1].n}: захват ${cm(TOOLS[l + 1].w)}×${cm(TOOLS[l + 1].h)} см, скорость ${String(TOOLS[l + 1].s).replace('.', ',')}`,
    { info: 'Новый инструмент срезает шерсть быстрее и шире. Ножницы остаются в инвентаре: их можно взять в руки в любой момент.' }),
  mk('width', 'Ширина захвата', 'wide', l => `Зона стрижки ×${rus(E.valueOf('width', l))}`, l => `Зона стрижки ×${rus(E.valueOf('width', l + 1))}`),
  mk('blades', 'Острые лезвия', 'sharp', l => `Скорость стрижки ×${rus(E.valueOf('blades', l))}`, l => `Скорость стрижки ×${rus(E.valueOf('blades', l + 1))}`),
  mk('rhythm', 'Ритм', 'rhythm', l => `Серия до ×${rus(E.valueOf('rhythm', l))}, пауза до ${rus(RHYTHM_WIN[l])} с`, l => `Серия до ×${rus(E.valueOf('rhythm', l + 1))}, пауза до ${rus(RHYTHM_WIN[l + 1])} с`,
    { info: 'Стригите, не отрываясь от овцы: чем дольше без остановки, тем больше монет за каждую следующую шерстинку (цифра «×» в центре экрана). Остановка дольше паузы сбрасывает серию. Серия увеличивает только монеты, не вес.' }),
  mk('weight', 'Вес шерсти', ['sheep', { w: '#c2c3c7' }], l => `Обычная овца даёт ${kg(E.valueOf('weight', l))} шерсти`, l => `${kg(E.valueOf('weight', l))} → ${kg(E.valueOf('weight', l + 1))} с обычной овцы (золотая в 10 раз больше)`,
    { info: 'Вес засчитывается в производственный план АК45 (100 000 т). На деньги он не влияет: за деньги отвечает «Цена шерсти». Новый уровень требует, чтобы на склад уже было принято определённое количество шерсти.',
      req: () => { const l = lvl('weight'); if (l >= E.maxLevel('weight')) return null; return E.weightGateOk(l + 1, S.delivered || 0) ? null : `ЕЩЁ ${E.fmtMass(Math.max(0, E.UPG.weight.gate[l + 1] * 1e6 - (S.delivered || 0)))} НА АК45`; } }),
  mk('price', 'Цена шерсти', 'coin', l => `${E.valueOf('price', l)} монет с обычной овцы (без бонусов)`, l => `${E.valueOf('price', l)} → ${E.valueOf('price', l + 1)} монет с обычной овцы`,
    { info: 'Сколько монет принимающий склад платит за овцу. Золотая стоит в 10 раз дороже. Работает на каждую следующую сдачу, ранее принятое не пересчитывается.',
      req: () => null }),
  mk('bag', 'Мешок', 'str', l => `Мешок на ${E.valueOf('bag', l)} ед. (≈ ${rus((E.valueOf('bag', l) / 36).toFixed(1))} овцы)`, l => `Мешок на ${E.valueOf('bag', l + 1)} ед. (+${E.valueOf('bag', l + 1) - E.valueOf('bag', l)})`,
    { info: 'Мешок вмещает условные единицы объёма: одна овца — 36 ед. Вес улучшать не нужно, мешок от этого не мельчает.' }),
  mk('transport', 'Транспорт', 'cart', l => `Ходьба и бег ×${rus(E.valueOf('transport', l))}`, l => `Ходьба и бег ×${rus(E.valueOf('transport', l + 1))}`),
  mk('leash', 'Поводок', 'herd', l => `Овец за раз: ${E.valueOf('leash', l)}`, l => `Овец за раз: ${E.valueOf('leash', l + 1)}`),
  mk('jump', 'Прыжок', 'jump', l => l ? `Пробел: прыжок на ${rus(E.valueOf('jump', l))} м` : 'Прыгать пока не умеете', l => `Пробел: прыжок на ${rus(E.valueOf('jump', l + 1))} м` + (l ? '' : ', можно запрыгнуть на стол')),
  mk('pasture', 'Пастбище', 'pasture', l => `Шерсть отрастает за ${rus(E.valueOf('pasture', l))} с`, l => `Шерсть отрастает за ${rus(E.valueOf('pasture', l + 1))} с`),
  mk('pen', 'Расширение загона', 'pen', l => `Загон вмещает ${E.valueOf('pen', l)} овец`, l => `Загон вмещает ${E.valueOf('pen', l + 1)} овец`,
    { info: 'Загон побольше: в нём помещается больше овец, и он заметно разрастается. Сами овцы покупаются в этом же окне, во вкладке «Овцы».' }),
  mk('tables', 'Станции стрижки', 'stations', l => `Столов: ${E.valueOf('tables', l)}`, l => `Столов: ${E.valueOf('tables', l + 1)}`),
  mk('tableModel', 'Модель стола', 'tabletier', l => `${TABLES[l].n}. ${TABLES[l].d}`, l => `${TABLES[l + 1].n}. ${TABLES[l + 1].d}`),
  mk('conveyor', 'Конвейер', 'conv', l => `${CONV[l].n}${CONV[l].int ? ': подача каждые ' + CONV[l].int + ' с' : ''}. ${CONV[l].d}`, l => `${CONV[l + 1].n}: подача каждые ${CONV[l + 1].int} с. ${CONV[l + 1].d}`,
    { req: () => (E.valueOf('tables', lvl('tables')) < 2 ? 'НУЖНО ХОТЯ БЫ 2 СТОЛА' : null) }),
  mk('dog', 'Щенок', 'dog', () => 'Будка пока пуста', () => 'Пёс ходит за вами. Гладьте его [F]: он принесёт удачу'),
  mk('dogTrain', 'Пастушья выучка', 'shepherd', l => l ? `Пёс гонит овцу на стол каждые ${E.valueOf('dogTrain', l)} с` : 'Не обучен', l => `Пёс гонит овцу на стол каждые ${E.valueOf('dogTrain', l + 1)} с`, { req: needDog }),
  mk('sniff', 'Нюх на золото', 'nose', l => `Шанс золотой овцы +${rus(E.valueOf('sniff', l) * 100)} п.п.`, l => `Шанс золотой овцы +${rus(E.valueOf('sniff', l + 1) * 100)} п.п.`,
    { req: needDog, info: 'Золотые овцы начинают появляться, когда куплена бритва (инструмент 2). Нюх можно купить заранее.' }),
  mk('treats', 'Лакомства', 'treats', l => `Пока пёс счастлив: монет +${Math.round(E.valueOf('treats', l) * 100)}%`, l => `Пока пёс счастлив: монет +${Math.round(E.valueOf('treats', l + 1) * 100)}%, шкала падает на ${25 * (l + 1)}% медленнее`,
    { req: needDog, info: 'Пока шкала «ПЁС» вверху не пуста, монет за шерсть больше, а лакомства добавляют к надбавке и замедляют падение шкалы.' }),
  mk('helpers', 'Подмастерья', 'helper', l => `Подмастерьев: ${l}`, l => `Подмастерьев: ${l + 1}`,
    { info: 'Подмастерье стрижёт овец на столах сам: его скорость растёт вместе с инструментом, «Лезвиями» и «Шириной» (половина вашего бонуса). Серия и бонус за чистую стрижку у него не работают. Их число не больше, чем столов плюс один.',
      req: () => (lvl('tool') < 2 ? 'СНАЧАЛА БРИТВЕННЫЙ СТАНОК' : (lvl('helpers') + 1 > E.valueOf('tables', lvl('tables')) + 1 ? 'НУЖЕН ЕЩЁ ОДИН СТОЛ' : null)) }),
  mk('logistics', 'Доставка', 'seller', l => ['Нет', 'Грузчик сам сдаёт склад помощников каждые 4 с', 'Грузчик + курьер забирает мешок каждые 6 с'][l], l => ['Грузчик сам сдаёт склад помощников каждые 4 с', 'Курьер забирает ваш мешок каждые 6 с'][l],
    { req: () => (lvl('helpers') < 1 ? 'СНАЧАЛА ПОДМАСТЕРЬЕ' : null) }),
  mk('auto', 'АВТОФЕРМА', 'auto', l => l ? 'ЗАПУЩЕНА: подмастерья и конвейер вдвое быстрее, монет +25%' : 'Не запущена', () => 'Подмастерья стригут вдвое быстрее, конвейер подаёт овец вдвое чаще, монет за шерсть +25%',
    { req: () => (lvl('helpers') < 5 || lvl('conveyor') < 4 || lvl('logistics') < 2) ? 'НУЖНЫ: 5 ПОДМАСТЕРЬЕВ, КОНВЕЙЕР 4, ДОСТАВКА 2' : null }),
];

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
