'use strict';
/* ============================================================
   СТРИГАЛЬ 3D — вид от первого лица, пиксельный стиль
   v3: единый магазин улучшений в сарае, приёмка АК45 (план 100 000 т), закрытая дверь №7 и финальная комната.
   ============================================================ */
const $ = id => document.getElementById(id);
const VW = 960, VH = 540;          // размер игрового окна (раскладка интерфейса)
const GFX = { high: { w: 960, h: 540, shadow: 3072 }, mid: { w: 640, h: 360, shadow: 2048 }, low: { w: 480, h: 270, shadow: 0 } };   // качество графики: разрешение рендера и тени
let RW = VW, RH = VH;
const C = {
  night: '#1d2b53', plum: '#7e2553', green: '#008751', brown: '#ab5236', dgrey: '#5f574f',
  lgrey: '#c2c3c7', white: '#fff1e8', red: '#ff004d', brick: '#a8483a', orange: '#ffa300', yellow: '#ffec27',
  lime: '#00e436', blue: '#29adff', lav: '#83769c', pink: '#ff77a8', peach: '#ffccaa',
  grass2: '#12a156', grass3: '#0b7a41', wood: '#8a4326', woodL: '#c97a4a', hay: '#c9a04a', hay2: '#a8832f', dirt: '#d9b77e',
  skin: '#ff9fc0', cyan: '#7df9ff',
};
const FONT = '8px "Press Start 2P", "Courier New", monospace';
const TABLE_TOP = 0.8;            // высота поворотного стола
const WOOL_TOTAL = 36;            // шерсти с одной овцы
const GRAV = 18;

// ---------- three: рендерер, сцена, камера ----------
const cv = $('c');
const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(1); renderer.setSize(RW, RH, false);
// потеря контекста WebGL (сброс драйвера, нехватка видеопамяти): даём three.js восстановиться сам, прогресс сохраняем
cv.addEventListener('webglcontextlost', e => { e.preventDefault(); try { save(); toast('ГРАФИКА ПРИОСТАНОВЛЕНА, ПРОГРЕСС СОХРАНЁН. ЖДИТЕ ВОССТАНОВЛЕНИЯ'); } catch (er) {} });
cv.addEventListener('webglcontextrestored', () => { try { toast('ГРАФИКА ВОССТАНОВЛЕНА'); } catch (er) {} });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;      // мягкие тени (cozy low poly)
const scene = new THREE.Scene();
const SKY = 0xd4efff;                                    // цвет горизонта и тумана
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(SKY, 42, 100);
const camera = new THREE.PerspectiveCamera(72, RW / RH, 0.05, 140);
camera.rotation.order = 'YXZ';
scene.add(camera);
const hemi = new THREE.HemisphereLight(0xfff3dc, 0x9bbf86, 0.78); scene.add(hemi);          // тёплое небо, зелёный отсвет земли
const sun = new THREE.DirectionalLight(0xffe8b8, 0.62); sun.position.set(-26, 38, 20); sun.target.position.set(8, 0, -6);
sun.castShadow = true; sun.shadow.mapSize.set(3072, 3072); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03; sun.shadow.radius = 2.5;
Object.assign(sun.shadow.camera, { left: -48, right: 48, top: 42, bottom: -42, near: 5, far: 120 }); sun.shadow.camera.updateProjectionMatrix();
scene.add(sun); scene.add(sun.target);
// небо: градиентный купол, следует за камерой; ступени цвета как в 32-битных играх
const skyDome = (() => {
  const c = document.createElement('canvas'); c.width = 2; c.height = 64; const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 64);
  [[0, '#4f9bff'], [0.3, '#7fc4ff'], [0.46, '#b9e3ff'], [0.5, '#d4efff'], [0.56, '#fff0d6'], [1, '#fff0d6']].forEach(([p, col]) => gr.addColorStop(p, col));
  g.fillStyle = gr; g.fillRect(0, 0, 2, 64);
  const tex = new THREE.CanvasTexture(c); tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter;
  const m = new THREE.Mesh(new THREE.SphereGeometry(112, 32, 20), new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, depthWrite: false }));
  m.renderOrder = -10; scene.add(m); return m;
})();

// качество графики: high / mid / low (меню паузы); адрес с ?q=low включает низкое (для тестов и слабых компьютеров)
function setGfx(q) {
  const g = GFX[q] || GFX.high; RW = g.w; RH = g.h; renderer.setSize(RW, RH, false);
  renderer.shadowMap.enabled = g.shadow > 0; sun.castShadow = g.shadow > 0;
  if (g.shadow > 0 && sun.shadow.mapSize.x !== g.shadow) { sun.shadow.mapSize.set(g.shadow, g.shadow); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
  scene.traverse(o => { if (o.material) o.material.needsUpdate = true; });
  POST.resize(RW, RH); POST.setQuality(q);
}
// ---------- сохранение ----------
const SAVE_KEY = 'strigal_3d_v3_run';          // активное прохождение v3 (старые ключи не трогаем)
const BAK_KEY = SAVE_KEY + '.bak';             // резервная копия: предыдущее сохранение не чаще раза в минуту (на случай порчи основного)
const META_KEY = 'strigal_3d_v3_meta';        // метаданные: концовки, настройки (переживают завершение прохождения)
const OLD_KEY = 'strigal8bit.v1';             // сохранение версий 1–2.5: только читаем, чтобы показать пояснение
const S = { stat: {}, gfx: 'high', style: 'blocks', equip: null, ach: {}, vol: null, sens: 1, musicOff: false, tutorial: null, hero: null, dogName: null, paid: 0, coins: 0, bag: ECON.emptyBatch(), hst: ECON.emptyBatch(), delivered: 0, sheared: 0, levels: {}, happy: 0, flags: {}, muted: false, letters: [], readL: {}, owned: null, bought: 0, q: null, schemaVersion: 3, rev: 2, phase: 'farming', ending: null };
// Ревизия формата внутри schemaVersion 3. Сохранение без поля rev — ревизия 1.
// Миграции идут строго по порядку rev → rev+1 и не удаляются никогда: иначе сохранения этой ревизии не загрузятся.
const SAVE_REV = 2;
const MIGRATIONS = {
  1: s => {   // 1 → 2: одежда с бафами убрана, «Прыжок» есть со старта, «Нюх на золото» урезан до 3 уровней — потраченное возвращаем монетами
    s.coins = s.coins || 0;
    if (s.wearOwned) { const W = { hat: [400, 6000, 80000], coat: [600, 8000, 100000], boots: [800, 12000, 140000], gloves: [1200, 18000, 180000], charm: [1600, 24000, 220000] };
      for (const id in s.wearOwned) { const m = /^([a-z]+)([1-3])$/.exec(id); if (s.wearOwned[id] && m && W[m[1]]) s.coins += W[m[1]][m[2] - 1]; }
      delete s.wearOwned; delete s.wear; if (s.ach) delete s.ach.fashion; }
    if (s.levels && s.levels.jump) { s.coins += [180, 3000, 48000].slice(0, s.levels.jump).reduce((a, b) => a + b, 0); delete s.levels.jump; }
    if (s.levels && s.levels.sniff > 3) { s.coins += [8945, 19679].slice(0, s.levels.sniff - 3).reduce((a, b) => a + b, 0); s.levels.sniff = 3; }
  },
};
// сохранение из более новой версии игры: не загружаем и не затираем
const saveTooNew = j => !!j && typeof j === 'object' && (j.schemaVersion > 3 || (j.schemaVersion === 3 && (j.rev | 0) > SAVE_REV));
function newerSave() { try { return saveTooNew(JSON.parse(localStorage.getItem(SAVE_KEY))); } catch (e) { return false; } }
// читаем основное сохранение, при порче или отсутствии пригодного — резервное; null, если нет ни того ни другого.
// Основное сохранение новее игры — null (резервное старое не подставляем: следующая запись затёрла бы новое).
function readSave() {
  for (const k of [SAVE_KEY, BAK_KEY]) {
    try { const j = JSON.parse(localStorage.getItem(k)); if (saveTooNew(j)) return null; if (j && typeof j === 'object' && j.schemaVersion === 3) return j; } catch (e) {}
  }
  return null;
}
function load() {
  let rev = SAVE_REV;
  try { const j = readSave(); if (j) { Object.assign(S, j); rev = Math.max(1, j.rev | 0); } } catch (e) {}
  for (let v = rev; v < SAVE_REV; v++) MIGRATIONS[v](S);
  S.rev = SAVE_REV;
  // ниже — проверка и значения по умолчанию (не миграции): безопасно для любой ревизии
  if (!S.readL) S.readL = {}; if (!S.bought) S.bought = 0;
  if (!S.levels || typeof S.levels !== 'object') S.levels = {};
  if (!(S.coins >= 0)) S.coins = 0;
  if (!Array.isArray(S.letters)) S.letters = [];
  S.bag = Object.assign(ECON.emptyBatch(), S.bag || {}); S.hst = Object.assign(ECON.emptyBatch(), S.hst || {}); S.delivered = S.delivered || 0;
  const hadQ = !!S.q;
  S.q = Object.assign({ active: {}, done: {}, offered: {}, seen: {}, cd: {}, season: 0, inbox: [], last: {}, tier: {}, since: 1e9 }, S.q || {});
  if (!S.q.last) S.q.last = {}; if (!S.q.tier) S.q.tier = {};
  if (!S.flags) S.flags = {};
  if (!S.tut) S.tut = {};
  for (const id in S.q.active) { const a = S.q.active[id]; if (!a.tm && QMAP[id]) a.tm = timeFor(QMAP[id]); }
  if (S.owned == null) S.owned = CFG.START_SHEEP;
}
let inited = false;   // мир создан и S загружен: до выбора в меню сохранять нельзя, иначе пустой S затрёт сохранение
let lastBak = -1e9, saveFailT = -1e9;
function save(flash) {
  if (!inited) return;
  try {
    const prev = localStorage.getItem(SAVE_KEY);
    if (prev && performance.now() - lastBak > 60000) { localStorage.setItem(BAK_KEY, prev); lastBak = performance.now(); }
    snapFlock(); localStorage.setItem(SAVE_KEY, JSON.stringify(S)); lastSave = performance.now();
    if (flash === true) { const m = document.getElementById('savemark'); if (m) { m.classList.add('on'); clearTimeout(save._t); save._t = setTimeout(() => m.classList.remove('on'), 1300); } }
  } catch (e) {
    if (performance.now() - saveFailT > 30000) { saveFailT = performance.now(); toast('НЕ УДАЛОСЬ СОХРАНИТЬ: ПАМЯТЬ БРАУЗЕРА ЗАПОЛНЕНА ИЛИ ЗАПРЕЩЕНА'); }
  }
}
// Состояние каждой овцы (тип шерсти, отрастание) и овец на столах (прогресс стрижки) — в сохранение.
// Овцы на поводке и в пути при загрузке оказываются в загоне с тем же состоянием шерсти.
function snapFlock() {
  if (!sheep.length) return;
  S.flock = sheep.map(sh => ({ g: sh.golden ? 1 : 0, r: sh.ready ? 1 : 0, t: Math.max(0, Math.round((sh.regrow || 0) * 10) / 10), st: sh.state === 'station' && sh.st && sh.st.vox ? sh.st.i : -1 }));
  S.tableVox = stations.filter(st => st.vox && st.sheep).map(st => {
    const v = st.vox; let hp = '';
    for (let i = 0; i < v.N; i++) hp += v.hp[i] <= 0 ? (v.by[i] === 2 ? 'h' : 'm') : String.fromCharCode(48 + Math.min(40, Math.round(v.hp[i] / v.hp0 * 40)));
    return { i: st.i, g: v.golden ? 1 : 0, n: v.N, hp, manual: v.manual, rot: Math.round(v.g.rotation.y * 1000) / 1000 };
  });
}
function restoreFlock() {
  const F = Array.isArray(S.flock) ? S.flock : [], T = Array.isArray(S.tableVox) ? S.tableVox : [];
  sheep.forEach((sh, k) => { const f = F[k]; if (!f) return; sh.golden = !!f.g && !!f.r; sh.ready = !!f.r; sh.regrow = sh.ready ? 0 : Math.max(0.5, +f.t || 0); applyLook(sh); });
  for (const t of T) {
    const st = stations[t.i]; if (!st || t.i >= ST.stations || st.sheep) continue;
    const k = F.findIndex((f, j) => f && f.st === t.i && sheep[j] && sheep[j].state === 'pen'); const sh = k >= 0 ? sheep[k] : null; if (!sh) continue;
    const v = makeVoxSheep(!!t.g, sh.kind); if (v.N !== t.n || typeof t.hp !== 'string' || t.hp.length !== v.N) continue;
    v.alive = 0;
    for (let i = 0; i < v.N; i++) { const c = t.hp[i]; if (c === 'm' || c === 'h') { v.hp[i] = 0; v.by[i] = c === 'm' ? 1 : 2; } else { v.hp[i] = Math.max(0.0001, (c.charCodeAt(0) - 48) / 40 * v.hp0); v.alive++; } setCube(v, i); }
    v.manual = t.manual | 0; v.g.rotation.y = +t.rot || 0; v.g.position.set(st.x, TABLE_TOP, st.z);
    sh.golden = !!t.g; sh.ready = true; sh.state = 'station'; sh.st = st; sh.tab = st; sh.mesh.visible = false; st.sheep = sh; st.vox = v; scene.add(v.g);
  }
}
// краткая сводка сохранения для меню (без побочных эффектов); null, если сохранения нет или оно повреждено
function peekSave() {
  try { const j = readSave(); return j && j.phase !== 'ended' && (j.sheared > 0 || j.coins > 0 || Object.keys(j.levels || {}).length) ? j : null; } catch (e) { return null; }
}
// старое сохранение (v1–2.5) не конвертируется: экономика другая. Оно остаётся нетронутым в своём ключе.
function hasOldSave() { try { const j = JSON.parse(localStorage.getItem(OLD_KEY)); return !!(j && (j.sheared > 0 || j.coins > 0)); } catch (e) { return false; } }
// мета: концовки (галерея) и общие настройки
const META = { endings: {}, ui: 1 };
function loadMeta() { try { const j = JSON.parse(localStorage.getItem(META_KEY)); if (j && typeof j === 'object') Object.assign(META, j); } catch (e) {} if (!META.endings) META.endings = {}; }
function saveMeta() { try { localStorage.setItem(META_KEY, JSON.stringify(META)); } catch (e) {} }
// Размер интерфейса — общая настройка для всех забегов (хранится в META, как и графика); 100% = исходный мелкий интерфейс
const UI_SIZES = [1, 1.25, 1.5, 2];
const uiSize = () => UI_SIZES.includes(META.ui) ? META.ui : 1;
// визуальный пресет (пост-обработка, src/post3d.js) — общая настройка, как размер интерфейса; ?look=classic|meadow|golden|story|crisp
POST.init(renderer, scene, camera, { sun, hemi, sky: skyDome });
let uiZ = 1;   // действующий масштаб интерфейса: выбранный в паузе, но не больше, чем позволяет размер сцены (см. fit)
function applyUI() { fit(); }
loadMeta();
REMOTE.start(() => !inited);   // свежие числа экономики из Supabase: применяются, только пока игрок в меню (src/remote3d.js)
POST.set(new URLSearchParams(location.search).get('look') || META.look || 'meadow');
const lvl = id => S.levels[id] || 0;
// золото открыто, когда пришло письмо «Золотая овца» (с бритвенного станка); до этого шанс 0
const goldOpen = () => Array.isArray(S.letters) && S.letters.includes('gold');
// персонаж и подстановки в тексты: {имя}, {муж|жен}
const heroName = () => (S.hero && S.hero.name) || 'Стригаль';
const isFemale = () => !!(S.hero && S.hero.gender === 'f');
const tx = str => String(str).replace(/\{имя\}/g, heroName()).replace(/\{([^{}|]+)\|([^{}|]+)\}/g, (m, a, b) => isFemale() ? b : a);
const dogName = () => S.dogName || 'Пёс';
// v3: письма не блокируют покупки; у улучшений только механические требования (req)
const itemLock = it => it.req ? it.req() : null;

// ---------- статистика ----------
let ST = {};
function calcStats() {
  const t = TOOLS[eqTool()], tab = TABLES[lvl('tableModel')];
  const dog = lvl('dog') > 0, auto = lvl('auto') > 0;
  const happyBonus = dog && S.happy > 0 ? E.valueOf('treats', lvl('treats')) : 0;
  const wMul = E.valueOf('width', lvl('width')), bMul = E.valueOf('blades', lvl('blades'));
  const w = t.w * wMul;
  ST = {
    w, h: t.h, rx: w + 0.03, ry: t.h + 0.03,                       // область стрижки (полуразмеры, м)
    speed: t.s * bMul * tab.speed * devMul('shear'),
    move: 4.2 * E.valueOf('transport', lvl('transport')) * devMul('move'),
    cap: E.valueOf('bag', lvl('bag')),   // вместимость мешка, ед. объёма
    jump: JUMP_H,
    comboMax: E.valueOf('rhythm', lvl('rhythm')),
    comboWin: RHYTHM_WIN[lvl('rhythm')],
    leash: E.valueOf('leash', lvl('leash')),
    stations: E.valueOf('tables', lvl('tables')),
    tier: lvl('tableModel'), tabRot: tab.rot, finishThr: tab.thr,
    priceLevel: lvl('price'), dogMul: 1 + happyBonus, autoMul: auto ? 1.25 : 1,
    regrow: E.valueOf('pasture', lvl('pasture')),
    penCap: E.valueOf('pen', lvl('pen')),
    golden: E.goldChance(goldOpen(), lvl('sniff')),       // итоговый шанс 2–5% после письма «Золотая овца»
    helpers: E.valueOf('helpers', lvl('helpers')),
    // подмастерье: ед. объёма/с (36 ед. = овца) → клеток/с в зависимости от размера сетки овцы; задаёт инструмент и половина бонусов стрижки
    helperUnits: E.helperRate(lvl('tool'), bMul, wMul, auto) * devMul('shear'),
    conv: lvl('conveyor'), convInt: E.valueOf('conveyor', lvl('conveyor')) * (auto ? 0.5 : 1),
    dogInt: E.valueOf('dogTrain', lvl('dogTrain')),
    logi: lvl('logistics'),
    dog, auto,
  };
}

// ---------- утилиты ----------
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist2 = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
// Единый формат чисел во всём интерфейсе: 3M, 3.25M, 3.5M, 30.75M, 12.3K.
// Баланс и награды отбрасывают остаток (floor), цены округляются вверх (up=true). Поэтому, если денег не хватает,
// показанный баланс всегда строго меньше показанной цены (2 999 999 больше не выглядит как «3M»).
const FMT_UNITS = [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']];
function fmt(n, up) {
  n = up ? Math.ceil(n - 1e-9) : Math.floor(n + 1e-9);
  if (n < 10000) return String(n);
  let ui = FMT_UNITS.findIndex(u => n >= u[0]), dec = FMT_UNITS[ui][1] === 'K' ? 1 : 2, f = 10 ** dec;
  let x = (up ? Math.ceil(n / FMT_UNITS[ui][0] * f - 1e-9) : Math.floor(n / FMT_UNITS[ui][0] * f + 1e-9)) / f;
  if (x >= 1000 && ui > 0) { ui--; x = x / 1000; dec = 2; }            // 1000K -> 1M
  return x.toFixed(dec).replace(/\.?0+$/, '') + FMT_UNITS[ui][1];
}
// Точная сумма с пробелами: 3 250 000 (для подсказок при наведении)
const exact = n => String(Math.floor(n + 1e-9)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
function angLerp(a, b, k) { const d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; return a + d * k; }
function angStep(a, b, maxStep) { const d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; return a + clamp(d, -maxStep, maxStep); }
let seed = 777;
const srnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
const rnd0 = (a, b) => a + srnd() * (b - a);

// ---------- материалы и примитивы ----------
const _m = {};
const mat = hex => _m[hex] || (_m[hex] = LPX.tint(new THREE.MeshLambertMaterial({ color: new THREE.Color(hex) })));
const wmat = hex => _m['w' + hex] || (_m['w' + hex] = LPX.tint(new THREE.MeshLambertMaterial({ color: new THREE.Color(hex), emissive: new THREE.Color(hex).multiplyScalar(0.25) })));
const flat = hex => _m['f' + hex] || (_m['f' + hex] = LPX.tint(new THREE.MeshBasicMaterial({ color: new THREE.Color(hex) })));
const decal = (hex, n = 1) => _m['d' + hex + n] || (_m['d' + hex + n] =
  LPX.tint(new THREE.MeshLambertMaterial({ color: new THREE.Color(hex), polygonOffset: true, polygonOffsetFactor: -n, polygonOffsetUnits: -n })));
// ---------- текстуры из Figma (assets/textures, вшиты сборкой в TEXDATA) ----------
// Нет картинки в манифесте или ?tex=off — всё рисуется кодом, как раньше. Пиксели не сглаживаются (NearestFilter).
const TEX = (() => {
  const off = new URLSearchParams(location.search).get('tex') === 'off';
  const src = !off && typeof TEXDATA === 'object' ? TEXDATA : {};
  const img = {}, px = {};
  for (const k in src) { const im = new Image(); im.src = src[k]; img[k] = im; }
  const has = k => !!img[k];
  const ok = k => !!img[k] && img[k].complete && img[k].naturalWidth > 0;
  const whenReady = (k, fn) => { if (!img[k]) return; if (ok(k)) fn(); else img[k].addEventListener('load', fn, { once: true }); };
  // tiled: повторяющаяся земля — вблизи чёткие пиксели, вдали мипмапы (иначе мерцание на 65×65 повторах)
  function tex(k, rx = 1, ry = rx, tiled = false) {
    const t = new THREE.Texture(img[k]); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry);
    t.magFilter = THREE.NearestFilter;
    if (tiled) { t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; } else { t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; }
    whenReady(k, () => { t.needsUpdate = true; }); return t;
  }
  // пиксели картинки (для цвета кубиков шерсти); null, пока картинка не загружена
  function pixels(k) {
    if (!ok(k)) return null;
    if (!px[k]) { const c = document.createElement('canvas'); c.width = img[k].naturalWidth; c.height = img[k].naturalHeight; const g = c.getContext('2d'); g.drawImage(img[k], 0, 0); px[k] = g.getImageData(0, 0, c.width, c.height); }
    return px[k];
  }
  return { off, has, ok, whenReady, tex, pixels, img, names: () => Object.keys(img) };
})();
// материал с текстурой из Figma (кэш по имени) или null — тогда остаётся сплошной цвет
const tmat = (k, extra) => TEX.has(k) ? (_m['t' + k] || (_m['t' + k] = new THREE.MeshLambertMaterial(Object.assign({ map: TEX.tex(k) }, extra)))) : null;
// шерсть по виду овцы: emissive берёт ту же картинку, как у wmat (свечение ×0,25)
function woolTex(kind, golden) {
  const k = golden ? 'skin_sheep_wool_golden' : 'skin_sheep_wool_' + (kind || 'normal');
  const m = tmat(k, { emissive: new THREE.Color(0x404040) }); if (m && !m.emissiveMap) { m.emissiveMap = m.map; m.userData.coat = golden ? C.yellow : (SHEEP_KINDS[kind] || SHEEP_KINDS.normal).coat; }
  return m;
}
// голова овцы: морда на грани +X (вперёд), бока и верх — head_side
function headMats() {
  const f = tmat('skin_sheep_head_front'), s = tmat('skin_sheep_head_side');
  return f && s ? (_m.theadArr || (_m.theadArr = [f, s, s, s, s, s])) : null;
}
const UNIT = new THREE.BoxGeometry(1, 1, 1);
function box(parent, w, h, d, color, x, y, z, m) {
  const o = new THREE.Mesh(UNIT, m || mat(color)); o.scale.set(w, h, d); o.position.set(x, y, z);
  o.castShadow = o.receiveShadow = w * h * d > 0.025;           // мелочь тени не отбрасывает
  if (parent) parent.add(o); return o;
}
function flatPlane(w, d, hex, x, z, n = 1, y = 0.01, parent = scene) {
  const o = new THREE.Mesh(new THREE.PlaneGeometry(w, d), decal(hex, n));
  o.rotation.x = -Math.PI / 2; o.position.set(x, y, z); parent.add(o); return o;
}
const signs = []; let kennelSign = null;
function makeSign(text0, w, h, bg, fg, parent, x, y, z, rotY = 0, cw = 128) {
  let text = text0;
  const c = document.createElement('canvas'); c.width = cw; c.height = Math.round(cw * h / w);
  const tex = new THREE.CanvasTexture(c); tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter;
  const draw = () => {
    const g = c.getContext('2d');
    if (TEX.ok('sign_bg')) { g.imageSmoothingEnabled = false; g.drawImage(TEX.img.sign_bg, 0, 0, c.width, c.height); }   // фон из Figma; рамку и надпись рисует код
    else { g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height); }
    g.strokeStyle = fg; g.lineWidth = 3; g.strokeRect(2, 2, c.width - 4, c.height - 4);
    g.fillStyle = fg; g.font = FONT.replace('8px', (text.length > 10 ? 8 : text.length > 6 ? 11 : 14) * cw / 128 + 'px'); g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, c.width / 2, c.height / 2 + 1); tex.needsUpdate = true;
  };
  draw(); signs.push(draw); if (!TEX.ok('sign_bg')) TEX.whenReady('sign_bg', draw);
  const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex }));
  o.position.set(x, y, z); o.rotation.y = rotY; o.userData.setText = t => { text = t; draw(); }; parent.add(o); return o;
}
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => signs.forEach(f => f()));

// ---------- мир ----------
const colliders = [];
const solid = (x1, z1, x2, z2, h = 9, pen = false) => colliders.push({ x1, z1, x2, z2, h, pen });
const BOUNDS = { x1: -34, x2: 34, z1: -26, z2: 24 };
const PEN = { x1: -21, x2: -9, z1: -7, z2: 7 };
const AK = { x: 19.5, z: 2.0 };          // приёмка АК45 (бывший рынок); дверь №7 справа от окна
const BELT_A = { x: -7.6, z: 0 }, BELT_B = { x: -1.8, z: -4.4 };   // лента конвейера: от ворот к столам
const OBJ = {}, OBJ_ROOTS = [];
function reg(id, root, y, opts) { root.userData.obj = id; if (!OBJ[id]) OBJ[id] = Object.assign({ id, root, y }, opts || {}); OBJ_ROOTS.push(root); }
const clouds = [];
let mailFlag = null, convParts = { chute: [], rail: [], belt: [], lamp: [] }, beltTex = null;

// Загон растёт вместе с поголовьем: на каждую овцу остаётся не меньше PEN_AREA_PER_SHEEP м² (как на старте: 168 м² на 20 овец).
const PEN_AREA_PER_SHEEP = 8.4;
function penDims(level) {
  const n = Math.max(E.valueOf('pen', level), S.owned), area = n * PEN_AREA_PER_SHEEP;
  return { n, W: Math.round(Math.sqrt(area * 12 / 14) * 2) / 2, H: Math.round(Math.sqrt(area * 14 / 12) * 2) / 2 };
}
let penGroup = null, penBuilt = '';
function buildPen(level) {
  if (penGroup) scene.remove(penGroup);
  for (let i = colliders.length - 1; i >= 0; i--) if (colliders[i].pen) colliders.splice(i, 1);
  const { W, H, n: penN } = penDims(level);
  penGroup = new THREE.Group(); scene.add(penGroup); penBuilt = penN + ':' + level;
  PEN.x1 = -9 - W; PEN.x2 = -9; PEN.z1 = -H / 2; PEN.z2 = H / 2;               // восточная граница (ворота) всегда на месте, растём на запад и в стороны
  const fx1 = PEN.x1 - 1, fx2 = -8, fz1 = PEN.z1 - 1, fz2 = PEN.z2 + 1;
  flatPlane(fx2 - fx1 + 0.6, fz2 - fz1 + 0.6, C.hay, (fx1 + fx2) / 2, (fz1 + fz2) / 2, 2, 0.01, penGroup);
  let r = 4242; const pr = () => (r = (r * 1664525 + 1013904223) >>> 0) / 4294967296;
  for (let i = 0, n = Math.round(90 * W * H / 168); i < n; i++)
    flatPlane(0.3 + pr() * 0.6, 0.2 + pr() * 0.3, pr() < 0.5 ? C.hay2 : C.dirt, PEN.x1 + pr() * W, PEN.z1 + pr() * H, 3, 0.01, penGroup);
  const fence = (x1, z1, x2, z2) => {
    const len = Math.hypot(x2 - x1, z2 - z1), n = Math.max(1, Math.round(len / 2));
    if (!LPX.fence(penGroup, x1, z1, x2, z2, len, n)) {          // стиль low poly рисует столбики и перекладины сам
    for (let i = 0; i <= n; i++) box(penGroup, 0.26, 1.25, 0.26, C.wood, x1 + (x2 - x1) * i / n, 0.62, z1 + (z2 - z1) * i / n);
    const alongX = Math.abs(z2 - z1) < 0.01, cx = (x1 + x2) / 2, cz = (z1 + z2) / 2;
    [0.45, 0.95].forEach(y => box(penGroup, alongX ? len : 0.1, 0.14, alongX ? 0.1 : len, C.brown, cx, y, cz));
    }
    solid(Math.min(x1, x2) - 0.2, Math.min(z1, z2) - 0.2, Math.max(x1, x2) + 0.2, Math.max(z1, z2) + 0.2, 1.25, true);
  };
  fence(fx1, fz1, fx2, fz1); fence(fx1, fz2, fx2, fz2); fence(fx1, fz1, fx1, fz2);
  fence(-8, fz1, -8, -1.7); fence(-8, 1.7, -8, fz2);
  box(penGroup, 0.35, 1.7, 0.35, C.woodL, -8, 0.85, -1.7); box(penGroup, 0.35, 1.7, 0.35, C.woodL, -8, 0.85, 1.7);
}

// ---------- 32-битная детализация: текстуры, цветы, кусты, камни, бабочки ----------
// маленькая текстура из пикселей без сглаживания (стиль PS1): базовый цвет + разбросанные оттенки
function pixTex(size, base, shades, speckles, rx, ry) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'); g.fillStyle = base; g.fillRect(0, 0, size, size);
  for (let i = 0; i < speckles; i++) { g.fillStyle = shades[(srnd() * shades.length) | 0]; g.fillRect((srnd() * size) | 0, (srnd() * size) | 0, 1, srnd() < 0.3 ? 2 : 1); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry || rx); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; return t;
}
const butterflies = [], ripples = [];
// пруд с камышом, кувшинками и стрекозами: ещё один уютный уголок
function buildPond() {
  const cx = -25, cz = -21.5;
  const sand = new THREE.Mesh(new THREE.CircleGeometry(7.2, 28), new THREE.MeshLambertMaterial({ color: '#e7cf93' })); sand.rotation.x = -Math.PI / 2; sand.position.set(cx, 0.012, cz); sand.receiveShadow = true; scene.add(sand);
  const water = new THREE.Mesh(new THREE.CircleGeometry(5.8, 28), new THREE.MeshLambertMaterial({ color: '#45b8ff', emissive: '#0f4f86', transparent: true, opacity: 0.9 }));
  water.rotation.x = -Math.PI / 2; water.position.set(cx, 0.03, cz); scene.add(water); ripples.push(water);
  for (let i = 0; i < 6; i++) { const a = i * 1.05, r = 1.5 + (i % 3) * 1.4, p = new THREE.Mesh(new THREE.CircleGeometry(0.42, 8), new THREE.MeshLambertMaterial({ color: i % 2 ? '#2fae5c' : '#47c06f' })); p.rotation.x = -Math.PI / 2; p.position.set(cx + Math.cos(a) * r, 0.045, cz + Math.sin(a) * r); scene.add(p); }   // кувшинки
  const _lp = LPX.begin(scene);
  for (let i = 0; i < 16; i++) { const a = rnd0(0, 6.28), r = 5.6 + rnd0(0, 0.8), h = rnd0(0.9, 1.7); const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r; box(scene, 0.06, h, 0.06, '#2f9a52', x, h / 2, z); box(scene, 0.1, 0.34, 0.1, C.brown, x, h + 0.1, z); }                             // камыш
  for (let i = 0; i < 8; i++) { const a = i * 0.8, x = cx + Math.cos(a) * 6.6, z = cz + Math.sin(a) * 6.6, s = 0.4 + (i % 3) * 0.25; box(scene, s, s * 0.6, s * 0.9, i % 2 ? '#9a9aa3' : '#b6b6bf', x, s * 0.3, z); }  // камни у берега
  LPX.end(scene, _lp, g => LPX.pond(g, cx, cz));
  solid(cx - 5.8, cz - 5.8, cx + 5.8, cz + 5.8, 0.4);
}
const PATH_RECTS = [[34, 3.2, 8, 0], [15, 3.2, 5, -3.6], [3.4, 7, 19, -2.5]];   // тропинки: ширина, длина, центр x, z
const DECOR = [];                                   // декор стиля «кубики»: [x, z, отступ, виден] — для проверки тестом
const offPath = (x, z, m) => PATH_RECTS.every(([w, d, px, pz]) => Math.abs(x - px) > w / 2 + m || Math.abs(z - pz) > d / 2 + m);   // m — отступ под размер предмета
function buildDetails(free) {
  const place = (n, tries = 20) => { const out = []; for (let i = 0, k = 0; i < n && k < n * tries; k++) { const x = rnd0(-58, 58), z = rnd0(-46, 36); if (free(x, z)) { out.push([x, z]); i++; } } return out; };
  const inst = (geo, color, items, fn, m0 = 0.4) => {
    const m = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0xffffff }), items.length), d = new THREE.Object3D(), col = new THREE.Color();
    items.forEach((it, i) => { fn(d, col, it, i); const on = offPath(it[0], it[1], m0); DECOR.push([it[0], it[1], m0, on]); if (!on) d.scale.set(0, 0, 0); d.updateMatrix(); m.setMatrixAt(i, d.matrix); m.setColorAt(i, col); }); m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; m.receiveShadow = true; scene.add(m); return m;
  };
  const _lp = LPX.begin(scene);
  const fcols = [C.white, C.yellow, C.pink, C.blue, '#ff9a3c', '#c77dff'];
  const fl = place(260);
  inst(UNIT, 0, fl, (d, col, [x, z], i) => { d.position.set(x, 0.12, z); d.scale.set(0.03, 0.24, 0.03); d.rotation.set(0, 0, 0); col.set('#2f9a52'); });
  inst(UNIT, 0, fl, (d, col, [x, z], i) => { d.position.set(x, 0.27, z); const s = 0.1 + srnd() * 0.06; d.scale.set(s, s * 0.7, s); d.rotation.set(0, srnd() * 3, 0); col.set(fcols[(srnd() * fcols.length) | 0]); });
  inst(UNIT, 0, fl, (d, col, [x, z], i) => { d.position.set(x, 0.27, z); d.scale.set(0.05, 0.05, 0.05); d.rotation.set(0, 0, 0); col.set(C.yellow); d.position.y += 0.05; });        // серединка цветка
  const tf = place(340);                         // пучки травы
  inst(UNIT, 0, tf, (d, col, [x, z], i) => { const a = srnd() * 6.28; d.position.set(x, 0.13, z); d.scale.set(0.05, 0.26 + srnd() * 0.12, 0.05); d.rotation.set(0.2 * Math.sin(a), a, 0.2 * Math.cos(a)); col.set(srnd() < 0.5 ? '#2f9a52' : '#58cc7c'); });
  const rk = place(28);                          // камни
  inst(UNIT, 0, rk, (d, col, [x, z], i) => { const s = 0.3 + srnd() * 0.5; d.position.set(x, s * 0.3, z); d.scale.set(s, s * 0.6, s * (0.8 + srnd() * 0.4)); d.rotation.set(0, srnd() * 3, 0); col.set(srnd() < 0.5 ? '#9a9aa3' : '#b6b6bf'); }, 1.0);
  for (const [x, z] of place(26)) {              // кусты: три куба с ягодами
    const b = new THREE.Group(); b.position.set(x, 0, z); b.rotation.y = srnd() * 3; const on = offPath(x, z, 1.2); DECOR.push([x, z, 1.2, on]); if (on) scene.add(b);   // на тропинке не ставим, но srnd расходуем как раньше
    box(b, 1.3, 0.7, 1.0, C.grass3, 0, 0.35, 0); box(b, 0.9, 0.6, 0.8, C.grass2, 0.25, 0.8, 0.05); box(b, 0.5, 0.4, 0.5, '#4fcf7a', -0.3, 0.9, 0);
    for (let k = 0; k < 4; k++) box(b, 0.11, 0.11, 0.11, srnd() < 0.5 ? C.red : C.pink, rnd0(-0.5, 0.5), rnd0(0.5, 1.0), 0.55);
  }
  for (const [x, z] of place(16)) {              // грибы
    const m = new THREE.Group(); m.position.set(x, 0, z); const on = offPath(x, z, 0.5); DECOR.push([x, z, 0.5, on]); if (on) scene.add(m);
    box(m, 0.12, 0.22, 0.12, C.white, 0, 0.11, 0); box(m, 0.34, 0.14, 0.34, C.red, 0, 0.27, 0); box(m, 0.07, 0.04, 0.07, C.white, 0.08, 0.35, 0.05); box(m, 0.07, 0.04, 0.07, C.white, -0.07, 0.35, -0.06);
  }
  for (const [x, z] of [[16.6, -5.2], [21.4, -5.2]]) {            // фонари у входа в сарай
    box(scene, 0.12, 2.0, 0.12, C.dgrey, x, 1.0, z); box(scene, 0.42, 0.42, 0.42, '#ffd266', x, 2.1, z, flat('#ffd266')); box(scene, 0.55, 0.12, 0.55, C.night, x, 2.4, z);
  }
  LPX.end(scene, _lp, g => LPX.details(g, (x, z, m = 0.4) => free(x, z) && offPath(x, z, m)));
  for (let i = 0; i < 14; i++) {                 // бабочки
    const g = new THREE.Group(), wc = [C.yellow, C.pink, C.white, C.orange][i % 4];
    const w1 = box(g, 0.16, 0.02, 0.12, wc, -0.08, 0, 0, flat(wc)), w2 = box(g, 0.16, 0.02, 0.12, wc, 0.08, 0, 0, flat(wc)); box(g, 0.03, 0.03, 0.14, C.night, 0, 0, 0);
    const home = place(1)[0] || [0, 0]; g.position.set(home[0], 0.9, home[1]); scene.add(g);
    butterflies.push({ g, w1, w2, hx: home[0], hz: home[1], ph: srnd() * 6.28, sp: 0.5 + srnd() * 0.6 });
  }
}
function buildWorld() {
  const _lg = LPX.begin(scene);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), new THREE.MeshLambertMaterial({ map: pixTex(64, '#3fb566', ['#37a95c', '#49c271', '#2f9a52', '#58cc7c', '#6ad48a', '#2a8f4c'], 620, 65) }));
  if (TEX.has('grass')) ground.material.map = TEX.tex('grass', 65, 65, true);   // текстура из Figma, повтор тот же
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  LPX.end(scene, _lg, g => g.add(LPX.ground()));       // low poly: холмистая сетка, игровая плоскость остаётся плоской
  const free = (x, z) => Math.hypot(x + 25, z + 21.5) > 8.5 && !(x > -33 && x < -7 && z > -14 && z < 14) && !(x > 12 && x < 26 && z > -19 && z < -5) && !(Math.abs(z) < 2 && x > -10 && x < 26) && !(z < -1.5 && z > -5.5 && x > -3 && x < 13);   // не под загоном, сараем и тропинками
  buildDetails(free); buildPond();
  const _pr = PATH_RECTS, _lpp = LPX.begin(scene);
  for (const [w, d, x, z] of _pr) {      // тропинки с текстурой гальки
    const p = flatPlane(w, d, C.dirt, x, z, 2); p.material = new THREE.MeshLambertMaterial({ map: pixTex(16, '#dcbb82', ['#cfa96c', '#e8cd98', '#c49c60', '#b88f55'], 60, Math.round(w / 1.5), Math.round(d / 1.5)), polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); p.receiveShadow = true;
    if (TEX.has('path')) p.material.map = TEX.tex('path', Math.round(w / 1.5), Math.round(d / 1.5), true);
  }
  LPX.end(scene, _lpp, g => LPX.paths(g, _pr));
  buildPen(lvl('pen'));

  buildBarn(); buildMarket(); buildFinal(); buildProps(); buildConveyor();

  // деревья, кусты, облака
  for (let i = 0; i < 70; i++) {
    const x = rnd0(-60, 60), z = rnd0(-50, 40);
    if (x > -34 && x < 32 && z > -22 && z < 20) continue;
    const t = new THREE.Group(); t.position.set(x, 0, z); t.rotation.y = rnd0(0, 6.28); scene.add(t);
    const _lt = LPX.begin(t);
    const h = rnd0(1.6, 2.8), kind = srnd();
    if (kind < 0.34) {            // сосна: ярусы
      box(t, 0.4, h * 0.6, 0.4, C.wood, 0, h * 0.3, 0);
      for (let k = 0; k < 4; k++) box(t, 2.4 - k * 0.55, 0.7, 2.4 - k * 0.55, k % 2 ? C.green : '#0a6b3a', 0, h * 0.5 + k * 0.62, 0);
      box(t, 0.5, 0.5, 0.5, C.green, 0, h * 0.5 + 4 * 0.62, 0);
    } else if (kind < 0.55) {     // яблоня с красными плодами
      box(t, 0.55, h, 0.55, C.wood, 0, h / 2, 0); box(t, 2.6, 1.5, 2.6, C.grass2, 0, h + 0.4, 0); box(t, 1.8, 1.2, 1.8, '#4fcf7a', 0, h + 1.4, 0);
      for (let k = 0; k < 7; k++) box(t, 0.16, 0.16, 0.16, C.red, rnd0(-1.25, 1.25), h + rnd0(0, 1.0), srnd() < 0.5 ? 1.32 : -1.32);
    } else {                      // обычное дерево, слоями
      box(t, 0.5, h, 0.5, C.wood, 0, h / 2, 0); box(t, 2.2, 1.4, 2.2, C.grass2, 0, h + 0.5, 0); box(t, 1.5, 1.2, 1.5, C.green, 0, h + 1.5, 0); box(t, 0.9, 0.7, 0.9, '#3fcf72', 0, h + 2.3, 0);
    }
    box(t, 0.8, 0.1, 0.8, C.dgrey, 0, 0.05, 0);                  // корни
    LPX.end(t, _lt, g => LPX.tree(g, kind, h));
  }
  for (const [x, z] of [[24, 12], [-26, 12], [30, 5], [-28, -12], [8, 16], [-6, 14], [26, 8]]) {
    const _lb = LPX.begin(scene);
    box(scene, 1.5, 0.8, 1.2, C.grass2, x, 0.4, z); box(scene, 0.12, 0.12, 0.12, C.red, x + 0.4, 0.6, z + 0.62); box(scene, 0.12, 0.12, 0.12, C.red, x - 0.3, 0.5, z + 0.62);
    LPX.end(scene, _lb, g => LPX.bush(g, x, z, true));
  }
  for (let i = 0; i < 9; i++) {
    const c = new THREE.Group(); c.position.set(rnd0(-70, 70), rnd0(26, 36), rnd0(-60, 20)); scene.add(c);
    const _lc = LPX.begin(c);
    box(c, 7, 1.4, 3, C.white, 0, 0, 0, flat(C.white)); box(c, 4, 1.4, 2.5, C.white, 1.5, 1.2, 0.3, flat(C.white));
    LPX.end(c, _lc, g => LPX.cloud(g));
    clouds.push(c);
  }
}

// Сарай: открытый с фасада, внутри верстак с ножницами
function buildBarn() {
  const g = new THREE.Group(); g.position.set(19, 0, -12); scene.add(g);
  const _lb = LPX.begin(g);
  box(g, 11.8, 0.06, 11.8, C.woodL, 0, 0.03, 0);
  for (let x = -5.5; x <= 5.5; x += 1.1) box(g, 0.05, 0.02, 11.8, C.brown, x, 0.07, 0);
  box(g, 12, 5, 0.3, C.brick, 0, 2.5, -5.85);                                  // задняя стена
  box(g, 0.3, 5, 12, C.brick, -5.85, 2.5, 0); box(g, 0.3, 5, 12, C.brick, 5.85, 2.5, 0);  // боковые
  box(g, 3.5, 5, 0.3, C.brick, -4.25, 2.5, 5.85); box(g, 3.5, 5, 0.3, C.brick, 4.25, 2.5, 5.85);   // фасад по краям
  box(g, 5, 1.4, 0.3, C.brick, 0, 4.3, 5.85);                                  // над проёмом
  for (let x = -5.5; x <= 5.5; x += 1) { box(g, 0.07, 5, 0.04, '#c0003c', x, 2.5, -5.68); if (Math.abs(x) > 2.6) box(g, 0.07, 5, 0.04, '#c0003c', x, 2.5, 6.02); }
  for (let k = 0; k < 6; k++) { const w = 12 * (1 - (0.5 * k + 0.25) / 3); box(g, w, 0.5, 11.9, C.brick, 0, 5.25 + 0.5 * k, 0); }
  const r1 = box(g, 6.9, 0.35, 12.8, C.night, -3.05, 6.55, 0); r1.rotation.z = 0.45;
  const r2 = box(g, 6.9, 0.35, 12.8, C.night, 3.05, 6.55, 0); r2.rotation.z = -0.45;
  LPX.end(g, _lb, b => LPX.barn(b));                                           // low poly: стены с рейками, скошенная крыша с фронтонами
  makeSign('САРАЙ', 3.6, 0.9, C.night, C.yellow, g, 0, 4.4, 6.03);
  solid(13, -18.2, 25, -17.8, 5); solid(12.8, -18, 13.2, -6, 5); solid(24.8, -18, 25.2, -6, 5);
  solid(13, -6.2, 16.5, -5.8, 5); solid(21.5, -6.2, 25, -5.8, 5);
  // декор: фонарь; у задней стены справа: стенд достижений
  const tr = new THREE.Group(); tr.position.set(23.3, 0, -16.9); scene.add(tr);
  box(tr, 2.0, 2.2, 0.5, C.wood, 0, 1.1, 0); for (const y of [0.55, 1.1, 1.65]) box(tr, 1.8, 0.07, 0.6, C.woodL, 0, y, 0.05);
  for (const [x, y] of [[-0.55, 0.62], [0, 0.62], [0.55, 0.62], [-0.3, 1.17], [0.3, 1.17], [0, 1.72]]) { box(tr, 0.22, 0.3, 0.2, '#8a8a95', x, y + 0.12, 0.15); box(tr, 0.34, 0.06, 0.26, '#8a8a95', x, y - 0.03, 0.15); }
  solid(22.2, -17.4, 24.4, -16.4, 2.2);
  reg('ach', tr, 3.0);
  makeSign('ДОСТИЖЕНИЯ', 1.8, 0.4, C.night, C.yellow, tr, 0, 2.55, 0.1);
  box(g, 0.08, 1.2, 0.08, C.dgrey, 0, 4.4, -2); box(g, 0.4, 0.5, 0.4, C.yellow, 0, 3.6, -2, flat(C.yellow));

  // ВЕРСТАК с ножницами
  const bench = new THREE.Group(); bench.position.set(0, 0, -4.7); g.add(bench);
  for (const sx of [-1.8, 1.8]) for (const sz of [-0.45, 0.45]) box(bench, 0.16, 0.95, 0.16, C.wood, sx, 0.475, sz);
  box(bench, 4.1, 0.14, 1.2, C.woodL, 0, 1.0, 0); box(bench, 4.1, 0.1, 0.1, C.brown, 0, 0.55, 0.55);
  box(bench, 4.1, 1.4, 0.1, C.brown, 0, 1.9, -0.7);                           // задняя панель
  for (let i = 0; i < 6; i++) box(bench, 0.1, 0.5, 0.06, [C.lgrey, C.orange, C.blue][i % 3], -1.5 + i * 0.6, 2.05, -0.62);  // инструменты на панели
  box(bench, 0.3, 0.2, 0.3, C.dgrey, -1.6, 1.17, -0.2);                       // точильный камень
  box(bench, 0.5, 0.06, 0.5, C.dirt, 1.5, 1.07, 0.1);
  const sc = buildToolModel(0); sc.scale.setScalar(3.6); sc.position.set(0, 1.1, 0.1); sc.rotation.y = 0.5; bench.add(sc);
  solid(17, -17.4, 21, -16.2, 1.05);
  reg('bench', bench, 2.9);
  makeSign('МАГАЗИН', 2.0, 0.5, C.night, C.yellow, g, 0, 3.35, -5.66);
}

// АК45: приёмный склад (бывший рынок). Склад не прокачивается; справа от окна заметная дверь №7, закрытая до выполнения плана.
let akSign = null, planBoard = null, door7 = null, doorLeaf = null, doorLamp = null, doorGlow = null;
function buildMarket() {
  const g = new THREE.Group(); g.position.set(19.5, 0, 4.4); scene.add(g);       // передняя стена на z = 4,4 (локальный z = 0), выход в -z
  box(g, 7.2, 3.5, 3.4, C.lgrey, 0, 1.75, 1.7); box(g, 7.3, 0.55, 3.5, C.dgrey, 0, 0.27, 1.7);
  box(g, 7.7, 0.3, 3.9, C.dgrey, 0, 3.62, 1.7); box(g, 7.5, 0.12, 3.7, C.night, 0, 3.82, 1.7);
  for (let i = 0; i < 6; i++) box(g, 0.05, 2.4, 0.04, '#a9aab3', -3.0 + i * 1.2, 1.9, -0.03);                  // ребра обшивки
  // окно приёмки с прилавком и весами
  box(g, 2.5, 1.45, 0.12, C.night, -1.9, 1.85, -0.04); box(g, 2.1, 1.05, 0.06, C.cyan, -1.9, 1.85, -0.09, flat('#6fb6d6'));
  box(g, 2.9, 0.14, 1.0, C.woodL, -1.9, 1.08, -0.5); for (const sx of [-3.1, -0.7]) box(g, 0.14, 1.0, 0.14, C.wood, sx, 0.5, -0.9);
  box(g, 0.9, 0.12, 0.7, C.dgrey, -2.5, 1.2, -0.5); box(g, 0.6, 0.3, 0.1, C.night, -2.5, 1.45, -0.2); box(g, 0.3, 0.18, 0.02, C.lime, -2.5, 1.46, -0.26, flat(C.lime));
  box(g, 0.7, 0.4, 0.5, C.hay, -1.2, 1.35, -0.5); box(g, 0.5, 0.3, 0.4, C.white, -1.8, 1.3, -0.55);
  akSign = makeSign('АК45', 3.0, 0.8, C.night, C.yellow, g, -1.9, 3.0, -0.12, Math.PI);
  // дверь №7
  door7 = new THREE.Group(); door7.position.set(2.3, 0, -0.05); g.add(door7);
  box(door7, 1.7, 2.6, 0.2, C.night, 0, 1.3, 0); box(door7, 1.1, 2.2, 0.04, '#06060f', 0, 1.15, -0.1);
  doorGlow = box(door7, 1.0, 2.1, 0.03, C.cyan, 0, 1.15, -0.09, flat('#9ff7ff')); doorGlow.visible = false;
  doorLeaf = new THREE.Group(); doorLeaf.position.set(-0.55, 0, -0.14); door7.add(doorLeaf);                   // петли слева
  box(doorLeaf, 1.1, 2.2, 0.1, C.dgrey, 0.55, 1.15, 0); box(doorLeaf, 0.85, 0.5, 0.02, C.night, 0.55, 1.7, -0.06); box(doorLeaf, 0.12, 0.12, 0.08, C.yellow, 0.95, 1.1, -0.07);
  for (const y of [0.6, 1.6]) box(doorLeaf, 1.1, 0.08, 0.12, '#3a3f4f', 0.55, y, 0);
  makeSign('№7', 1.0, 0.45, C.plum, C.white, door7, 0, 2.95, -0.12, Math.PI);
  // табло плана над дверью №7: на крыше склада, видно издалека
  planBoard = makePlanBoard(); planBoard.position.set(2.3, 3.88, -0.05); g.add(planBoard);
  doorLamp = box(door7, 0.22, 0.22, 0.1, C.red, 1.15, 2.2, -0.12, flat(C.red));
  solid(15.9, 4.4, 23.1, 7.8, 3.5);
  reg('door7', door7, 3.3);
  syncDoor();
}
function makePlanBoard() {
  const g = new THREE.Group();
  for (const sx of [-1.4, 1.4]) box(g, 0.16, 0.45, 0.16, C.dgrey, sx, 0.22, 0.1);
  box(g, 3.75, 1.95, 0.14, C.dgrey, 0, 1.4, 0.12);
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const tex = new THREE.CanvasTexture(c); tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter;
  const m = new THREE.MeshBasicMaterial({ map: tex }); m.userData.lpNoTint = true;
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.8), m); scr.position.set(0, 1.4, 0.04); scr.rotation.y = Math.PI; g.add(scr);
  g.userData.c = c; g.userData.tex = tex; g.userData.key = '';
  return g;
}
// табло над дверью №7: сколько нужно, сколько принято, полоса с процентом и остаток
function planBoardTick() {
  if (!planBoard) return;
  const done = !!S.flags.doorOpen, got = Math.min(S.delivered, E.GOAL_G), pct = got / E.GOAL_G * 100;
  const key = done + ':' + E.fmtMass(S.delivered) + ':' + pct.toFixed(1);
  const u = planBoard.userData; if (u.key === key) return; u.key = key;
  const g = u.c.getContext('2d'), W = 512, H = 256, hi = done ? '#00e436' : '#ffec27';
  g.fillStyle = '#0b0f1e'; g.fillRect(0, 0, W, H); g.strokeStyle = hi; g.lineWidth = 6; g.strokeRect(5, 5, W - 10, H - 10);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#fff1e8'; g.font = 'bold 32px monospace'; g.fillText(done ? 'ДВЕРЬ №7 ОТКРЫТА' : 'ДВЕРЬ №7: НУЖНО 100 000 т', W / 2, 40);
  g.fillStyle = hi; g.font = 'bold 62px monospace'; g.fillText(E.fmtMass(S.delivered), W / 2, 104);
  g.fillStyle = '#1d2b53'; g.fillRect(26, 146, W - 52, 40); g.fillStyle = done ? '#00e436' : '#29adff'; g.fillRect(26, 146, Math.max(pct > 0 ? 4 : 0, (W - 52) * pct / 100), 40);
  g.fillStyle = '#fff1e8'; g.font = 'bold 28px monospace'; g.fillText(pct.toFixed(pct < 10 ? 2 : 1).replace('.', ',') + '%', W / 2, 167);
  g.fillStyle = done ? '#00e436' : '#c2c3c7'; g.font = 'bold 30px monospace';
  g.fillText(done ? 'ПЛАН ВЫПОЛНЕН · ВХОДИТЕ' : 'ОСТАЛОСЬ ' + E.fmtMass(E.GOAL_G - got), W / 2, 220);
  u.tex.needsUpdate = true;
}
function syncDoor() {
  if (!doorLeaf) return;
  const open = !!S.flags.doorOpen;
  doorLeaf.rotation.y = open ? 1.5 : 0; doorGlow.visible = open;
  doorLamp.material = flat(open ? C.lime : C.red);
}

function buildProps() {
  // БУДКА (справа от дорожки)
  const k = new THREE.Group(); k.position.set(14.5, 0, -13.2); k.rotation.y = Math.PI; scene.add(k);   // внутри сарая у левой стены
  box(k, 1.6, 1.0, 1.5, C.woodL, 0, 0.5, 0); box(k, 0.7, 0.75, 0.05, C.night, -0.82, 0.4, 0);
  const _lk = LPX.begin(k);
  const a = box(k, 1.1, 0.12, 1.8, C.brick, -0.45, 1.3, 0); a.rotation.z = 0.7; const b2 = box(k, 1.1, 0.12, 1.8, C.brick, 0.45, 1.3, 0); b2.rotation.z = -0.7;
  LPX.end(k, _lk, g => LPX.kennelRoof(g));
  box(k, 0.5, 0.12, 0.5, C.lgrey, -1.4, 0.06, 0.9); box(k, 0.4, 0.04, 0.4, C.brown, -1.4, 0.13, 0.9);
  // табличка на двух стойках перед будкой: на стенке её перекрывал скат крыши (нижний край крыши ≈ 0,95 м)
  box(k, 0.07, 0.8, 0.07, C.brown, -1.3, 0.4, -0.2); box(k, 0.07, 0.8, 0.07, C.brown, -1.3, 0.4, -0.9);
  kennelSign = makeSign(dogName().toUpperCase(), 1.0, 0.4, C.night, C.yellow, k, -1.3, 0.95, -0.55, -Math.PI / 2);
  solid(13.7, -14.0, 15.3, -12.4, 1.3); solid(15.65, -13.05, 15.8, -12.25, 1.2);
  reg('kennel', k, 2.6);

  // ПОЧТОВЫЙ ЯЩИК у дорожки
  const m = new THREE.Group(); m.position.set(6.4, 0, 2.9); scene.add(m);
  box(m, 0.14, 1.2, 0.14, C.wood, 0, 0.6, 0); box(m, 0.55, 0.42, 0.95, C.blue, 0, 1.4, 0); box(m, 0.55, 0.12, 0.95, C.night, 0, 1.66, 0);
  box(m, 0.4, 0.28, 0.05, C.night, 0, 1.4, 0.49);
  mailFlag = new THREE.Group(); mailFlag.position.set(0.3, 1.45, 0.1); m.add(mailFlag);
  box(mailFlag, 0.04, 0.4, 0.04, C.dgrey, 0, 0.2, 0); box(mailFlag, 0.2, 0.13, 0.03, C.red, 0.1, 0.36, 0);
  solid(6.1, 2.6, 6.7, 3.2, 1.2);
  reg('mail', m, 2.3);

  // ЗАГОН: вывеска у ворот
  const p = new THREE.Group(); p.position.set(-6.2, 0, -2.6); scene.add(p);
  box(p, 0.14, 1.6, 0.14, C.wood, 0, 0.8, -0.55); box(p, 0.14, 1.6, 0.14, C.wood, 0, 0.8, 0.55);
  makeSign('ЗАГОН', 1.4, 0.55, C.night, C.yellow, p, 0.1, 1.5, 0, Math.PI / 2);
  solid(-6.5, -3.3, -5.9, -1.9, 1.7);
  reg('pen', p, 2.3);

  // СТОЛЫ: указатель
  const t = new THREE.Group(); t.position.set(-2.1, 0, -4.8); scene.add(t);
  box(t, 0.14, 1.6, 0.14, C.wood, 0, 0.8, 0);
  makeSign('СТОЛЫ', 1.4, 0.55, C.night, C.yellow, t, 0, 1.5, 0.1);
  solid(-2.3, -5.0, -1.9, -4.6, 1.7);
  reg('tables', t, 2.3);
}

// Конвейер: детали включаются по уровню улучшения «Конвейер»
function buildConveyor() {
  const g = new THREE.Group(); scene.add(g);
  const ch = new THREE.Group(); ch.position.set(-7.4, 0, 0); g.add(ch);        // лоток у ворот (ур. 1)
  const c1 = box(ch, 1.6, 0.12, 2.0, C.woodL, -0.4, 0.35, 0); c1.rotation.z = -0.25; box(ch, 0.1, 0.5, 2.0, C.brown, -0.4, 0.55, 1.05); box(ch, 0.1, 0.5, 2.0, C.brown, -0.4, 0.55, -1.05);
  convParts.chute.push(ch);
  const dx = BELT_B.x - BELT_A.x, dz = BELT_B.z - BELT_A.z, len = Math.hypot(dx, dz), ang = Math.atan2(dx, dz), cx = (BELT_A.x + BELT_B.x) / 2, cz = (BELT_A.z + BELT_B.z) / 2;
  const rl = new THREE.Group(); g.add(rl);                                      // перила (ур. 2)
  const side = new THREE.Group(); side.position.set(cx, 0, cz); side.rotation.y = ang; rl.add(side);
  for (const sx of [-0.75, 0.75]) { box(side, 0.08, 0.5, len, C.brown, sx, 0.4, 0); for (let i = 0; i <= 6; i++) box(side, 0.1, 0.6, 0.1, C.wood, sx, 0.3, -len / 2 + len * i / 6); }
  convParts.rail.push(rl);
  const cvc = document.createElement('canvas'); cvc.width = 16; cvc.height = 16; const cg = cvc.getContext('2d');   // лента (ур. 3)
  cg.fillStyle = '#3a3f55'; cg.fillRect(0, 0, 16, 16); cg.fillStyle = '#5f6a8a'; cg.fillRect(0, 0, 16, 3); cg.fillStyle = '#ffec27'; cg.fillRect(6, 8, 4, 2); cg.fillRect(5, 10, 6, 2); cg.fillRect(4, 12, 8, 2);
  beltTex = new THREE.CanvasTexture(cvc); beltTex.magFilter = THREE.NearestFilter; beltTex.minFilter = THREE.NearestFilter; beltTex.wrapS = beltTex.wrapT = THREE.RepeatWrapping; beltTex.repeat.set(1, len / 1.2);
  const bg = new THREE.Group(); bg.position.set(cx, 0.09, cz); bg.rotation.y = ang; g.add(bg);
  const bp = new THREE.Mesh(new THREE.PlaneGeometry(1.4, len), new THREE.MeshBasicMaterial({ map: beltTex })); bp.rotation.x = -Math.PI / 2; bg.add(bp);
  convParts.belt.push(bg);
  const lg = new THREE.Group(); g.add(lg);                                      // фонари (ур. 4)
  for (let i = 0; i <= 3; i++) { const lx = BELT_A.x + dx * i / 3, lz = BELT_A.z + dz * i / 3; box(lg, 0.1, 1.4, 0.1, C.dgrey, lx + 0.9, 0.7, lz); box(lg, 0.3, 0.3, 0.3, C.cyan, lx + 0.9, 1.5, lz, flat(C.cyan)); }
  convParts.lamp.push(lg);
}
function syncConv() {
  const l = ST.conv;
  convParts.chute.forEach(o => o.visible = l >= 1); convParts.rail.forEach(o => o.visible = l >= 2);
  convParts.belt.forEach(o => o.visible = l >= 3); convParts.lamp.forEach(o => o.visible = l >= 4);
}

// ---------- люди, пёс, овцы ----------
function makePerson(shirt, hat, pants) {
  const g = new THREE.Group();
  box(g, 0.17, 0.55, 0.2, C.night, -0.1, 0.28, 0); box(g, 0.17, 0.55, 0.2, pants, 0.1, 0.28, 0);
  box(g, 0.44, 0.62, 0.26, shirt, 0, 0.88, 0);
  box(g, 0.28, 0.28, 0.28, C.peach, 0, 1.36, 0);
  box(g, 0.05, 0.05, 0.02, C.night, -0.07, 1.38, 0.15); box(g, 0.05, 0.05, 0.02, C.night, 0.07, 1.38, 0.15);
  box(g, 0.3, 0.1, 0.3, hat, 0, 1.55, 0); box(g, 0.42, 0.04, 0.42, hat, 0, 1.5, 0);
  const arm = new THREE.Group(); arm.position.set(0.28, 1.12, 0); box(arm, 0.12, 0.5, 0.12, shirt, 0, -0.22, 0); box(arm, 0.14, 0.14, 0.14, C.peach, 0, -0.5, 0);
  g.add(arm); g.userData.arm = arm; scene.add(g); return LPX.skin(g, 'person', [shirt, hat, pants]);
}
function makeDog() {
  const g = new THREE.Group();
  box(g, 0.7, 0.32, 0.28, C.brown, 0, 0.42, 0); box(g, 0.3, 0.28, 0.26, C.brown, 0.42, 0.62, 0);
  box(g, 0.12, 0.1, 0.2, C.peach, 0.6, 0.58, 0); box(g, 0.06, 0.06, 0.04, C.night, 0.5, 0.7, 0.14); box(g, 0.06, 0.06, 0.04, C.night, 0.5, 0.7, -0.14);
  box(g, 0.1, 0.16, 0.08, C.night, 0.38, 0.8, 0.12); box(g, 0.1, 0.16, 0.08, C.night, 0.38, 0.8, -0.12);
  for (const [x, z] of [[0.25, 0.1], [0.25, -0.1], [-0.25, 0.1], [-0.25, -0.1]]) box(g, 0.1, 0.3, 0.1, C.brown, x, 0.15, z);
  const tail = new THREE.Group(); tail.position.set(-0.36, 0.52, 0); box(tail, 0.28, 0.07, 0.07, C.brown, -0.12, 0.05, 0); g.add(tail); g.userData.tail = tail;
  scene.add(g); return LPX.skin(g, 'dog');
}
function makeSheepMesh() {
  const g = new THREE.Group();
  const wt = woolTex('normal'), legM = tmat('skin_sheep_leg'), hd = headMats(), hs = tmat('skin_sheep_head_side');   // текстуры из Figma или null
  const wool = box(g, 0.95, 0.62, 0.66, C.white, 0, 0.68, 0, wt || wmat(C.white));
  const tuft = [[0.4, 1.02, 0.1], [-0.2, 1.04, -0.15], [0.05, 1.0, 0.2], [-0.4, 0.95, 0.12], [0.45, 0.45, -0.3], [-0.35, 0.42, 0.3], [0.1, 0.38, -0.34]];       // пушистые клочки по краям
  const puffs = tuft.map(([x, y, z], i) => box(g, 0.2 + (i % 3) * 0.04, 0.18, 0.2, C.white, x, y, z, wt || wmat(C.white)));
  box(g, 0.07, 0.1, 0.07, C.night, 0.3, 0.02, 0.2, legM); box(g, 0.07, 0.1, 0.07, C.night, 0.3, 0.02, -0.2, legM); box(g, 0.07, 0.1, 0.07, C.night, -0.3, 0.02, 0.2, legM); box(g, 0.07, 0.1, 0.07, C.night, -0.3, 0.02, -0.2, legM);   // копытца
  box(g, 0.3, 0.3, 0.32, C.dgrey, 0.6, 0.82, 0, hd); box(g, 0.08, 0.08, 0.03, C.white, 0.74, 0.88, 0.1); box(g, 0.08, 0.08, 0.03, C.white, 0.74, 0.88, -0.1);
  box(g, 0.1, 0.07, 0.1, C.dgrey, 0.56, 1.0, 0.2, hs); box(g, 0.1, 0.07, 0.1, C.dgrey, 0.56, 1.0, -0.2, hs);
  box(g, 0.05, 0.05, 0.02, C.night, 0.77, 0.88, 0.1); box(g, 0.05, 0.05, 0.02, C.night, 0.77, 0.88, -0.1);                 // зрачки
  box(g, 0.1, 0.08, 0.2, C.pink, 0.76, 0.76, 0);                                                                     // нос
  puffs.push(box(g, 0.18, 0.18, 0.18, C.white, -0.5, 0.78, 0, wt || wmat(C.white)));                                        // хвостик
  for (const [x, z] of [[0.3, 0.2], [0.3, -0.2], [-0.3, 0.2], [-0.3, -0.2]]) box(g, 0.13, 0.4, 0.13, C.night, x, 0.2, z, legM);
  const sh = new THREE.Mesh(new THREE.CircleGeometry(0.6, 10), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22 }));
  sh.rotation.x = -Math.PI / 2; sh.position.y = 0.02; g.add(sh);
  g.userData.wool = wool; g.userData.puffs = puffs; scene.add(g); return LPX.skin(g, 'sheep');
}
function applyLook(s) {
  const w = s.mesh.userData.wool, shorn = !s.ready;
  const tx = !LPX.on;   // текстуры из Figma — только в стиле «КУБИКИ»; low poly берёт цвет вида
  w.material = shorn ? ((tx && tmat('skin_sheep_shorn')) || mat(C.skin)) : ((tx && woolTex(s.kind, s.golden)) || wmat(s.golden ? C.yellow : SHEEP_KINDS[s.kind || 'normal'].coat));
  w.scale.set(shorn ? 0.82 : 0.95, shorn ? 0.46 : 0.62, shorn ? 0.5 : 0.66);
  w.position.y = shorn ? 0.58 : 0.68;
  for (const p of s.mesh.userData.puffs || []) { p.visible = !shorn; if (!shorn) p.material = w.material; }   // клочки и хвостик: у стриженой спрятаны, у шерстяной — цвета и текстуры её вида
  LPX.look(s, shorn);
}

// воксельная овца на столе: ~240 кубиков шерсти, срезаются по одному
function makeVoxSheep(golden, kind = 'normal') {
  const g = new THREE.Group();
  const a = { x: 0.62, y: 0.35, z: 0.33 }, cy = 0.78, step = 0.088, cube = 0.112;
  const skinGeo = new THREE.SphereGeometry(1, 9, 7); skinGeo.userData.own = true;          // собственная геометрия овцы на столе: освобождается в finishSheep
  const skin = new THREE.Mesh(skinGeo, tmat('skin_sheep_shorn') || mat(C.skin));
  const legM = tmat('skin_sheep_leg'), hs = tmat('skin_sheep_head_side');
  skin.scale.set(a.x * 0.74, a.y * 0.74, a.z * 0.74); skin.position.y = cy; g.add(skin);
  box(g, 0.34, 0.32, 0.34, C.dgrey, 0.78, cy + 0.12, 0, headMats()); box(g, 0.08, 0.08, 0.03, C.white, 0.96, cy + 0.18, 0.1); box(g, 0.08, 0.08, 0.03, C.white, 0.96, cy + 0.18, -0.1);
  box(g, 0.05, 0.05, 0.02, C.night, 0.99, cy + 0.17, 0.1); box(g, 0.05, 0.05, 0.02, C.night, 0.99, cy + 0.17, -0.1);
  box(g, 0.1, 0.08, 0.1, C.dgrey, 0.72, cy + 0.34, 0.22, hs); box(g, 0.1, 0.08, 0.1, C.dgrey, 0.72, cy + 0.34, -0.22, hs);
  box(g, 0.1, 0.07, 0.08, C.pink, 0.96, cy + 0.02, 0);
  for (const [x, z] of [[0.36, 0.2], [0.36, -0.2], [-0.36, 0.2], [-0.36, -0.2]]) box(g, 0.14, cy - a.y * 0.74 + 0.08, 0.14, C.night, x, (cy - a.y * 0.74) / 2, z, legM);
  const pts = [];
  for (let x = -a.x; x <= a.x; x += step) for (let y = -a.y; y <= a.y; y += step) for (let z = -a.z; z <= a.z; z += step) {
    const e = (x / a.x) ** 2 + (y / a.y) ** 2 + (z / a.z) ** 2;
    if (e >= 0.5 && e <= 1 && y > -a.y * 0.55) pts.push({ x, y: y + cy, z });
  }
  const N = pts.length;
  const inst = new THREE.InstancedMesh(UNIT, new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x383838 }), N); inst.castShadow = true;
  inst.frustumCulled = false;
  const coat = SHEEP_KINDS[kind].coat, base = new THREE.Color(golden ? C.yellow : coat), alt = new THREE.Color(golden ? C.orange : (kind === 'normal' ? C.lgrey : C.lav));
  const hp0 = CFG.CELL_HP * WOOL_TOTAL / N * 0.6;
  const v = { ts: new Float32Array(N), g, inst, N, pts, hp0, hp: new Float32Array(N).fill(hp0), by: new Uint8Array(N), alive: N, a, cy, cube, step, golden,
              order: [], ptr: 0, manual: 0, dirty: true, glow: false, cent: null, centT: 0 };
  const dummy = new THREE.Object3D();
  // цвет кубика: пиксель текстуры шерсти из Figma (проекция сбоку, z сдвигает столбец), иначе смесь двух цветов
  const wpx = TEX.pixels(golden ? 'skin_sheep_wool_golden' : 'skin_sheep_wool_' + kind), _wc = new THREE.Color();
  for (let i = 0; i < N; i++) {
    const mix = (srnd() < 0.3 ? alt : base).clone().lerp(base, srnd() * 0.5);   // случайные числа тратятся всегда: раскладка мира не зависит от текстур
    if (wpx) {
      const p = pts[i], u = Math.min(wpx.width - 1, Math.floor(((p.x + a.x) / (2 * a.x) + (p.z + a.z) / (2 * a.z) * 0.37) % 1 * wpx.width)), vv = Math.min(wpx.height - 1, Math.max(0, Math.floor((1 - (p.y - cy + a.y) / (2 * a.y)) * wpx.height)));
      const j = (vv * wpx.width + u) * 4; inst.setColorAt(i, _wc.setRGB(wpx.data[j] / 255, wpx.data[j + 1] / 255, wpx.data[j + 2] / 255));   // как hex-цвета: r149 без управления цветом
    } else inst.setColorAt(i, mix);
    dummy.position.set(pts[i].x, pts[i].y, pts[i].z); dummy.scale.setScalar(cube); dummy.updateMatrix(); inst.setMatrixAt(i, dummy.matrix);
  }
  inst.instanceMatrix.needsUpdate = true; inst.instanceColor.needsUpdate = true;
  v.col0 = inst.instanceColor.array.slice();
  v.nBody = g.children.length;          // сколько первых детей — тело овцы (для смены стиля)
  g.add(inst);
  v.order = pts.map((_, i) => i).sort((p, q) => pts[p].x - pts[q].x || pts[p].y - pts[q].y);
  v.dummy = dummy;
  return LPX.vox(v);
}
function setCube(v, i) {
  const d = v.dummy, p = v.pts[i];
  d.position.set(p.x, p.y, p.z);
  d.scale.setScalar(v.hp[i] <= 0 ? 0 : v.cube * (0.45 + 0.55 * clamp(v.hp[i] / v.hp0, 0, 1)));
  d.updateMatrix(); v.inst.setMatrixAt(i, d.matrix); v.dirty = true;
}
// луч взгляда в локальных осях овцы (нормализован) + базис камеры для формы захвата
const _lo = new THREE.Vector3(), _ld = new THREE.Vector3(), _lr = new THREE.Vector3(), _lu = new THREE.Vector3();
function ellT(o, d, cy, ax, ay, az) {
  const px = o.x / ax, py = (o.y - cy) / ay, pz = o.z / az, qx = d.x / ax, qy = d.y / ay, qz = d.z / az;
  const A = qx * qx + qy * qy + qz * qz, B = 2 * (px * qx + py * qy + pz * qz), Cc = px * px + py * py + pz * pz - 1;
  const D = B * B - 4 * A * Cc; if (D < 0) return null;
  const sq = Math.sqrt(D), t1 = (-B - sq) / (2 * A), t2 = (-B + sq) / (2 * A);
  return t1 >= 0 ? t1 : (t2 >= 0 ? 0 : null);
}
function rayVox(v, ox, oy, oz, dx, dy, dz) {
  v.g.updateMatrixWorld(true);
  _lo.set(ox, oy, oz); v.g.worldToLocal(_lo);
  _ld.set(ox + dx, oy + dy, oz + dz); v.g.worldToLocal(_ld); _ld.sub(_lo).normalize();
  const t = ellT(_lo, _ld, v.cy, v.a.x * 0.9 + 0.1, v.a.y * 0.9 + 0.1, v.a.z * 0.9 + 0.1);
  if (t === null || t > 3.2) return null;
  const ts = ellT(_lo, _ld, v.cy, v.a.x * 0.78, v.a.y * 0.78, v.a.z * 0.78);
  const cy_ = Math.cos(player.yaw), sy_ = Math.sin(player.yaw), cp = Math.cos(player.pitch), sp = Math.sin(player.pitch);
  _lr.set(ox + cy_, oy, oz - sy_); v.g.worldToLocal(_lr); _lr.sub(_lo).normalize();
  _lu.set(ox + sy_ * sp, oy + cp, oz + cy_ * sp); v.g.worldToLocal(_lu); _lu.sub(_lo).normalize();
  return { t, ts, ox: _lo.x, oy: _lo.y, oz: _lo.z, dx: _ld.x, dy: _ld.y, dz: _ld.z, rx: _lr.x, ry: _lr.y, rz: _lr.z, ux: _lu.x, uy: _lu.y, uz: _lu.z };
}

// ---------- сущности ----------
const sheep = [], leash = [];
const player = { x: 2, z: -2.2, y: 0, vy: 0, onGround: true, yaw: 0, pitch: 0.05, bob: 0, moving: false };
const dog = { x: 0, z: 0, ang: 0, moving: false, mesh: null };
const combo = { n: 0, t: 0 };
const timers = { conv: 0, dog: 0, seller: 0, courier: 0, save: 0, snip: 0, hint: 0, mark: 0 };
const stations = [];
let helperMeshes = [], sellerMesh = null, arrow = null;
const markers = {};
let aff = {};   // что можно купить прямо сейчас, по панелям

function buildStations() {
  for (let i = 0; i < 4; i++) {
    const x = 3.4 * i, z = -6;
    const t = new THREE.Group(); t.position.set(x, 0, z); scene.add(t);
    for (const sx of [-0.85, 0.85]) for (const sz of [-0.5, 0.5]) box(t, 0.14, 0.66, 0.14, C.wood, sx, 0.33, sz);
    const topMat = new THREE.MeshLambertMaterial({ color: new THREE.Color(C.woodL) }), discMat = new THREE.MeshLambertMaterial({ color: new THREE.Color(C.lgrey) });
    box(t, 2.0, 0.14, 1.2, C.woodL, 0, 0.71, 0, topMat); box(t, 2.0, 0.05, 0.05, C.brown, 0, 0.64, 0.6);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.07, 14), discMat); disc.position.y = 0.765; t.add(disc);
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.76, 0.03, 14), mat(C.dgrey)); ring.position.y = 0.73; t.add(ring);
    t.userData.click = false; t.userData.obj = 'tables'; t.userData.si = i; OBJ_ROOTS.push(t);
    // некупленный стол стоит в мире целиком (с коллизией), на нём табличка «РЕЗЕРВ» с ценой; купить — [E] по столу
    const card = makeReserveCard(); card.position.set(0, 0.78, 0.15); t.add(card);
    solid(x - 1.1, z - 0.7, x + 1.1, z + 0.7, 0.85);
    stations.push({ x, z, i, table: t, card, topMat, discMat, sheep: null, incoming: null, vox: null, work: 0, col: true });
  }
}
// табличка «РЕЗЕРВ» на некупленном столе: домик из двух половинок, на каждой — цена и «[E] КУПИТЬ» / «НЕ ХВАТАЕТ» (или «сначала стол №N»)
function makeReserveCard() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 160;
  const tex = new THREE.CanvasTexture(c); tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter;
  const m = new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide }); m.userData.lpNoTint = true;
  const g = new THREE.Group(), geo = new THREE.PlaneGeometry(0.62, 0.39);
  for (const s of [1, -1]) { const pl = new THREE.Mesh(geo, m); pl.position.set(0, 0.18, s * 0.06); pl.rotation.x = -s * 0.3; if (s < 0) pl.rotation.y = Math.PI; pl.castShadow = true; g.add(pl); }
  g.userData.c = c; g.userData.tex = tex; g.userData.key = ''; return g;
}
const tableCost = () => { const it = ITEMS.find(x => x.id === 'tables'), l = lvl('tables'); return l < it.max ? it.cost(l) : null; };
function tablePriceTick() {
  const cost = tableCost();
  for (const st of stations) {
    if (st.i < ST.stations) continue;
    const next = st.i === ST.stations, can = next && cost != null && S.coins >= cost, key = next + ':' + cost + ':' + can;
    const cd = st.card.userData; if (cd.key === key + TEX.ok('sign_bg')) continue; cd.key = key + TEX.ok('sign_bg');
    const g = cd.c.getContext('2d'), col = can ? '#00e436' : '#ffec27';
    if (TEX.ok('sign_bg')) { g.imageSmoothingEnabled = false; g.drawImage(TEX.img.sign_bg, 0, 0, 256, 160); }   // фон ценника из Figma, текст кодом
    else { g.fillStyle = '#fff1e8'; g.fillRect(0, 0, 256, 160); g.fillStyle = '#1d2b53'; g.fillRect(10, 10, 236, 140); }
    g.strokeStyle = '#c2c3c7'; g.lineWidth = 3; g.strokeRect(18, 18, 220, 124);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#c2c3c7'; g.font = 'bold 30px monospace'; g.fillText('РЕЗЕРВ', 128, 50);
    if (next) { g.fillStyle = col; g.font = 'bold 34px monospace'; g.fillText(fmt(cost), 128, 92); g.font = 'bold 18px monospace'; g.fillStyle = can ? '#00e436' : '#c2c3c7'; g.fillText(can ? 'МОНЕТ · [E] КУПИТЬ' : 'МОНЕТ · НЕ ХВАТАЕТ', 128, 124); }   // доступность не только цветом: подпись меняется
    else { g.fillStyle = '#83769c'; g.font = 'bold 20px monospace'; g.fillText('СНАЧАЛА', 128, 88); g.fillText('СТОЛ №' + (ST.stations + 1), 128, 114); }
    cd.tex.needsUpdate = true;
  }
}
function buyTableAt(st) {
  const cost = tableCost();
  if (st.i !== ST.stations || cost == null) { Sound.error(); toast('СНАЧАЛА КУПИТЕ СТОЛ №' + (ST.stations + 1)); return; }
  if (S.coins < cost) { Sound.error(); toast('НЕ ХВАТАЕТ ' + fmt(cost - S.coins) + ' МОНЕТ НА СТОЛ'); return; }
  buy('tables'); emit(st.x, 1.2, st.z, 14, [C.yellow, C.lime, C.white], 2, 0.08, 1); toast('СТОЛ №' + (st.i + 1) + ' КУПЛЕН!');
}
function syncStations() {
  stations.forEach((st, i) => {
    const on = i < ST.stations;
    st.card.visible = !on; st.table.userData.obj = on ? 'tables' : 'tbuy';
  });
}
function syncStaff() {
  while (helperMeshes.length < ST.helpers) helperMeshes.push(makePerson(C.lime, C.lgrey, C.plum));
  helperMeshes.forEach((p, i) => {
    const st = stations[i % ST.stations], k = (i / ST.stations) | 0;
    p.position.set(st.x - 0.9 + k * 0.9, 0, st.z - 1.15); p.rotation.y = 0; p.userData.st = st;
  });
  if (lvl('logistics') && !sellerMesh) { sellerMesh = makePerson(C.yellow, C.red, C.dgrey); sellerMesh.position.set(AK.x - 2.2, 0, 1.2); sellerMesh.rotation.y = Math.PI; }
  if (ST.dog && !dog.mesh) { dog.mesh = makeDog(); dog.x = player.x + 1; dog.z = player.z + 1; }
}

function randPen() { return { x: rnd(PEN.x1 + 1.2, PEN.x2 - 1.2), z: rnd(PEN.z1 + 1.2, PEN.z2 - 1.2) }; }
function newSheep(ready = true) {
  const p = randPen();
  const s = { x: p.x, z: p.z, tx: p.x, tz: p.z, state: 'pen', ready, golden: false, wait: rnd(0, 3), regrow: ready ? 0 : rnd(5, 40),
              ang: rnd(0, 6.28), y: 0, hop: rnd(0, 6), st: null, tab: null, keepReady: false, viaB: false, kind: 'normal', mesh: makeSheepMesh() };
  applyLook(s); sheep.push(s); return s;
}
function syncPen() {
  const lv = lvl('pen'); if (penBuilt !== penDims(lv).n + ':' + lv) buildPen(lv);
  while (sheep.length < S.owned) newSheep(true);
}
// Новая овца в стадо (покупка или награда). Награда может превысить вместимость загона: загон подстроится, купить новых нельзя, пока не расширите.
function addSheep(ready = true) {
  S.owned++;
  const s = newSheep(ready); emit(s.x, 1.2, s.z, 10, [C.white, C.yellow, C.pink], 1.4, 0.07, 1); return s;
}
const curSheepPrice = () => E.sheepPrice(S.bought);
function buySheep(count) {
  let n = 0;
  for (let i = 0; i < count; i++) {
    if (S.owned >= ST.penCap) break;
    const price = curSheepPrice(); if (S.coins < price) break;
    S.coins -= price; S.bought++; addSheep(); n++;
  }
  if (!n) { Sound.error(); toast(S.owned >= ST.penCap ? 'ЗАГОН ПОЛОН: РАСШИРЬТЕ ЗАГОН' : 'НЕ ХВАТАЕТ МОНЕТ НА ОВЦУ'); return; }
  Sound.buy(); toast(n === 1 ? 'ОВЦА КУПЛЕНА!' : 'КУПЛЕНО ОВЕЦ: ' + n); calcStats(); save(); renderPanel();
}

// ---------- частицы (клочья шерсти) ----------
const PMAX = 260;
const pInst = new THREE.InstancedMesh(UNIT, new THREE.MeshBasicMaterial({ color: 0xffffff }), PMAX);
pInst.frustumCulled = false; scene.add(pInst);
const PD = Array.from({ length: PMAX }, () => ({ life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s: 0.05, rot: 0 }));
for (let i = 0; i < PMAX; i++) pInst.setColorAt(i, new THREE.Color(0xffffff));
let pHead = 0; const _pd = new THREE.Object3D(), _pc = new THREE.Color();
function emit(x, y, z, n, colors, spd = 1.5, size = 0.05, life = 0.9) {
  for (let i = 0; i < n; i++) {
    const p = PD[pHead], idx = pHead; pHead = (pHead + 1) % PMAX;
    p.life = rnd(life * 0.6, life); p.x = x + rnd(-0.05, 0.05); p.y = y; p.z = z + rnd(-0.05, 0.05);
    p.vx = rnd(-spd, spd); p.vy = rnd(0.2, spd * 1.6); p.vz = rnd(-spd, spd); p.s = size * rnd(0.7, 1.3); p.rot = rnd(0, 3);
    pInst.setColorAt(idx, _pc.set(colors[(Math.random() * colors.length) | 0]));
  }
  pInst.instanceColor.needsUpdate = true;
}
function updateParticles(dt) {
  for (let i = 0; i < PMAX; i++) {
    const p = PD[i];
    if (p.life > 0) {
      p.life -= dt; p.vy -= 5.5 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < 0.03) { p.y = 0.03; p.vy = 0; p.vx *= 0.8; p.vz *= 0.8; }
      _pd.position.set(p.x, p.y, p.z); _pd.rotation.set(p.rot * 2, p.rot, 0); _pd.scale.setScalar(p.s * Math.min(1, p.life * 3)); _pd.updateMatrix();
    } else { _pd.position.set(0, -10, 0); _pd.scale.setScalar(0); _pd.updateMatrix(); }
    pInst.setMatrixAt(i, _pd.matrix);
  }
  pInst.instanceMatrix.needsUpdate = true;
}
const _v = new THREE.Vector3();
function floater(x, y, z, text, color = C.white) {
  _v.set(x, y, z).project(camera); if (_v.z > 1) return;
  const e = document.createElement('div'); e.className = 'fl'; e.textContent = text; e.style.color = color;
  e.style.left = ((_v.x * 0.5 + 0.5) * 100) + '%'; e.style.top = ((-_v.y * 0.5 + 0.5) * 100) + '%';
  $('fl').appendChild(e); setTimeout(() => e.remove(), 1300);
}

// ---------- ввод ----------
const keys = {}, mouse = { down: false };
let pauseOpenEarly = false;
let started = false, shopOpen = false, modalOpen = false, mailOpen = false, locked = false, FREE = false;
const SENS = 0.0022;
const active = () => started && !shopOpen && !modalOpen && !mailOpen && !pauseOpen && (locked || FREE || softResume);
let rotIdle = 0;
addEventListener('keydown', e => {
  if (!started || (e.target && e.target.tagName === 'INPUT')) return;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
  keys[e.code] = true;
  if (e.repeat) return;
  if (pauseOpen) return;
  if (mailOpen) { if (e.code === 'Escape' || e.code === 'KeyL' || e.code === 'Space') { closeMail(); softAfterEsc(e); } return; }
  if (S.phase === 'ended') return;
  if (modalOpen) { if (finOpen) { if (e.code === 'Escape') { finClose(); softAfterEsc(e); } return; } if (['Enter', 'Space', 'Escape', 'KeyL'].includes(e.code)) { closeModal(); softAfterEsc(e); } return; }
  if (shopOpen) {
    if (e.code === 'Escape' || e.code === 'KeyE' || e.code === 'Space') { closePanel(); softAfterEsc(e); } return; }
  if (e.code === 'KeyL') openMail();
  else if (e.code === 'KeyM') { Sound.toggle(); S.muted = Sound.muted; toast(Sound.muted ? 'ЗВУК ВЫКЛ' : 'ЗВУК ВКЛ'); }
  else if (e.code === 'KeyE') interact();
  else if (e.code === 'KeyF') petDog();
  else if (e.code === 'KeyN') { const on = Sound.toggleMusic(); S.musicOff = !on; toast(on ? 'МУЗЫКА ВКЛ' : 'МУЗЫКА ВЫКЛ'); }
  else if (/^Digit[1-9]$/.test(e.code) || /^Numpad[1-9]$/.test(e.code)) { const i = +e.code.slice(-1) - 1; if (i <= lvl('tool')) equipTool(i); }
  else if (e.code === 'KeyH') openHelp();
  else if (e.code === 'KeyT') skipTutorial();
  else if (e.code === 'Escape') openPause();
  else if (e.code === 'KeyG') releaseLeash();
  else if (e.code === 'Space') jump();
});
addEventListener('keyup', e => { if (e.target && e.target.tagName === 'INPUT') return; keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; mouse.down = false; });
addEventListener('mousemove', e => {
  if (!locked || !active()) return;
  if (performance.now() - lockAt < 120) return;                      // первые мс после захвата Chrome даёт «скачок» movementX
  const mx = clamp(e.movementX, -140, 140), my = clamp(e.movementY, -140, 140);
  const sens = SENS * (S.sens || 1); player.yaw -= mx * sens; player.pitch = clamp(player.pitch - my * sens, -1.35, 1.35); tutLook += (Math.abs(mx) + Math.abs(my)) * sens;
});
addEventListener('mousedown', e => {
  if (e.button !== 0) return;
  if (softResume && !locked && started && !e.target.closest('#hud')) { relock(); return; }     // первый клик после Esc только возвращает управление
  mouse.down = true;
  if (active() && hov && hov.click && !aimed) openObject(hov.id);     // «тап» по объекту
});
addEventListener('mouseup', e => { if (e.button === 0) mouse.down = false; });
addEventListener('wheel', e => { if (active()) rotateFocus(Math.sign(e.deltaY) * 0.45 * ST.tabRot); }, { passive: true });
document.addEventListener('contextmenu', e => e.preventDefault());
function relock() { try { if (performance.now() < escGuard) return; if (started && !shopOpen && !modalOpen && !mailOpen && !pauseOpen && document.pointerLockElement !== cv) { const r = cv.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } } catch (e) {} }
// Esc не считается браузером «действием пользователя», поэтому захват мыши после закрытия окна через Esc не возвращается сам.
// Вместо большой плашки показываем маленькую подсказку; клик по сцене возвращает управление.
let softResume = false, escGuard = 0, lockAt = 0;
function softAfterEsc(e) {
  if (e.code !== 'Escape') return;
  escGuard = performance.now() + 600;       // Esc закрыл окно: не просим захват сразу и не открываем паузу от «эха» Esc
  softResume = true; syncLockHint();
  setTimeout(() => { if (locked) softResume = false; syncLockHint(); }, 250);
}
document.addEventListener('pointerlockchange', () => {
  const was = locked; locked = document.pointerLockElement === cv; if (locked) { softResume = false; lockAt = performance.now(); }
  if (was && !locked && started && !shopOpen && !modalOpen && !mailOpen && !FREE && !pauseOpen && performance.now() >= escGuard) openPause();      // Esc в игре: меню паузы
  syncLockHint();
});
function syncLockHint() {
  const idle = !started || locked || FREE || shopOpen || modalOpen || mailOpen || pauseOpen;
  $('lockhint').classList.toggle('hidden', idle || softResume);
  $('softhint').classList.toggle('hidden', idle || !softResume);
}
$('lockhint').addEventListener('mousedown', e => { e.stopPropagation(); relock(); });

// ---------- прыжок ----------
function jump() {
  if (!active()) return;
  if (player.onGround) { player.vy = Math.sqrt(2 * GRAV * ST.jump); player.onGround = false; Sound.jump(); }
}
function floorAt(x, z, y) {
  let f = 0;
  for (const c of colliders) if (x > c.x1 && x < c.x2 && z > c.z1 && z < c.z2 && c.h <= y + 0.35 && c.h > f) f = c.h;
  return f;
}

// ---------- действия ----------
let inFinal = false;
const AK_R = 4.2;
// что будет принято прямо сейчас: ваш мешок (если fromBag) + склад помощников
function pendingBatch(fromBag = true) { const b = E.emptyBatch(); E.addBatch(b, S.hst); if (fromBag) E.addBatch(b, S.bag); return b; }
function pendingResult(fromBag = true) { const b = pendingBatch(fromBag); return Object.assign({ batch: b }, E.acceptBatch(b, { priceLevel: ST.priceLevel, dog: ST.dogMul, auto: ST.autoMul })); }
// Приёмка: монеты и масса начисляются одним действием из одной и той же партии
function acceptWool(fromBag = true) {
  const b = pendingBatch(fromBag); if (b.vol <= 1e-9 && b.grams <= 0 && b.mu <= 0) return false;
  const r = E.acceptBatch(b, { priceLevel: ST.priceLevel, dog: ST.dogMul, auto: ST.autoMul });
  const mc = devMul('coins'), mm = devMul('mass');           // множители меню разработчика (×1 у игроков)
  if (mc !== 1 || mm !== 1) { r.coins = Math.floor(r.coins * mc); r.grams *= mm; devMark(); }
  S.coins += r.coins; S.delivered += r.grams; S.stat.deliveries = (S.stat.deliveries || 0) + 1;
  if (fromBag) S.bag = E.emptyBatch(); S.hst = E.emptyBatch();
  salesLog.push({ t: gclock, c: r.coins }); qTrack('sell', r.coins); qTrack('mass', r.grams / 1e6); if (S.tutorial) S.tutorial.sold = true;
  floater(AK.x, 2.4, AK.z + 0.4, '+' + fmt(r.coins) + ' · ' + E.fmtMass(r.grams), C.yellow);
  emit(AK.x, 1.5, 3.4, 12, [C.yellow, C.orange], 2, 0.07, 0.9); Sound.coin();
  checkLetters(); checkPlan(); checkAch(); save();
  return true;
}
// производственный план: 100 000 т; дверь №7 открывается один раз
function useDoor7() {
  if (!S.flags.doorOpen) { Sound.error(); toast('ДОСТУП ПОСЛЕ ВЫПОЛНЕНИЯ ПРОИЗВОДСТВЕННОГО ПЛАНА'); return; }
  if (typeof enterFinal === 'function') enterFinal();
}
function checkPlan() {
  if (S.delivered >= E.GOAL_G && !S.flags.doorOpen) {
    S.flags.doorOpen = true; Sound.win(); toast('ПЛАН ВЫПОЛНЕН: ДВЕРЬ №7 ОТКРЫТА'); syncDoor();
    emit(AK.x + 1.7, 2.4, 3.2, 26, [C.lime, C.white, C.yellow], 2.4, 0.09, 1.6);
  }
}
function freeStation(nearX, nearZ) {
  let best = null, bd = 1e9;
  for (let i = 0; i < ST.stations; i++) {
    const st = stations[i]; if (st.sheep || st.incoming) continue;
    const d = nearX === undefined ? i : dist2(nearX, nearZ, st.x, st.z);
    if (d < bd) { bd = d; best = st; }
  }
  return best;
}
// Состояния стола: free (свободен), reserved (к нему идёт овца), busy (на нём овца). Один стол: не больше одной овцы.
const stationState = st => st.sheep ? 'busy' : st.incoming ? 'reserved' : 'free';
function sendToStation(sh, st) {
  if (stationState(st) !== 'free') return false;           // защита от двойного назначения
  sh.state = 'walk'; sh.st = st; sh.tab = st; sh.viaB = false; st.incoming = sh; return true;
}
function releaseReservation(st) { st.incoming = null; }       // снять резерв (овца не дошла или назначение отменено)
function blockedStationNear(x, z) {                           // ближайший недоступный стол рядом с игроком
  let best = null, bd = 3.6;
  for (let i = 0; i < ST.stations; i++) { const st = stations[i], d = dist2(x, z, st.x, st.z); if (stationState(st) !== 'free' && d < bd) { bd = d; best = st; } }
  return best;
}
// Автоматическая подача (пёс, конвейер). Золотую овцу — только если столов ≥ 2 и ни один стол ещё не занят/зарезервирован золотой:
// под золото максимум один стол, обычное производство не блокируется. Вручную игрок может поставить золотую на любой свободный стол.
const goldOnTables = () => stations.some(st => (st.sheep && st.sheep.golden) || (st.incoming && st.incoming.golden));
const autoGoldOk = () => ST.stations >= 2 && !goldOnTables();
function fetchToStation(preferGold) {
  const st = freeStation(); if (!st) return false;
  let ready = sheep.filter(s => s.state === 'pen' && s.ready); if (!autoGoldOk()) ready = ready.filter(s => !s.golden); if (!ready.length) return false;
  if (preferGold) { const g = ready.filter(s => s.golden); if (g.length) ready = g; }
  sendToStation(ready[(Math.random() * ready.length) | 0], st); return true;
}
// Появление золотой шерсти: звук, свечение, частицы; пёс лает. Сообщение не чаще раза в 20 с.
let goldToastT = -1e9;
function goldAppear(sh) {
  applyLook(sh); emit(sh.x, 1, sh.z, 16, [C.yellow, C.white, C.orange], 1.6, 0.07, 1.1);
  if (gclock - goldToastT > 20) { goldToastT = gclock; Sound.gold(); toast('ЗОЛОТАЯ ОВЦА В ЗАГОНЕ! ТОЛЬКО РУЧНАЯ СТРИЖКА'); if (ST.dog && dog.mesh) { floater(dog.x, 1.4, dog.z, 'ГАВ!', C.yellow); Sound.bark(); } }
}
// Первая золотая — гарантированно, один раз на прохождение, после письма «Золотая овца» (флаг в сохранении)
function guaranteeGold() {
  const c = sheep.filter(s => s.state === 'pen' && s.ready && !s.golden); if (!c.length) return;
  const sh = c[(Math.random() * c.length) | 0]; sh.golden = true; S.flags.goldFirst = true; goldToastT = -1e9; goldAppear(sh); save();
}
function releaseLeash() {
  if (!leash.length) return;
  leash.forEach(s => { s.state = 'leave'; const p = randPen(); s.tx = p.x; s.tz = p.z; s.keepReady = true; });
  leash.length = 0; toast('ОВЦЫ ОТПУЩЕНЫ');
}
function petDog() {
  if (!ST.dog) return;
  if (dist2(player.x, player.z, dog.x, dog.z) > 3.2) { toast(dogName().toUpperCase() + ' СЛИШКОМ ДАЛЕКО'); return; }
  S.happy = Math.min(100, S.happy + 35); qTrack('pet'); statInc('pets');
  emit(dog.x, 1.0, dog.z, 8, [C.pink, C.red], 1.2, 0.08, 1.1);
  floater(dog.x, 1.4, dog.z, 'ГАВ!', C.pink); Sound.pet();
}
// Какую овцу взять: ту, на которую смотрит прицел (до 3,4 м, угол до ~23°), золотая в приоритете; иначе ближайшая в 2,6 м.
function nearestReady() {
  const cp = Math.cos(player.pitch), fx = -Math.sin(player.yaw) * cp, fy = Math.sin(player.pitch), fz = -Math.cos(player.yaw) * cp, ey = 1.62 + player.y;
  let aim = null, bs = 1e9, near = null, nd = 2.6;
  for (const s of sheep) {
    if (s.state !== 'pen' || !s.ready) continue;
    const vx = s.x - player.x, vy = 0.8 - ey, vz = s.z - player.z, d = Math.hypot(vx, vy, vz), hd = Math.hypot(vx, vz);
    if (hd < nd) { nd = hd; near = s; }
    if (d < 3.4) { const ang = Math.acos(clamp((vx * fx + vy * fy + vz * fz) / d, -1, 1)), sc = ang - (s.golden ? 0.08 : 0); if (ang < 0.4 && sc < bs) { bs = sc; aim = s; } }
  }
  return aim || near;
}
// объект в центре экрана (луч взгляда): верстак, мешок, будка, ящик и т.д.
const rcast = new THREE.Raycaster(); rcast.far = 4.6; const CENTER = new THREE.Vector2(0, 0);
let hov = null;
function hoverObject() {
  rcast.setFromCamera(CENTER, camera);
  const hits = rcast.intersectObjects(OBJ_ROOTS, true); if (!hits.length) return null;
  let o = hits[0].object; while (o && !(o.userData && o.userData.obj)) o = o.parent;
  return o ? { id: o.userData.obj, click: o.userData.click !== false, si: o.userData.si } : null;
}
const tabName = id => (SHOP_TABS.find(t => t.id === id) || {}).n || '';
const F_NAMES = { f_machine: 'ВЯЗАЛЬНАЯ МАШИНА', f_term: 'ТЕРМИНАЛ', f_desk: 'ПИСЬМЕННЫЙ СТОЛ', f_switch: 'РУБИЛЬНИК', f_exit: 'ВЫХОД НА ФЕРМУ' };
function objName(id) {
  if (F_NAMES[id]) return F_NAMES[id];
  if (id === 'mail') return 'ПОЧТОВЫЙ ЯЩИК';
  if (id === 'door7') return 'ДВЕРЬ №7';
  if (id === 'bench') return 'МАГАЗИН УЛУЧШЕНИЙ';
  if (SHOP_ENTRY[id]) return 'МАГАЗИН: ' + tabName(SHOP_ENTRY[id]);
  return PANELS[id].title;
}
const objExtra = id => id === 'mail' ? (unread() ? ` (НОВЫХ: ${unread()})` : '') : id === 'door7' ? (S.flags.doorOpen ? ': ВОЙТИ' : ': ЗАКРЫТО, ' + planText()) : '';
const planText = () => E.fmtMass(S.delivered) + ' / 100 000 т';
function openObject(id) { if (F_NAMES[id]) finInteract(id); else if (id === 'mail') openMail(); else if (id === 'door7') useDoor7(); else openPanel(id); }
function context() {
  const { x, z } = player;
  if (S.phase === 'ended') return null;
  const placeable = leash.length && (() => { const st = freeStation(x, z); return st && dist2(x, z, st.x, st.z) < 3.6 ? st : null; })();
  const blockedHint = leash.length && !placeable ? blockedStationNear(x, z) : null;
  if (hov && hov.id === 'tbuy' && stations[hov.si]) {
    const st = stations[hov.si], cost = tableCost(), next = st.i === ST.stations;
    return { label: next ? `[E] КУПИТЬ СТОЛ №${st.i + 1} · ${fmt(cost)} МОН.` + (S.coins < cost ? ` (НЕ ХВАТАЕТ ${fmt(cost - S.coins)})` : '') : `СТОЛ №${st.i + 1} В РЕЗЕРВЕ: СНАЧАЛА СТОЛ №${ST.stations + 1}`, noKey: true, act: () => buyTableAt(st) };
  }
  if (hov && !(hov.id === 'tables' && (placeable || blockedHint))) {
    const extra = objExtra(hov.id);
    return { label: '[E' + (hov.click ? ' / ЛКМ' : '') + '] ' + objName(hov.id) + extra, noKey: true, act: () => openObject(hov.id) };
  }
  if (!inFinal && dist2(x, z, AK.x, AK.z) < AK_R) {
    const pr = pendingResult();
    return { label: pr.batch.vol > 0 ? `СДАТЬ ШЕРСТЬ НА АК45 (+${fmt(pr.coins)} МОН. · ${E.fmtMass(pr.grams)})` : 'НЕЧЕГО СДАВАТЬ', act: () => { if (!acceptWool()) { Sound.error(); toast('МЕШОК ПУСТ'); } } };
  }
  if (placeable) return { label: leash[0].golden ? 'ПОСТАВИТЬ ЗОЛОТУЮ ОВЦУ НА СТОЛ · ТОЛЬКО РУЧНАЯ СТРИЖКА' : 'ПОСТАВИТЬ ОВЦУ НА СТОЛ', act: () => { if (sendToStation(leash[0], placeable)) { leash.shift(); Sound.place(); } else { Sound.error(); toast('СТОЛ УЖЕ ЗАНЯТ'); } } };
  const blocked = leash.length ? blockedStationNear(x, z) : null;
  if (blocked) { const rs = stationState(blocked) === 'reserved'; return { label: rs ? `СТОЛ №${blocked.i + 1} ЗАРЕЗЕРВИРОВАН: К НЕМУ УЖЕ ИДЁТ ОВЦА` : `СТОЛ №${blocked.i + 1} ЗАНЯТ: НА НЁМ ОВЦА`, noKey: true, act: () => { Sound.error(); toast(rs ? 'К СТОЛУ УЖЕ ИДЁТ ОВЦА, ВОЗЬМИТЕ ДРУГОЙ' : 'НА СТОЛЕ УЖЕ ЕСТЬ ОВЦА'); } }; }
  if (leash.length < ST.leash) {
    const sh = nearestReady();
    if (sh) return { label: (sh.golden ? 'ВЗЯТЬ ЗОЛОТУЮ ОВЦУ' : 'ВЗЯТЬ ОВЦУ') + ` (${leash.length + 1}/${ST.leash})` + (sh.golden ? ' · ТОЛЬКО РУЧНАЯ СТРИЖКА' : ''), sh, act: () => { sh.state = 'leash'; leash.push(sh); Sound.grab(); floater(sh.x, 1.5, sh.z, 'БЭ!', C.white); } };
  }
  if (aimStation && aimStation.vox && aimStation.vox.golden) return { label: 'ЗОЛОТАЯ ОВЦА: ТОЛЬКО РУЧНАЯ СТРИЖКА (ДЕРЖИТЕ ЛКМ)', noKey: true, act: () => {} };
  return null;
}
function interact() { const c = context(); if (c) c.act(); }
// какой стол «в фокусе»: ближайший по направлению взгляда
function focusStation() {
  const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
  let best = null, bs = 0.5;
  for (let i = 0; i < ST.stations; i++) {
    const st = stations[i]; if (!st.vox) continue;
    const dx = st.x - player.x, dz = st.z - player.z, d = Math.hypot(dx, dz); if (d > 4.5) continue;
    const sc = (dx * fx + dz * fz) / (d || 1) - d * 0.03; if (sc > bs) { bs = sc; best = st; }
  }
  return best;
}
function rotateFocus(amount) { const st = focusStation(); if (st) { st.vox.g.rotation.y += amount; rotIdle = 0; } }

// ---------- стрижка ----------
function comboMult() { return 1 + (ST.comboMax - 1) * Math.min(1, combo.n / 30); }
const _cd = new THREE.Vector3();
function cutCube(v, i, by, st) {
  v.hp[i] = 0; v.alive--; v.by[i] = by; setCube(v, i);
  const h = E.harvest(1 / v.N, lvl('weight'), v.golden);
  _cd.set(v.pts[i].x, v.pts[i].y, v.pts[i].z); v.g.updateMatrixWorld(true); v.g.localToWorld(_cd);
  const cols = v.golden ? [C.yellow, C.orange, C.white] : [C.white, C.lgrey, C.white];
  if (by === 1) {
    combo.n += WOOL_TOTAL / v.N; combo.t = ST.comboWin; v.manual++; if (S.q) qTrack('combo', comboMult()); statMax('comboMax', comboMult());
    S.bag.vol += h.vol; S.bag.grams += h.grams; S.bag.mu += h.mu * comboMult();      // серия увеличивает только монеты, не массу
    emit(_cd.x, _cd.y, _cd.z, 3, cols, 1.6, 0.07, 1.0);
    if (Math.floor(combo.n / 10) !== Math.floor((combo.n - WOOL_TOTAL / v.N) / 10)) floater(_cd.x, _cd.y + 0.2, _cd.z, '×' + comboMult().toFixed(1), C.orange);
  } else {
    S.hst.vol += h.vol; S.hst.grams += h.grams; S.hst.mu += h.mu; emit(_cd.x, _cd.y, _cd.z, 1, cols, 1, 0.06, 0.7);
  }
}
let aimed = false, aimStation = null;
const _dir = new THREE.Vector3();
function manualShear(dt) {
  aimed = false; aimStation = null;
  camera.getWorldDirection(_dir);
  let best = null;
  for (let i = 0; i < ST.stations; i++) {
    const st = stations[i], v = st.vox; if (!v) continue;
    const h = rayVox(v, camera.position.x, camera.position.y, camera.position.z, _dir.x, _dir.y, _dir.z);
    if (h && (!best || h.t < best.h.t)) best = { st, v, h };
  }
  if (!best) return false;
  aimed = true; aimStation = best.st;
  if (!mouse.down) return true;
  const { v, h, st } = best;
  const ax = ST.rx, ay = ST.ry; let cut = false, blocked = false, tmin = 1e9;
  // область захвата: эллипс размером с инструмент вокруг луча взгляда
  for (let i = 0; i < v.N; i++) {
    v.ts[i] = -1; if (v.hp[i] <= 0) continue;
    const p = v.pts[i], vx = p.x - h.ox, vy = p.y - h.oy, vz = p.z - h.oz;
    const t = vx * h.dx + vy * h.dy + vz * h.dz; if (t <= 0) continue;
    const qx = vx - t * h.dx, qy = vy - t * h.dy, qz = vz - t * h.dz;
    const px = (qx * h.rx + qy * h.ry + qz * h.rz) / ax, py = (qx * h.ux + qy * h.uy + qz * h.uz) / ay;
    if (px * px + py * py > 1) continue;
    v.ts[i] = t; if (t < tmin) tmin = t;
  }
  const tmax = tmin + 0.15, tskin = h.ts === null ? 1e9 : h.ts + 0.05;
  for (let i = 0; i < v.N; i++) {
    const t = v.ts[i]; if (t < 0 || t > tmax || t > tskin) continue;
    if (S.bag.vol >= ST.cap) { blocked = true; continue; }
    cut = true; v.hp[i] -= ST.speed * dt; setCube(v, i);
    if (v.hp[i] <= 0) {
      cutCube(v, i, 1, st);
      if (timers.snip <= 0) { Sound.snip(combo.n); timers.snip = 0.05; }
      if (v.golden) Sound.gold();
    }
  }
  if (cut) toolKick = 1;
  if (blocked && !cut && timers.hint <= 0) { timers.hint = 2; toast('МЕШОК ПОЛОН: СДАЙТЕ ШЕРСТЬ НА АК45!'); Sound.error(); }
  return true;
}
function autoShear(dt) {
  let budget = ST.helpers * ST.helperUnits * CFG.CELL_HP * 0.6 * dt;       // ед. объёма/с → «здоровье» клеток (овца = CELL_HP·36·0,6)
  for (let k = 0; k < ST.stations && budget > 0; k++) {
    const st = stations[k], v = st.vox; if (!v || v.golden) continue;          // золотую стрижёт только игрок вручную
    while (v.ptr < v.order.length && budget > 0) {
      const i = v.order[v.ptr];
      if (v.hp[i] <= 0) { v.ptr++; continue; }
      const take = Math.min(budget, v.hp[i]); v.hp[i] -= take; budget -= take; st.work = 0.2; setCube(v, i);
      if (v.hp[i] <= 0.00001) { v.hp[i] = 0.0001; cutCube(v, i, 2, st); v.ptr++; }
    }
  }
}
function finishSheep(st) {
  const sh = st.sheep, v = st.vox;
  // остаток (≤ 4%, у роботизированного стола ≤ 12%) не пропадает: «срезается сам» и идёт туда же, куда шла стрижка этой овцы
  const manualMost = v.manual * 2 >= v.N - (v.alive || 0);
  if (v.hp) for (let i = 0; i < v.N; i++) if (v.hp[i] > 0) {
    const h = E.harvest(1 / v.N, lvl('weight'), v.golden), b = manualMost ? S.bag : S.hst;
    b.vol += h.vol; b.grams += h.grams; b.mu += h.mu; v.hp[i] = 0;
  }
  scene.remove(v.g); if (v.inst.dispose) v.inst.dispose();
  v.g.traverse(o => { if (o.geometry && o.geometry.userData && o.geometry.userData.own) o.geometry.dispose(); });   // без этого геометрия копилась на каждой стрижке
  st.sheep = null; st.vox = null;
  sh.mesh.visible = true; sh.state = 'leave'; const p = randPen(); sh.tx = p.x; sh.tz = p.z; sh.ready = false; sh.keepReady = false;
  const wasGold = sh.golden; sh.golden = false; applyLook(sh);
  S.sheared++; shearLog.push(gclock); Sound.bleat();
  const cleanShear = v.manual >= v.N * 0.86;
  qTrack('shear'); if (wasGold) qTrack('gold');
  if (manualMost) { qTrack('clean', cleanShear); S.stat.cleanRun = cleanShear ? (S.stat.cleanRun || 0) + 1 : 0; statMax('cleanBest', S.stat.cleanRun); }   // серия чистых — только стрижки игрока: стол подмастерья её не обнуляет
  if (wasGold) statInc('gold'); checkAch();
  emit(st.x, 1.6, st.z, 14, [C.white, C.pink], 2, 0.08, 1);
  if (cleanShear) {
    const bonus = E.cleanBonus();
    S.hst.mu += bonus; shake = 1; Sound.done();         // бонус за чистую стрижку: только монеты, без массы и объёма
    floater(st.x, 2.3, st.z + 0.5, 'ЧИСТО! +' + fmt(bonus / E.VOL * E.valueOf('price', ST.priceLevel) * ST.dogMul * ST.autoMul), C.lime);
    emit(st.x, 1.8, st.z, 22, [C.lime, C.yellow, C.white], 3, 0.09, 1.2);
  }
}
let shake = 0, toolKick = 0;
// столы 2+ уровня: подсветка последней шерсти; 3+: авто-поворот к непостриженной стороне
const _gc = new THREE.Color(0xff9a3c), _tc = new THREE.Color();
function updateTables(dt, now) {
  for (const st of stations) {
    const v = st.vox; if (!v) continue;
    const left = v.alive / v.N;
    if (ST.tier >= 2) {
      const want = left <= 0.18 && left > 0;
      if (want || v.glow) {
        const on = want && Math.sin(now / 140) > 0, arr = v.inst.instanceColor.array;
        for (let i = 0; i < v.N; i++) {
          if (v.hp[i] <= 0) continue;
          const j = i * 3; if (on) { arr[j] = _gc.r; arr[j + 1] = _gc.g; arr[j + 2] = _gc.b; } else { arr[j] = v.col0[j]; arr[j + 1] = v.col0[j + 1]; arr[j + 2] = v.col0[j + 2]; }
        }
        v.inst.instanceColor.needsUpdate = true; v.glow = want;
      }
    }
    if (ST.tier >= 3 && rotIdle > 0.8 && v.alive > 0 && !(st === focusStation() && (keys.KeyZ || keys.KeyX))) {
      v.centT -= dt;
      if (v.centT <= 0 || !v.cent) {
        v.centT = 0.3; let cx = 0, cz = 0, n = 0;
        if (v.hp) for (let i = 0; i < v.N; i++) if (v.hp[i] > 0) { cx += v.pts[i].x; cz += v.pts[i].z; n++; }
        v.cent = n ? { x: cx / n, z: cz / n } : null;
      }
      if (v.cent && Math.hypot(v.cent.x, v.cent.z) > 0.06) {
        const a = Math.atan2(v.cent.z, v.cent.x), ap = Math.atan2(player.z - st.z, player.x - st.x);
        v.g.rotation.y = angStep(v.g.rotation.y, a - ap, dt * (ST.tier >= 4 ? 2.0 : 1.1));
      }
    }
  }
}

// ---------- задания: сюжетные, побочные, чемпионат ----------
const QMAP = {}; QUESTS.forEach(q => QMAP[q.id] = q);
let gclock = 0, qTimer = 0;                                         // игровое время (с), таймер проверки новых заданий
const salesLog = [], shearLog = [];
function pruneLogs() { const lim = gclock - 600; while (salesLog.length && salesLog[0].t < lim) salesLog.shift(); while (shearLog.length && shearLog[0] < lim) shearLog.shift(); }
// текущий доход (монет/с) и темп стрижки (овец/мин) за последние 10 минут: по ним масштабируются цели и награды
function incomeRate() { pruneLogs(); if (salesLog.length < 2) return 0; return salesLog.reduce((a, e) => a + e.c, 0) / Math.max(60, gclock - salesLog[0].t); }
function ratePerMin() { pruneLogs(); if (shearLog.length < 3) return 1.2; return clamp(shearLog.length / Math.max(60, gclock - shearLog[0]) * 60, 0.6, 30); }
const needOf = s => typeof s.n === 'function' ? s.n() : s.n;
// повторяемое задание не легче предыдущего: цель растёт после каждого выполнения, время сжимается (до 60%)
const QSTEP = { shear: v => v + 1, clean: v => v + 1, combo: v => +(v + 0.1).toFixed(1), sell: v => Math.round(v * 1.08) };
const QCAP = { shear: () => 40, clean: () => 8, combo: () => Math.max(1.3, +(ST.comboMax * 0.95).toFixed(1)), sell: () => Infinity };
function needFor(q) {
  return q.stages.map((s, i) => {
    let n = needOf(s); const last = q.repeat && S.q.last[q.id] ? S.q.last[q.id][i] : null;
    if (last != null && QSTEP[s.t]) n = Math.max(n, last, Math.min(QCAP[s.t](), QSTEP[s.t](last)));
    return n;
  });
}
function timeFor(q) { const k = q.repeat ? Math.max(0.6, Math.pow(0.94, S.q.tier[q.id] || 0)) : 1; return q.stages.map(s => s.time ? Math.round(s.time * k) : 0); }
function qUnlocked(q) {
  const u = q.unlock || {};
  return !(u.after && !u.after.every(id => S.q.done[id])) && !(u.sheared && S.sheared < u.sheared) && !(u.dog && lvl('dog') < u.dog) && !(u.tool != null && lvl('tool') < u.tool)
    && !(u.room && E.valueOf('pen', E.maxLevel('pen')) - S.owned < u.room);           // «+N овец» не предлагать, если даже полный загон их не вместит
}
function qAvailable(q) {
  if (S.q.active[q.id] || S.q.offered[q.id]) return false;
  if (S.q.done[q.id] && !q.repeat) return false;
  return !(S.q.cd[q.id] > 0);
}
function offerQuest(q) {
  S.q.since = 0; S.q.offered[q.id] = true; delete S.q.seen[q.id]; S.q.inbox.unshift({ k: 'offer', id: q.id }); S.q.inbox.length = Math.min(S.q.inbox.length, 40);
  mailNotice((q.kind === 'champ' ? 'Чемпионат: ' : 'Новое задание: ') + q.title); Sound.ding();
}
// Спокойный темп (медитативная игра): после любого предложенного задания следующее сюжетное приходит не раньше, чем через
// QUEST_GAP_STORY секунд игры, побочное и чемпионат не раньше QUEST_GAP_SIDE; одновременно ждут ответа не больше двух побочных.
const QUEST_GAP_STORY = 120, QUEST_GAP_SIDE = 900, SIDE_PENDING_MAX = 2, QUEST_IDLE_STORY = 20;
// Если у игрока нет ни принятого, ни ожидающего сюжетного задания, следующее приходит через QUEST_IDLE_STORY секунд, а не через полные
// две минуты: иначе после быстрого выполнения игрок минуты сидит без цели и не понимает, что делать.
const storyBusy = () => Object.keys(S.q.active).some(id => QMAP[id].kind === 'story') || Object.keys(S.q.offered).some(id => QMAP[id].kind === 'story');
function checkQuests() {
  const side = Object.keys(S.q.offered).filter(id => QMAP[id].kind === 'side').length;
  for (const q of QUESTS) {
    if (q.kind === 'side' && side >= SIDE_PENDING_MAX) continue;
    if (S.q.since < (q.kind === 'story' ? (S.q.free >= QUEST_IDLE_STORY ? 0 : QUEST_GAP_STORY) : QUEST_GAP_SIDE)) continue;
    if (qAvailable(q) && qUnlocked(q)) { offerQuest(q); return; }       // не больше одного предложения за раз
  }
}
// Задание считает с нуля то, что сделано после его принятия: счётчики (sheared, goldTotal, deliveries, mass) — разница с моментом
// начала этапа (a.b), cleanRun — чистые стрижки подряд, как событие clean. По факту остаются только владение: own (овец в стаде) и buy (уровень).
const QSTATE = { own: () => S.owned, sheared: () => S.sheared, goldTotal: () => S.stat.gold || 0, deliveries: () => S.stat.deliveries || 0, mass: () => S.delivered / 1e6 };
const QDELTA = { sheared: 1, goldTotal: 1, deliveries: 1, mass: 1 };
const qState = st => st.t === 'buy' ? lvl(st.id) : QSTATE[st.t] ? QSTATE[st.t]() : null;
const qProg = (a, st) => { const v = qState(st); return v == null ? null : QDELTA[st.t] ? Math.max(0, v - (a.b || 0)) : v; };   // старое сохранение без a.b считает по-старому, от нуля игры
function startStage(id) { const a = S.q.active[id], st = QMAP[id].stages[a.stage], v = qState(st); a.b = QDELTA[st.t] && v != null ? v : 0; a.p = QDELTA[st.t] ? 0 : v == null ? 0 : v; a.t = 0; }
function acceptQuest(id) {
  const q = QMAP[id]; if (!q || !S.q.offered[id]) return;
  if (!q.stages.length) { delete S.q.offered[id]; completeQuest(q); return; }         // информационное письмо: «принять» = прочитать
  if (Object.keys(S.q.active).length >= 3) { toast('УЖЕ 3 АКТИВНЫХ ЗАДАНИЯ: ВЫПОЛНИТЕ ИЛИ ДОЖДИТЕСЬ'); Sound.error(); return; }
  S.q.active[id] = { stage: 0, p: 0, t: 0, need: needFor(q), tm: timeFor(q) };
  delete S.q.offered[id]; startStage(id); toast('ЗАДАНИЕ ПРИНЯТО: ' + q.title.toUpperCase()); Sound.place(); save();
}
function qTrack(type, val = 1) {
  for (const id in S.q.active) {
    const a = S.q.active[id], st = QMAP[id].stages[a.stage]; if (!st || (st.t !== type && !(type === 'clean' && st.t === 'cleanRun'))) continue;
    if (type === 'combo') a.p = Math.max(a.p, val); else if (type === 'clean') a.p = val ? a.p + 1 : 0; else a.p += val;   // cleanRun идёт той же веткой: подряд с момента принятия
  }
}
function failQuest(id) {
  const q = QMAP[id]; delete S.q.active[id];
  toast('НЕ УСПЕЛИ: ' + q.title.toUpperCase() + '. НИЧЕГО НЕ ПОТЕРЯНО, ПОПРОБУЙТЕ СНОВА');
  if (q.repeat) S.q.cd[id] = Math.round(q.repeat.cooldown * (q.kind === 'champ' ? 0.1 : 0.4));          // после неудачи повтор быстрее
  else { S.q.offered[id] = true; S.q.inbox.unshift({ k: 'offer', id }); }                              // сюжетное: предлагается заново сразу
  Sound.error();
}
// части награды: {ic, text}. final = true считает монеты по текущему доходу (так же, как при выдаче)
function questCoins(q) { const r = q.reward || {}; return r.coins || 0; }       // награда фиксированная (TASK: награда не зависит от дохода)
function rewardParts(q) {
  const r = q.reward || {}, parts = [], c = questCoins(q);
  if (c) parts.push({ ic: 'coin', text: '+' + fmt(c) + ' монет' });
  return parts;
}
let mailPopT = null;
// всплывающее напоминание «проверьте почту» (кнопка «ПОЧТА» в панели при захваченной мыши недоступна для клика, поэтому клавиша L)
function mailNotice(text) {
  const el = $('mailpop'); $('mailpop-t').textContent = text; el.classList.remove('hidden'); stackTop();
  clearTimeout(mailPopT); mailPopT = setTimeout(() => el.classList.add('hidden'), 9000);
}
function showReward(q, parts) {
  const box = $('reward'), el = document.createElement('div'); el.className = 'rw';
  el.innerHTML = `<div class="rt">ЗАДАНИЕ ВЫПОЛНЕНО</div><div class="rq">${q.title}</div>` + parts.map(p => `<div class="rl"><img src="${iconURL(p.ic)}"><span>${p.text.toUpperCase()}</span></div>`).join('');
  box.appendChild(el); setTimeout(() => el.remove(), 6900);
  const hc = $('h-coins').parentElement; hc.classList.remove('gain'); void hc.offsetWidth; hc.classList.add('gain'); setTimeout(() => hc.classList.remove('gain'), 1600);
}
function completeQuest(q, need) {
  S.q.done[q.id] = (S.q.done[q.id] || 0) + 1;
  if (q.repeat && need) { S.q.last[q.id] = need; S.q.tier[q.id] = (S.q.tier[q.id] || 0) + 1; }
  const r = q.reward || {}, parts = rewardParts(q), plain = [];
  if (r.coins) { const mc = devMul('coins'), qc = Math.floor(questCoins(q) * mc); if (mc !== 1) devMark(); S.coins += qc; plain.push(fmt(qc) + ' монет'); }
  if (q.repeat) { S.q.cd[q.id] = q.repeat.cooldown; if (q.repeat.seasonal) S.q.season++; }
  S.q.inbox.unshift({ k: 'done', id: q.id, reward: plain.join(' и '), season: S.q.season, new: true });
  S.q.inbox.length = Math.min(S.q.inbox.length, 40);
  if (q.stages.length && parts.length) showReward(q, parts); else toast((q.stages.length ? 'ЗАДАНИЕ ВЫПОЛНЕНО: ' : 'ПРОЧИТАНО: ') + q.title.toUpperCase());
  Sound.win(); emit(6.4, 2.0, 2.9, 16, [C.yellow, C.lime, C.white], 1.8, 0.08, 1.3);
  save();
}
function tickQuests(dt) {
  gclock += dt; S.q.since += dt; S.q.free = storyBusy() ? 0 : (S.q.free || 0) + dt;
  for (const id in S.q.cd) { S.q.cd[id] -= dt; if (S.q.cd[id] <= 0) delete S.q.cd[id]; }
  for (const id of Object.keys(S.q.active)) {
    const a = S.q.active[id], q = QMAP[id], st = q.stages[a.stage]; if (!st) continue;
    { const v = qProg(a, st); if (v != null) a.p = v; }
    a.t += dt;
    if (a.p >= a.need[a.stage] - 1e-9) {
      a.stage++;
      if (a.stage >= q.stages.length) { delete S.q.active[id]; completeQuest(q, a.need); }
      else { startStage(id); toast('РАУНД ПРОЙДЕН! ДАЛЬШЕ: ' + (q.stages[a.stage].name || '').toUpperCase()); Sound.done(); }
    } else if (a.tm[a.stage] && a.t > a.tm[a.stage]) failQuest(id);
  }
  qTimer -= dt; if (qTimer <= 0) { qTimer = 1; checkQuests(); checkLetters(); }
}
const qFill = (q, a) => {
  const need = a ? a.need : needFor(q), tms = a ? a.tm : timeFor(q), s0 = tms.find(t => t);
  return q.offer.replace('{n}', q.stages[0] ? (q.stages[0].t === 'combo' ? '×' + need[0] : q.stages[0].t === 'sell' ? fmt(need[0], true) : need[0]) : '').replace('{t}', s0 ? Math.round(s0 / 60) : '').replace('{season}', (S.q.season || 0) + 1);
};
function fmtProg(st, p, need) { return st.t === 'combo' ? `×${p.toFixed(1)} / ×${need}` : st.t === 'sell' ? `${fmt(p)} / ${fmt(need, true)}` : st.t === 'mass' ? `${E.fmtMass(p * 1e6)} / ${need} т` : `${Math.floor(p)} / ${need}`; }
const mmss = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
function rewardText(q) {
  const r = q.reward || {}, t = []; if (r.coins) t.push(fmt(r.coins) + ' монет');
  return t.join(' + ') || 'нет';
}
const QTYPE = { shear: 'остричь овец', clean: 'чистых стрижек подряд', combo: 'комбо', gold: 'золотых овец', pet: 'погладить пса', sell: 'монет с приёмки АК45', own: 'овец у вас', buy: 'улучшение',
  sheared: 'овец остригли', goldTotal: 'золотых овец остригли', cleanRun: 'чистых стрижек подряд', deliveries: 'приёмок на АК45', mass: 'тонн принято на АК45' };
function renderTracker() {
  const el = $('qtrack'), ids = Object.keys(S.q.active);
  const html = ids.map(id => { const a = S.q.active[id], q = QMAP[id], st = q.stages[a.stage], left = a.tm[a.stage] ? ' · ' + mmss(Math.max(0, a.tm[a.stage] - a.t)) : '';
    const what = st.t === 'buy' ? (ITEMS.find(i => i.id === st.id) || {}).name : QTYPE[st.t];
    return `<div class="qt${a.tm[a.stage] && a.tm[a.stage] - a.t < 30 ? ' hot' : ''}"><b>${q.title}${q.stages.length > 1 ? ' (' + (a.stage + 1) + '/' + q.stages.length + ')' : ''}</b><br>${what}: ${fmtProg(st, a.p, a.need[a.stage])}${left}<br><span class="qrw">Награда: ${rewardParts(q).map(p => p.text.replace('+', '')).join(' + ') || 'нет'}</span></div>`; }).join('');
  if (el._h !== html) { el.innerHTML = html; el._h = html; } el.style.display = ids.length ? '' : 'none';
}

// ---------- письма из деревни Овсянка ----------
function mailUnreadBy() {
  let tasks = 0, letters = 0, tips = 0;
  for (const id in S.q.offered) if (!S.q.seen[id]) tasks++;
  for (const e of S.q.inbox) if (e.k === 'done' && e.new) tasks++;     // непрочитанный итог выполненного задания
  for (const id of S.letters) if (!S.readL[id]) letters++;
  for (const id in S.tut) if (S.tut[id] === 1) tips++;
  return { tasks, letters, tips };
}
const unread = () => { const u = mailUnreadBy(); return u.tasks + u.letters + u.tips; };
let mailTab = 'tasks';          // вкладка почтового ящика: tasks (задания и итоги) | letters (письма) | tips (письма-подсказки)
function letterDue(l) {
  return l.trig === 'start' ? true : l.trig === 'delivery' ? (S.stat.deliveries || 0) > 0 : l.trig === 'weight1' ? lvl('weight') >= 1 : l.trig === 'gold' ? lvl('tool') >= 2 : l.trig === 'mass' ? S.delivered / 1e6 >= l.tons - 1e-9 : false;
}
// новые письма: сюжетные (по порядку LETTERS) и письма-подсказки; при нескольких сразу показывается одно уведомление с числом
function checkLetters() {
  if (!started) return;
  const added = [];
  for (const l of LETTERS) if (!S.letters.includes(l.id) && letterDue(l)) { S.letters.push(l.id); added.push(l.title); }
  let tips = 0;
  for (const t of TUTORS) if (!S.tut[t.id] && S.sheared >= t.at && (!t.cond || t.cond())) { S.tut[t.id] = 1; tips++; added.push(t.title); }
  if (!added.length) return;
  mailNotice(added.length === 1 ? 'Новое письмо: ' + added[0] : 'Новых писем: ' + added.length); Sound.ding();
  emit(6.4, 2.0, 2.9, 14, [C.yellow, C.white, C.pink], 1.6, 0.08, 1.2); save();
}
let typer = null;
function openMail() {
  if (shopOpen) closePanel(true);
  mailOpen = true; if (S.tutorial) S.tutorial.mail = true; $('mailpop').classList.add('hidden'); try { document.exitPointerLock(); } catch (e) {}
  const u = mailUnreadBy(); if (!u[mailTab]) { const k = ['tasks', 'letters', 'tips'].find(t => u[t]); if (k) mailTab = k; }
  $('mail').classList.remove('hidden'); syncLockHint(); Sound.place(); showMailList();
}
function closeMail() { mailOpen = false; clearInterval(typer); $('mail').classList.add('hidden'); relock(); syncLockHint(); save(); }
function showMailList() {
  clearInterval(typer);
  const un = unread();
  $('mail-title').textContent = 'ПОЧТОВЫЙ ЯЩИК';
  const offered = Object.keys(S.q.offered), active = Object.keys(S.q.active);
  const questCards = offered.map(id => { const q = QMAP[id]; return `<button class="env quest${S.q.seen[id] ? '' : ' new'}" data-q="${id}"><img src="${iconURL('helper')}"><span><b>${q.kind === 'champ' ? 'ЧЕМПИОНАТ' : q.kind === 'story' ? 'СЮЖЕТ' : 'ЗАДАНИЕ'}: ${q.title}</b><br><small>${q.who} · ${S.q.seen[id] ? 'ждёт ответа' : 'НОВОЕ'}</small></span></button>`; })
    .concat(active.map(id => { const a = S.q.active[id], q = QMAP[id], st = q.stages[a.stage]; return `<button class="env quest active" data-q="${id}"><img src="${iconURL('conv')}"><span><b>${q.title}</b><br><small>В РАБОТЕ: ${fmtProg(st, a.p, a.need[a.stage])}${a.tm && a.tm[a.stage] ? ' · ' + mmss(Math.max(0, a.tm[a.stage] - a.t)) : ''}</small></span></button>`; }));
  const doneRows = S.q.inbox.map((e, i) => ({ e, i })).filter(x => x.e.k === 'done').slice(0, 5);
  const doneCards = doneRows.map(({ e, i }) => { const q = QMAP[e.id]; return `<button class="env${e.new ? ' new' : ''}" data-d="${i}"><img src="${iconURL('seller')}"><span><b>ИТОГ: ${q.title}</b><br><small>${q.who} · награда: ${e.reward || 'нет'}</small></span></button>`; });
  const tutCards = TUTORS.filter(t => S.tut[t.id]).reverse().map(t => `<button class="env${S.tut[t.id] === 1 ? ' new' : ''}" data-t="${t.id}"><img src="${iconURL('mail')}"><span><b>ПИСЬМО: ${t.title}</b><br><small>${t.who} · ${S.tut[t.id] === 1 ? 'НОВОЕ' : 'прочитано'}</small></span></button>`);
  const letterCards = S.letters.slice().reverse().map(id => LMAP[id]).filter(Boolean).map(l =>
    `<button class="env${S.readL[l.id] ? '' : ' new'}" data-l="${l.id}"><img src="${iconURL('mail')}"><span><b>${l.title}</b><br><small>${l.who} · ${S.readL[l.id] ? 'прочитано' : 'НОВОЕ'}</small></span></button>`);
  const u = mailUnreadBy();
  const tabs = [['tasks', 'ЗАДАНИЯ И ИТОГИ'], ['letters', 'ПИСЬМА'], ['tips', 'ПОДСКАЗКИ']];
  const bar = '<div class="mtabs">' + tabs.map(([k, n]) => `<button class="mtab${mailTab === k ? ' sel' : ''}" data-tab="${k}">${n}${u[k] ? '<i class="dot" title="Есть непрочитанное"></i>' : ''}</button>`).join('') + '</div>';
  const empty = t => `<div class="mail-empty">${t}</div>`;
  let body;
  if (mailTab === 'tasks') body = (questCards.length ? '<div class="mail-sec">ЗАДАНИЯ</div>' + questCards.join('') : '') + (doneCards.length ? '<div class="mail-sec">ИТОГИ</div>' + doneCards.join('') : '') || empty('Заданий пока нет. Они приходят не слишком часто, торопиться некуда.');
  else if (mailTab === 'letters') body = letterCards.length ? letterCards.join('') : empty('Писем пока нет.');
  else body = tutCards.length ? tutCards.join('') : empty('Писем-подсказок пока нет. Они приходят, когда пора узнать что-то новое.');
  $('mail-body').innerHTML = bar + (u[mailTab] ? `<div class="mail-hint">Непрочитанных: ${u[mailTab]}. Нажмите, чтобы прочитать.${mailTab === 'tasks' ? ' Задания принимаются кнопкой в письме.' : ''}</div>` : '') + body;
}
function showPaper(from, title, text, extraHtml = '') {
  $('mail-body').innerHTML = `<div class="paper"><div class="from">ОТ: ${from}</div>${title ? `<div class="ptitle">${title}</div>` : ''}<div class="txt" id="paper-txt"></div>${extraHtml}<div class="pbtns"><button id="mail-back">К ПОЧТЕ</button></div></div>`;
  const el = $('paper-txt'); let k = 0; clearInterval(typer);
  typer = setInterval(() => { k += 2; el.textContent = text.slice(0, k); if (k >= text.length) clearInterval(typer); }, 18);
  el.style.cursor = 'pointer'; el.title = 'Клик: показать письмо целиком'; el.onclick = () => { clearInterval(typer); el.textContent = text; };
}
function showTutor(id) {
  const t = TMAP[id], first = S.tut[id] === 1; S.tut[id] = 2; Sound.place();
  showPaper(t.who, 'ПИСЬМО: ' + t.title, tx(t.text));
  if (first) { toast('ОТКРЫТА НОВАЯ ВОЗМОЖНОСТЬ'); save(); }
}
function showLetter(id) { const l = LMAP[id]; if (!l) return; S.readL[id] = true; Sound.place(); showPaper(l.who, l.title.toUpperCase(), tx(l.text)); save(); }
function showQuest(id) {
  const q = QMAP[id], a = S.q.active[id]; S.q.seen[id] = true; Sound.place();
  const stages = q.stages.map((s, i) => { const nd = a ? a.need[i] : needFor(q)[i], tm = (a ? a.tm : timeFor(q))[i]; const what = s.t === 'buy' ? (ITEMS.find(x => x.id === s.id) || {}).name + ' ур. ' + nd : QTYPE[s.t] + ': ' + (s.t === 'combo' ? '×' + nd : s.t === 'sell' ? fmt(nd, true) : nd);
    return `<div class="qrow">${q.stages.length > 1 ? (s.name || 'Этап ' + (i + 1)) + ': ' : 'Условие: '}${what}${tm ? ' · на это ' + Math.round(tm / 60) + ' мин' : ''}</div>`; }).join('');
  const info = stages + `<div class="qrow">Награда: ${rewardText(q)}</div>` + (q.kind === 'champ' ? `<div class="qrow">Сезон ${(S.q.season || 0) + 1}. Проигрыш ничего не отнимает.</div>` : '');
  const btn = S.q.offered[id] ? `<button id="mail-accept" data-id="${id}">${q.stages.length ? 'ПРИНЯТЬ ЗАДАНИЕ' : 'ПРОЧИТАНО'}</button>` : '';
  showPaper(q.who, (q.kind === 'champ' ? 'ЧЕМПИОНАТ: ' : q.kind === 'story' ? 'СЮЖЕТ: ' : 'ЗАДАНИЕ: ') + q.title, tx(qFill(q, a)), info + btn);
}
function showDone(i) { const e = S.q.inbox[i], q = QMAP[e.id]; e.new = false; Sound.place(); showPaper(q.who, 'ИТОГ: ' + q.title, tx(q.done) + (e.reward ? '\n\nНаграда: ' + e.reward + '.' : '')); }
$('mail').addEventListener('click', e => {
  if (e.target.id === 'mail-close2') return closeMail();
  if (e.target.id === 'mail-back') return showMailList();
  if (e.target.id === 'mail-accept') { acceptQuest(e.target.dataset.id); return showMailList(); }
  const qb = e.target.closest('[data-q]'); if (qb) return showQuest(qb.dataset.q);
  const db = e.target.closest('[data-d]'); if (db) return showDone(+db.dataset.d);
  const tb = e.target.closest('[data-t]'); if (tb) return showTutor(tb.dataset.t);
  const tab = e.target.closest('[data-tab]'); if (tab) { mailTab = tab.dataset.tab; return showMailList(); }
  const b = e.target.closest('[data-l]'); if (b) showLetter(b.dataset.l);
});
$('btn-letters').addEventListener('click', () => { if (mailOpen) closeMail(); else openMail(); });

// ---------- обновление мира ----------
function stepToward(o, tx, tz, speed, dt) {
  const dx = tx - o.x, dz = tz - o.z, d = Math.hypot(dx, dz);
  if (d < 0.08) return true;
  const m = Math.min(d, speed * dt);
  o.x += dx / d * m; o.z += dz / d * m; o.ang = angLerp(o.ang, Math.atan2(dz, dx), Math.min(1, dt * 8));
  return d - m < 0.08;
}
function collide(p, r, y) {
  for (const c of colliders) {
    if (c.h <= y + 0.3) continue;            // через низкое можно перепрыгнуть или встать сверху
    const cx = clamp(p.x, c.x1, c.x2), cz = clamp(p.z, c.z1, c.z2), dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
    if (d < r) {
      if (d > 0.0001) { p.x = cx + dx / d * r; p.z = cz + dz / d * r; }
      else { const px = Math.min(p.x - c.x1, c.x2 - p.x), pz = Math.min(p.z - c.z1, c.z2 - p.z); if (px < pz) p.x += (p.x - c.x1 < c.x2 - p.x ? -1 : 1) * (px + r); else p.z += (p.z - c.z1 < c.z2 - p.z ? -1 : 1) * (pz + r); }
    }
  }
  const B = inFinal ? FB : BOUNDS;
  p.x = clamp(p.x, B.x1, B.x2); p.z = clamp(p.z, B.z1, B.z2);
}
function sheepY(s) {
  if (!s.tab) return 0;
  const d = dist2(s.x, s.z, s.tab.x, s.tab.z);
  return TABLE_TOP * clamp(1 - (d - 0.5) / 1.5, 0, 1);
}
function syncWorld() { calcStats(); syncPen(); syncStations(); syncStaff(); syncConv(); }   // перестройка мира под покупки и стиль
function update(dt, now) {
  syncWorld();
  const act = active();

  // игрок: ходьба и прыжок
  const mx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  const mz = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
  player.moving = act && (mx || mz);
  if (player.moving) {
    const l = Math.hypot(mx, mz), sp = ST.move * (keys.ShiftLeft || keys.ShiftRight ? 1.5 : 1);
    const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw), rx = Math.cos(player.yaw), rz = -Math.sin(player.yaw);
    player.x += (fx * mz + rx * mx) / l * sp * dt; player.z += (fz * mz + rz * mx) / l * sp * dt;
    player.bob += dt * 9 * (sp / ST.move); tutWalk += sp * dt;
  }
  collide(player, 0.4, player.y);
  player.vy -= GRAV * dt; player.y += player.vy * dt;
  const fl = floorAt(player.x, player.z, player.y);
  if (player.y <= fl) { player.y = fl; player.vy = 0; player.onGround = true; } else if (player.y > fl + 0.02) player.onGround = false;
  if (inFinal) { updateParticles(dt); return; }                      // в помещении №7 экономика стоит: ни начислений, ни таймеров
  if (act) {
    const rot = (keys.KeyX ? 1 : 0) - (keys.KeyZ ? 1 : 0);
    if (rot) rotateFocus(rot * 2.2 * ST.tabRot * dt); else rotIdle += dt;
  }

  // пёс
  if (ST.dog && dog.mesh) {
    // пёс следует за вашим положением, а не за взглядом: держится в 1,3–3,2 м и не перебегает за спину при каждом повороте;
    // когда вы остановились, подходит поближе, чтобы его можно было погладить; вплотную не лезет
    const pd = dist2(player.x, player.z, dog.x, dog.z), dx = dog.x - player.x, dz = dog.z - player.z, k = Math.max(pd, 0.05);
    dog.idle = player.moving ? 0 : (dog.idle || 0) + dt;
    if (!dog.chase) {
      if (pd > 3.2) { dog.chase = true; dog.stop = 1.7; }
      else if (dog.idle > 1.2 && pd > 1.6) { dog.chase = true; dog.stop = 1.3; }
    }
    dog.moving = false;
    if (dog.chase) {
      if (pd <= dog.stop + 0.12) dog.chase = false;
      else { const sp = Math.min((pd - dog.stop) * 2.5 + 0.3, ST.move * 1.15); dog.x -= dx / k * sp * dt; dog.z -= dz / k * sp * dt; dog.moving = true; dog.ang = angLerp(dog.ang, Math.atan2(-dz, -dx), Math.min(1, dt * 8)); }
    } else if (pd < 1.0) { dog.x += dx / k * 1.6 * dt; dog.z += dz / k * 1.6 * dt; dog.moving = true; }
    else dog.ang = angLerp(dog.ang, Math.atan2(-dz, -dx), Math.min(1, dt * 3));
    S.happy = Math.max(0, S.happy - (100 / 60) * (1 - 0.25 * lvl('treats')) * dt);
  }

  // столы: снять «висящий» резерв и покрасить по состоянию
  for (const st of stations) {
    if (st.incoming && (st.incoming.state !== 'walk' || st.incoming.st !== st)) releaseReservation(st);
    const state = stationState(st), k = Math.min(1, dt * 8);
    if (st.i >= ST.stations) { _tc.set('#6b6f80'); st.discMat.color.lerp(_tc, k); _tc.set('#8a7560'); st.topMat.color.lerp(_tc, k); continue; }
    _tc.set(state === 'reserved' ? '#3c4160' : state === 'busy' ? '#8d93a6' : C.lgrey); st.discMat.color.lerp(_tc, k);
    _tc.set(state === 'reserved' ? '#7a4a2e' : C.woodL); st.topMat.color.lerp(_tc, k);
  }

  // овцы
  for (const sh of sheep) {
    sh.hop += dt * 8;
    if (sh.state === 'pen') {
      if (!sh.ready) {
        sh.regrow -= dt * devMul('regrow');
        if (sh.regrow <= 0) { sh.ready = true; sh.golden = Math.random() < E.goldChance(goldOpen(), lvl('sniff')); applyLook(sh); if (sh.golden) goldAppear(sh); }   // одна проверка на полное отрастание
      }
      sh.wait -= dt;
      if (sh.wait <= 0) { const p = randPen(); sh.tx = p.x; sh.tz = p.z; sh.wait = rnd(2, 6); }
      stepToward(sh, sh.tx, sh.tz, 0.7, dt);
      if (sh.golden && Math.random() < dt * 4) emit(sh.x + rnd(-0.4, 0.4), 0.9 + rnd(0, 0.4), sh.z + rnd(-0.3, 0.3), 1, [C.yellow, C.white], 0.3, 0.05, 0.6);
    } else if (sh.state === 'walk') {
      const belt = ST.conv >= 3 && !sh.viaB;
      if (belt) { if (stepToward(sh, BELT_B.x, BELT_B.z, 3.6, dt)) sh.viaB = true; }
      else if (stepToward(sh, sh.st.x, sh.st.z, ST.conv >= 3 ? 3.6 : 2.6, dt)) {
        sh.state = 'station'; sh.st.sheep = sh; sh.st.incoming = null; sh.mesh.visible = false;
        const v = makeVoxSheep(sh.golden, sh.kind); v.g.position.set(sh.st.x, TABLE_TOP, sh.st.z); v.g.rotation.y = 0;
        scene.add(v.g); sh.st.vox = v; emit(sh.st.x, 1.8, sh.st.z, 8, [C.white], 1, 0.06, 0.6);
      }
    } else if (sh.state === 'leave') {
      if (stepToward(sh, sh.tx, sh.tz, 2.4, dt)) {
        sh.state = 'pen'; sh.wait = rnd(1, 3); sh.tab = null;
        if (!sh.keepReady) { sh.ready = false; sh.golden = false; sh.regrow = ST.regrow * rnd(0.8, 1.2); applyLook(sh); }
        sh.keepReady = false;
      }
    }
  }
  if (goldOpen() && !S.flags.goldFirst) guaranteeGold();
  // овцы в загоне не слипаются: мягко расталкиваем ближе 1,2 м
  const pn = sheep.filter(s => s.state === 'pen'), SEP = 1.2, kk = Math.min(1, dt * 5);
  for (let i = 0; i < pn.length; i++) for (let j = i + 1; j < pn.length; j++) {
    const a = pn[i], c = pn[j]; let dx = c.x - a.x, dz = c.z - a.z, d = Math.hypot(dx, dz);
    if (d >= SEP) continue;
    if (d < 0.01) { const t = Math.random() * 6.28; dx = Math.cos(t); dz = Math.sin(t); d = 0.01; }
    const push = (SEP - d) * 0.5 * kk, ux = dx / d, uz = dz / d;
    a.x -= ux * push; a.z -= uz * push; c.x += ux * push; c.z += uz * push;
  }
  for (const s of pn) { s.x = clamp(s.x, PEN.x1 + 0.7, PEN.x2 - 0.7); s.z = clamp(s.z, PEN.z1 + 0.7, PEN.z2 - 0.7); }
  leash.forEach((sh, i) => {
    const bx = -Math.sin(player.yaw), bz = -Math.cos(player.yaw);
    const tx = i === 0 ? player.x - bx * 1.3 : leash[i - 1].x - Math.cos(leash[i - 1].ang) * 0.95;
    const tz = i === 0 ? player.z - bz * 1.3 : leash[i - 1].z - Math.sin(leash[i - 1].ang) * 0.95;
    const d = dist2(tx, tz, sh.x, sh.z);
    if (d > 0.5) { const k = Math.min(1, dt * 6); sh.x += (tx - sh.x) * k; sh.z += (tz - sh.z) * k; sh.ang = angLerp(sh.ang, Math.atan2(tz - sh.z, tx - sh.x), Math.min(1, dt * 6)); }
    sh.tab = null;
  });
  for (const sh of sheep) {
    if (!sh.mesh.visible) continue;
    const moving = sh.state === 'walk' || sh.state === 'leave' || sh.state === 'leash';
    const bob = Math.abs(Math.sin(sh.hop)) * (moving ? 0.07 : 0.0);
    sh.mesh.position.set(sh.x, (sh.state === 'pen' ? 0 : sheepY(sh)) + bob, sh.z);
    sh.mesh.rotation.y = -sh.ang;
  }

  // стрижка и автоматизация
  if (act) manualShear(dt); else { aimed = false; aimStation = null; }
  if (ST.helpers > 0) autoShear(dt);
  if (ST.convInt) { timers.conv += dt; if (timers.conv >= ST.convInt) { timers.conv = 0; fetchToStation(ST.conv >= 4); } }
  if (ST.dogInt) { timers.dog += dt; if (timers.dog >= ST.dogInt) { timers.dog = 0; if (fetchToStation()) { floater(dog.x, 1.4, dog.z, 'ГАВ!', C.pink); Sound.bark(); } } }
  if (ST.logi >= 1) { timers.seller += dt; if (timers.seller >= 4) { timers.seller = 0; if (S.hst.vol > 0 || S.hst.mu > 0) acceptWool(false); } }      // грузчик: склад помощников
  if (ST.logi >= 2) { timers.courier += dt; if (timers.courier >= 6) { timers.courier = 0; if (S.bag.vol > 0) acceptWool(true); } }        // курьер: ваш мешок
  for (const st of stations) if (st.vox && st.vox.alive <= st.vox.N * (st.vox.golden ? TABLES[0].thr : ST.finishThr)) finishSheep(st);   // роботизированный стол не дорезает золотую: только общий порог 4%
  for (const st of stations) if (st.work > 0) st.work -= dt;
  updateTables(dt, now);
  if (beltTex && ST.conv >= 3) beltTex.offset.y -= dt * 2.4;

  if (combo.n > 0) { combo.t -= dt; if (combo.t <= 0) combo.n = 0; }
  shake = Math.max(0, shake - dt * 3.5);
  timers.snip -= dt; timers.hint -= dt;
  updateParticles(dt);
  tickQuests(dt);
  timers.save += dt; if (timers.save > 5) { timers.save = 0; save(true); }
  for (const st of stations) if (st.vox && st.vox.dirty) { st.vox.inst.instanceMatrix.needsUpdate = true; st.vox.dirty = false; }
}

// ---------- инструмент в руке ----------
const hand = new THREE.Group(); camera.add(hand);
let toolMesh = null, toolLevel = -1, toolPhase = 0;
function buildToolModel(l) {
  const g = new THREE.Group(), parts = {};
  const metal = C.lgrey;
  if (l === 0) { // ножницы
    const tm = tmat('skin_tool_tool0'); parts.b1 = box(null, 0.025, 0.012, 0.3, metal, 0, 0, -0.1, tm); parts.b2 = box(null, 0.025, 0.012, 0.3, '#e8e8f0', 0, 0, -0.1, tm);
    const p1 = new THREE.Group(), p2 = new THREE.Group(); p1.add(parts.b1); p2.add(parts.b2);
    box(p1, 0.04, 0.03, 0.07, C.orange, 0, 0, 0.1); box(p2, 0.04, 0.03, 0.07, C.orange, 0, 0, 0.1); p1.rotation.y = 0.06; p2.rotation.y = -0.06; g.add(p1, p2); parts.p1 = p1; parts.p2 = p2;
  } else if (l === 1) { // нож цирюльника
    box(g, 0.045, 0.04, 0.2, C.woodL, 0, 0, 0.08); box(g, 0.05, 0.05, 0.03, C.lgrey, 0, 0, -0.03); box(g, 0.03, 0.006, 0.3, '#e8e8f0', 0, 0, -0.2, tmat('skin_tool_tool1'));
  } else if (l === 2) { // бритвенный станок
    box(g, 0.035, 0.035, 0.34, C.dgrey, 0, 0, 0.12, tmat('skin_tool_tool2')); box(g, 0.11, 0.025, 0.05, C.lgrey, 0, 0, -0.07); box(g, 0.11, 0.01, 0.02, '#e8e8f0', 0, -0.015, -0.085);
  } else if (l === 3) { // электромашинка
    parts.body = box(g, 0.1, 0.09, 0.26, C.blue, 0, 0, 0.06, tmat('skin_tool_tool3')); box(g, 0.11, 0.03, 0.04, C.lgrey, 0, -0.04, -0.09);
    for (let i = -4; i <= 4; i++) box(g, 0.008, 0.03, 0.04, C.white, i * 0.012, -0.065, -0.11); box(g, 0.04, 0.02, 0.06, C.night, 0, 0.055, 0.04);
  } else if (l === 4) { // проф. оборудование
    parts.body = box(g, 0.12, 0.11, 0.34, C.night, 0, 0, 0.08); box(g, 0.125, 0.025, 0.2, C.orange, 0, 0.04, 0.06); box(g, 0.14, 0.04, 0.05, C.lgrey, 0, -0.05, -0.12);
    for (let i = -5; i <= 5; i++) box(g, 0.008, 0.035, 0.05, C.white, i * 0.012, -0.08, -0.14); box(g, 0.025, 0.025, 0.2, C.dgrey, 0, 0.0, 0.34);
  } else { // ионный триммер
    parts.body = box(g, 0.13, 0.12, 0.38, C.plum, 0, 0, 0.08, flat(C.plum)); box(g, 0.14, 0.03, 0.3, C.cyan, 0, 0.065, 0.06, flat(C.cyan));
    box(g, 0.16, 0.05, 0.06, C.cyan, 0, -0.05, -0.14, flat(C.cyan)); for (let i = -6; i <= 6; i++) box(g, 0.008, 0.04, 0.06, C.white, i * 0.012, -0.09, -0.16, flat(C.white));
  }
  g.userData.parts = parts; return g;
}
function updateTool(dt) {
  const l = eqTool();
  if (l !== toolLevel) { if (toolMesh) hand.remove(toolMesh); toolMesh = buildToolModel(l); hand.add(toolMesh); toolLevel = l; }
  const cutting = toolKick > 0 && mouse.down; toolKick = Math.max(0, toolKick - dt * 6);
  toolPhase += dt * (cutting ? 38 : 2);
  const rest = { x: 0.3, y: -0.26, z: -0.55 }, aim = { x: 0.1, y: -0.17, z: -0.62 };
  const t = aimed ? (mouse.down ? 1 : 0.6) : 0, k = Math.min(1, dt * 10);
  hand.position.x += ((rest.x + (aim.x - rest.x) * t) - hand.position.x) * k;
  hand.position.y += ((rest.y + (aim.y - rest.y) * t) - hand.position.y) * k;
  hand.position.z += ((rest.z + (aim.z - rest.z) * t) - hand.position.z) * k;
  hand.position.y += player.moving ? Math.sin(player.bob) * 0.012 : Math.sin(toolPhase * 0.3) * 0.002;
  toolMesh.position.set(0, 0, 0);
  toolMesh.rotation.set(-0.15 + (cutting ? Math.sin(toolPhase) * 0.03 : 0), (aimed ? 0.05 : 0.25), 0);
  if (cutting) toolMesh.position.set(Math.sin(toolPhase * 1.3) * 0.004, Math.sin(toolPhase) * 0.004, 0);
  const P = toolMesh.userData.parts;
  if (P.p1) { const o = cutting ? 0.07 + (Math.sin(toolPhase) * 0.5 + 0.5) * 0.14 : 0.07; P.p1.rotation.y = o; P.p2.rotation.y = -o; }
}

// ---------- кадр ----------
const arrowMat = flat(C.yellow), markMat = flat(C.lime), markMail = flat(C.yellow);
const _wp = new THREE.Vector3();
function updateVisuals(dt, now) {
  tablePriceTick();
  const bob = player.moving ? Math.sin(player.bob) * 0.035 : 0;
  const sx = shake > 0 ? (Math.random() - 0.5) * 0.06 * shake : 0, sy = shake > 0 ? (Math.random() - 0.5) * 0.06 * shake : 0;
  camera.position.set(player.x + sx, 1.62 + player.y + bob + sy, player.z);
  camera.rotation.set(player.pitch, player.yaw, 0);
  camera.updateMatrixWorld(true);
  skyDome.position.copy(camera.position);
  for (const w of ripples) { w.material.emissiveIntensity = 0.9 + Math.sin(now / 700) * 0.25; w.material.color.setHSL(0.56, 0.9, 0.56 + Math.sin(now / 900) * 0.025); }
  for (const b of butterflies) { const t = now / 1000 * b.sp + b.ph; b.g.position.set(b.hx + Math.sin(t * 0.9) * 3.2, 0.8 + Math.sin(t * 1.7) * 0.35, b.hz + Math.cos(t * 0.7) * 3.2); b.g.rotation.y = t * 0.9 + 1.6; const f = Math.sin(now / 55 + b.ph * 3) * 0.9; b.w1.rotation.z = f; b.w2.rotation.z = -f; }
  updateTool(dt);
  if (dog.mesh) {
    dog.mesh.position.set(dog.x, dog.moving ? Math.abs(Math.sin(now / 80)) * 0.07 : 0, dog.z); dog.mesh.rotation.y = -dog.ang;
    dog.mesh.userData.tail.rotation.y = Math.sin(now / (S.happy > 0 ? 70 : 220)) * (S.happy > 0 ? 0.8 : 0.3);
  }
  helperMeshes.forEach((p, i) => {
    const st = p.userData.st, working = st && st.vox && st.work > 0;
    p.userData.arm.rotation.x = working ? -1.1 + Math.sin(now / 70 + i) * 0.5 : -0.2;
    p.position.y = working ? Math.abs(Math.sin(now / 140 + i)) * 0.03 : 0;
  });
  if (sellerMesh) sellerMesh.userData.arm.rotation.x = -0.4 + Math.sin(now / 600) * 0.3;
  // стрелка над овцой, которую можно взять
  const c = ctxInfo;
  if (!arrow) { arrow = box(scene, 0.22, 0.22, 0.22, C.yellow, 0, 0, 0, arrowMat); arrow.rotation.set(0.6, 0, 0.78); arrow.visible = false; }
  if (c && c.sh && c.sh.mesh.visible) { arrow.visible = true; arrow.position.set(c.sh.x, 1.6 + Math.sin(now / 160) * 0.1, c.sh.z); arrow.rotation.y = now / 400; } else arrow.visible = false;
  // флажок почтового ящика и маркеры «можно купить»
  if (mailFlag) mailFlag.rotation.z = angLerp(mailFlag.rotation.z, unread() ? 0 : -Math.PI / 2, Math.min(1, dt * 6));
  timers.mark -= dt;
  if (timers.mark <= 0) {
    timers.mark = 0.4;
    for (const id in SHOP_ENTRY) { const t = SHOP_TABS.find(x => x.id === SHOP_ENTRY[id]); aff[id] = !!t && tabAff(t); }
  }
  for (const id in OBJ) {
    if (!markers[id]) { const m = box(scene, 0.28, 0.28, 0.28, C.lime, 0, 0, 0, id === 'mail' ? markMail : markMat); m.rotation.set(0.6, 0, 0.78); m.visible = false; markers[id] = m; }
    const on = id === 'mail' ? unread() > 0 : !!aff[id];
    const m = markers[id]; m.visible = on;
    if (on) { OBJ[id].root.getWorldPosition(_wp); m.position.set(_wp.x, OBJ[id].y + 0.6 + Math.sin(now / 200 + id.length) * 0.12, _wp.z); m.rotation.y = now / 350; }
  }
  // луч над каждой готовой золотой овцой: видно издалека даже в толпе
  const gold = sheep.filter(s => s.golden && s.ready && s.state === 'pen');
  for (let i = 0; i < 12; i++) {
    if (!goldBeams[i]) { const m = new THREE.Mesh(UNIT, new THREE.MeshBasicMaterial({ color: 0xffec27, transparent: true, opacity: 0.35, depthWrite: false })); m.scale.set(0.16, 4.5, 0.16); scene.add(m); goldBeams[i] = m; }
    const m = goldBeams[i], s = gold[i]; m.visible = !!s;
    if (s) m.position.set(s.x, 2.4, s.z);
  }
  clouds.forEach((cl, i) => { cl.position.x += dt * (0.5 + i * 0.05); if (cl.position.x > 80) cl.position.x = -80; });
}
const goldBeams = [];
let ctxInfo = null;
function frameUI() {
  hov = active() ? hoverObject() : null;
  ctxInfo = active() ? context() : null;
  const pr = $('prompt');
  if (ctxInfo) { pr.textContent = (ctxInfo.noKey ? '' : '[E] ') + ctxInfo.label; pr.style.display = 'block'; }
  else if (active() && ST.dog && dist2(player.x, player.z, dog.x, dog.z) < 3.0) { pr.textContent = '[F] ПОГЛАДИТЬ: ' + dogName().toUpperCase(); pr.style.display = 'block'; }
  else if (active() && focusStation()) { pr.textContent = '[Z/X] или КОЛЁСИКО — ПОВЕРНУТЬ ОВЦУ'; pr.style.display = 'block'; }
  else pr.style.display = 'none';
  const ring = $('ring');
  ring.className = (aimed ? 'on ' : '') + (mouse.down && active() ? 'down' : '');
  // зона стрижки (ширина инструмента и «Ширина захвата») на экране не рисуется: прицел только точка
  const cb = $('combo');
  if (combo.n >= 3 && active()) { cb.style.display = ''; cb.firstChild.textContent = '×' + comboMult().toFixed(1); $('combo-bar').style.width = (100 * combo.t / ST.comboWin) + '%'; }
  else cb.style.display = 'none';
}

// ---------- интерфейс (DOM) ----------
let toastUntil = 0;   // тост виден до этого момента (анимация 2,2 с)
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.remove('show'); void t.offsetWidth; t.classList.add('show'); toastUntil = performance.now() + 2200; stackTop(); }
// Верхние панели (обучение/задания слева, план справа, письмо, тост и награды по центру) стоят в фиксированных местах.
// При крупном «Размере интерфейса» на небольшом экране они наезжают друг на друга: раскладываем их по порядку —
// панель, пересекающая уже размещённую, опускается под неё. Без пересечений всё остаётся на своих местах.
const TOP_STACK = ['tut', 'qtrack', 'plan', 'mailpop', 'reward', 'toast'];
function stackTop() {
  const stage = $('stage'); if (!stage) return;
  const sr = stage.getBoundingClientRect(), top0 = sr.top + stage.clientTop, z = uiZ, mp = $('mailpop');
  const shown = el => { const r = el.getBoundingClientRect(); return r.width && r.height && getComputedStyle(el).display !== 'none' ? r : null; };
  // нижняя граница: хотбар, подсказка действия и мягкая подсказка
  let lim = sr.bottom;
  for (const id of ['hotbar', 'prompt', 'softhint']) { const e = $(id), r = e && e.textContent.trim() ? shown(e) : null; if (r) lim = Math.min(lim, r.top); }
  const run = () => {
    const placed = []; let low = 0;
    for (const id of TOP_STACK) {
      const el = $(id); if (!el) continue;
      el.style.top = '';
      if (el.classList.contains('yield')) continue;
      let r = shown(el); if (!r) continue;
      if (id === 'toast' && performance.now() > toastUntil) continue;          // погасший тост места не занимает
      for (let k = 0; k < placed.length; k++) {
        const q = placed[k];
        if (r.left < q.right && r.right > q.left && r.top < q.bottom && r.bottom > q.top) {
          el.style.top = (q.bottom + 4 - top0) / z + 'px'; r = el.getBoundingClientRect(); k = -1;   // сдвинули — проверяем заново со всеми
        }
      }
      placed.push(r); low = Math.max(low, r.bottom);
    }
    return low;
  };
  mp.classList.remove('yield');
  // не хватает высоты: на время тоста уступает постоянное напоминание «Проверьте почту» (оно вернётся, когда тост погаснет)
  if (run() > lim && performance.now() < toastUntil && shown(mp)) { mp.classList.add('yield'); run(); }
}
function showModal(title, html) {
  modalOpen = true; try { document.exitPointerLock(); } catch (e) {}
  $('modal-title').textContent = title; $('modal-body').innerHTML = html; $('modal').classList.remove('hidden'); syncLockHint();
}
// ---------- обучение, справка ----------
const TUT_STEPS = [
  { t: 'ОСМОТРИТЕСЬ: ПОВЕРНИТЕ МЫШЬ', ok: () => tutLook > 1.2 },
  { t: 'ХОДИТЕ: W A S D (SHIFT — БЕЖАТЬ)', ok: () => tutWalk > 6 },
  { t: 'ПОДОЙДИТЕ К ОВЦЕ В ЗАГОНЕ (СЛЕВА) И НАЖМИТЕ E', ok: () => leash.length > 0 || stations.some(st => st.sheep) || S.sheared > 0 },
  { t: 'ОТВЕДИТЕ ОВЦУ К СТОЛУ И НАЖМИТЕ E', ok: () => stations.some(st => st.sheep) || S.sheared > 0 },
  { t: 'ЗАЖМИТЕ ЛЕВУЮ КНОПКУ МЫШИ И ВОДИТЕ ПРИЦЕЛОМ ПО ШЕРСТИ (Z/X ВРАЩАЮТ ОВЦУ)', ok: () => S.bag.vol > 0 || S.sheared > 0 },
  { t: 'ОСТРИГИТЕ ОВЦУ ДО КОНЦА: КОГДА ШЕРСТИ НЕ ОСТАНЕТСЯ, ОНА УЙДЁТ', ok: () => S.sheared > 0 },
  { t: 'ОТНЕСИТЕ ШЕРСТЬ НА АК45 (ЮГО-ВОСТОК, СЕРЫЙ СКЛАД) И НАЖМИТЕ E У ОКНА', ok: () => !!(S.tutorial && S.tutorial.sold) },
  { t: 'ОТКРОЙТЕ МАГАЗИН В САРАЕ (СЕВЕРО-ВОСТОК): E У ПРИЛАВКА «МАГАЗИН»', ok: () => !!(S.tutorial && S.tutorial.shop) },
  { t: 'ОТКРОЙТЕ ПОЧТУ: КЛАВИША L', ok: () => !!(S.tutorial && S.tutorial.mail) },
];
let tutLook = 0, tutWalk = 0;
function tutTick() {
  const T = S.tutorial, box = $('tut'); if (!T || T.done) { box.classList.add('hidden'); document.body.classList.remove('tut-on'); return; }
  while (T.step < TUT_STEPS.length && TUT_STEPS[T.step].ok()) { T.step++; Sound.ding(); toast('ШАГ ВЫПОЛНЕН: ' + T.step + ' ИЗ ' + TUT_STEPS.length); }
  if (T.step >= TUT_STEPS.length) { T.done = true; toast('ОБУЧЕНИЕ ПРОЙДЕНО! СПРАВКА: КЛАВИША H'); Sound.win(); save(); tutTick(); return; }
  const html = `<h4>ОБУЧЕНИЕ ${T.step + 1} / ${TUT_STEPS.length}</h4>` + `<div class="ts cur">${TUT_STEPS[T.step].t}</div>` + '<div class="th">T — ПРОПУСТИТЬ · H — СПРАВКА</div>';
  if (box._h !== html) { box.innerHTML = html; box._h = html; }
  box.classList.remove('hidden'); document.body.classList.add('tut-on');
}
function skipTutorial() { if (S.tutorial && !S.tutorial.done) { S.tutorial.done = true; toast('ОБУЧЕНИЕ ПРОПУЩЕНО. СПРАВКА: КЛАВИША H'); save(); tutTick(); } }
function restartTutorial() { S.tutorial = { step: 0, done: false, sold: false, shop: false, mail: false }; tutLook = 0; tutWalk = 0; $('tut')._h = ''; tutTick(); toast('ОБУЧЕНИЕ НАЧАТО ЗАНОВО'); }
function openHelp() {
  const row = (k, v) => `<tr><td>${k}</td><td>${v}</td></tr>`;
  showModal('СПРАВКА', `<div class="help">
    <h4>УПРАВЛЕНИЕ</h4><table>
    ${row('W A S D', 'ходить; SHIFT — бежать')}${row('МЫШЬ', 'осматриваться (первый клик по игре захватывает курсор)')}
    ${row('ЛЕВАЯ КНОПКА', 'держать: стричь; не отпускайте, растёт комбо')}${row('E', 'взять овцу · поставить на стол · сдать шерсть на АК45 · открыть магазин')}
    ${row('Z X / КОЛЁСИКО', 'повернуть овцу на столе')}${row('G', 'отпустить овец с поводка')}${row('F', 'погладить пса')}${row('ПРОБЕЛ', 'прыжок; закрывает окна')}
    ${row('1 … 6', 'инструмент в руки (панель внизу экрана)')}${row('L', 'почта')}${row('M', 'весь звук (музыка и эффекты)')}${row('N', 'только музыка')}${row('H', 'эта справка')}${row('T', 'пропустить обучение')}${row('ESC', 'отпустить мышь (из игры) или закрыть окно')}</table>
    <h4>КАК ЗАРАБАТЫВАТЬ</h4>
    <p>Стригите овец: шерсть падает в мешок. Мешок вмещает ограниченный объём (одна овца это 36 единиц). Донесите его до АК45 (юго-восток, серый склад) и нажмите E у окна: партия принимается, вы получаете монеты, а вес шерсти засчитывается в производственный план.</p>
    <h4>ЧТО ПОКУПАТЬ</h4>
    <p>Все улучшения собраны в едином магазине в сарае (северо-восток), вкладки: инструменты, стрижка, шерсть, персонаж, овцы, оборудование, питомец, автоматизация. Зелёная стрелка над объектом значит «можно купить». Вес шерсти идёт в план АК45, цена шерсти даёт монеты.</p>
    <h4>ЦЕЛЬ</h4>
    <p>Выполнить производственный план: принять на АК45 100 000 тонн шерсти. Тогда откроется дверь №7. Прогресс виден справа вверху. Заходить в дверь или нет, решать вам.</p>
    <h4>ПОЧТА</h4>
    <p>Вкладки: «Задания и итоги», «Письма», «Подсказки». Письма-подсказки рассказывают о покупках в магазине и ничего не блокируют. Задания необязательны.</p>
    <div style="text-align:center;margin-top:12px"><button id="help-tut" class="mbtn" style="font-size:10px;padding:9px 14px">ПОВТОРИТЬ ОБУЧЕНИЕ</button></div></div>`);
  $('modal-body').className = 'helpwrap';
}
// ---------- меню паузы (Esc) ----------
let pauseOpen = false, pauseView = 'main', lastSave = 0, pauseT = null;
function openPause() {
  if (!started || pauseOpen || shopOpen || modalOpen || mailOpen) return;
  pauseOpen = true; pauseView = 'main'; try { document.exitPointerLock(); } catch (e) {}
  renderPause(); $('pause').classList.remove('hidden'); syncLockHint();
  clearInterval(pauseT); pauseT = setInterval(updatePauseSave, 500);
}
function closePause(viaEsc) {
  if (!pauseOpen) return; pauseOpen = false; clearInterval(pauseT); $('pause').classList.add('hidden');
  if (viaEsc) { escGuard = performance.now() + 600; softResume = true; setTimeout(() => { if (locked) softResume = false; syncLockHint(); }, 250); }
  relock(); syncLockHint();
}
function updatePauseSave() { const el = $('pause-save'); if (el) el.textContent = lastSave ? Math.max(0, Math.round((performance.now() - lastSave) / 1000)) + ' с назад' : 'только что'; }
const volOf = k => Math.round((S.vol && S.vol[k] != null ? S.vol[k] : 1) * 100);
function applyVolumes() { const v = S.vol || {}; Sound.setVolumes(v.master != null ? v.master : 1, v.music != null ? v.music : 1, v.sfx != null ? v.sfx : 1); }
function renderPause() {
  const v = $('pause-view'), t = $('pause-t'), slider = (id, label) => `<div class="vol"><label for="${id}">${label}</label><input type="range" id="${id}" min="0" max="100" step="1" value="${volOf(id.slice(4))}"><output id="${id}-o">${volOf(id.slice(4))}%</output></div>`;
  if (pauseView === 'main') {
    t.textContent = 'ПАУЗА';
    v.innerHTML = `<button class="mbtn" data-p="resume">ПРОДОЛЖИТЬ [ESC]</button><button class="mbtn" data-p="audio">ЗВУК И МУЗЫКА</button><div class="ptog"><button class="mbtn" data-p="gfx">ГРАФИКА: ${({ high: 'ВЫСОКАЯ', mid: 'СРЕДНЯЯ', low: 'НИЗКАЯ' })[S.gfx || 'high']}</button><button class="mbtn" data-ps="style">СТИЛЬ: ${LPX.on ? 'LOW POLY' : 'КУБИКИ'}</button></div><div class="ptog"><button class="mbtn" data-ps="look">ВИЗУАЛ: ${POST.PRESETS[POST.name].n}${POST.active || POST.name === 'classic' ? '' : ' (ВЫКЛ. НА НИЗКОМ)'}</button><button class="mbtn" data-ps="ui">ИНТЕРФЕЙС: ${Math.round(uiSize() * 100)}%${uiZ < uiSize() ? ' (ЭКРАН: ' + Math.round(uiZ * 100) + '%)' : ''}</button></div><button class="mbtn" data-p="controls">УПРАВЛЕНИЕ</button><button class="mbtn" data-p="help">СПРАВКА [H]</button><button class="mbtn" data-p="dev">РАЗРАБОТЧИК${devActive() ? ' · ' + devSummary() : ''}</button><button class="mbtn" data-p="menu">В ГЛАВНОЕ МЕНЮ</button>
      <div class="pause-note"><b>АВТОСОХРАНЕНИЕ ВКЛЮЧЕНО.</b> Прогресс записывается каждые 5 секунд, при каждой покупке и при выходе в меню. Последнее сохранение: <span id="pause-save"></span>.</div>`;
    updatePauseSave();
  } else if (pauseView === 'audio') {
    t.textContent = 'ЗВУК И МУЗЫКА';
    v.innerHTML = `${slider('vol-master', 'ОБЩАЯ ГРОМКОСТЬ')}${slider('vol-music', 'МУЗЫКА')}${slider('vol-sfx', 'ЗВУКОВЫЕ ЭФФЕКТЫ')}
      <div class="ptog"><button class="mbtn" data-p="tmute">${Sound.muted ? 'ВЕСЬ ЗВУК: ВЫКЛ [M]' : 'ВЕСЬ ЗВУК: ВКЛ [M]'}</button><button class="mbtn" data-p="tmusic">${Sound.musicOn ? 'МУЗЫКА: ВКЛ [N]' : 'МУЗЫКА: ВЫКЛ [N]'}</button></div>
      <button class="mbtn" data-p="back">НАЗАД</button>`;
  } else if (pauseView === 'controls') {
    t.textContent = 'УПРАВЛЕНИЕ';
    const row = (k, d) => `<tr><td>${k}</td><td>${d}</td></tr>`;
    v.innerHTML = `<table class="ptab">${row('W A S D', 'ходить; SHIFT бежать')}${row('МЫШЬ', 'осматриваться')}${row('ЛЕВАЯ КНОПКА', 'держать: стричь')}${row('E', 'взять овцу, поставить на стол, сдать шерсть на АК45, открыть магазин')}${row('Z X / КОЛЁСИКО', 'повернуть овцу')}${row('G', 'отпустить овец')}${row('F', 'погладить пса')}${row('ПРОБЕЛ', 'прыжок; закрывает окна')}${row('1 … 6', 'инструмент в руки')}${row('L', 'почта')}${row('H', 'справка')}${row('T', 'пропустить обучение')}${row('M / N', 'весь звук / только музыка')}${row('ESC', 'это меню')}</table>
      <div class="vol"><label for="sens">ЧУВСТВИТЕЛЬНОСТЬ МЫШИ</label><input type="range" id="sens" min="30" max="250" step="5" value="${Math.round((S.sens || 1) * 100)}"><output id="sens-o">${Math.round((S.sens || 1) * 100)}%</output></div>
      <button class="mbtn" data-p="back">НАЗАД</button>`;
  } else if (pauseView === 'dev') renderDev(v, t);
}
$('pause').addEventListener('click', e => {
  if (devClick(e)) return;
  const bs = e.target.closest('[data-ps="style"]');       // переключатель стиля графики (кубики / low poly) стоит в одной строке с качеством
  if (bs) { LPX.set(LPX.on ? 'blocks' : 'lowpoly'); syncWorld(); renderPause(); toast('СТИЛЬ ГРАФИКИ: ' + (LPX.on ? 'LOW POLY' : 'КУБИКИ')); return; }
  if (e.target.closest('[data-ps="look"]')) { META.look = POST.next(); POST.set(META.look); saveMeta(); renderPause(); toast('ВИЗУАЛ: ' + POST.PRESETS[POST.name].n + (POST.active || POST.name === 'classic' ? '' : ' (НА НИЗКОМ КАЧЕСТВЕ ВЫКЛЮЧЕН)')); return; }
  if (e.target.closest('[data-ps="ui"]')) { META.ui = UI_SIZES[(UI_SIZES.indexOf(uiSize()) + 1) % UI_SIZES.length]; saveMeta(); applyUI(); renderPause(); toast('РАЗМЕР ИНТЕРФЕЙСА: ' + Math.round(uiSize() * 100) + '%'); return; }
  const b = e.target.closest('[data-p]'); if (!b) return; const a = b.dataset.p;
  if (a === 'resume') closePause(false);
  else if (a === 'audio' || a === 'controls' || a === 'dev') { pauseView = a; renderPause(); if (a === 'dev') { const i = $('dev-pass'); if (i) i.focus(); } }
  else if (a === 'back') { pauseView = 'main'; renderPause(); }
  else if (a === 'help') { closePause(false); openHelp(); }
  else if (a === 'menu') toMenu();
  else if (a === 'gfx') { const o = ['high', 'mid', 'low']; S.gfx = o[(o.indexOf(S.gfx || 'high') + 1) % 3]; setGfx(S.gfx); renderPause(); toast('ГРАФИКА: ' + ({ high: 'ВЫСОКАЯ', mid: 'СРЕДНЯЯ', low: 'НИЗКАЯ' })[S.gfx]); }
  else if (a === 'tmute') { Sound.toggle(); S.muted = Sound.muted; renderPause(); }
  else if (a === 'tmusic') { const on = Sound.toggleMusic(); S.musicOff = !on; renderPause(); }
});
// ---------- меню разработчика (для тестировщиков) ----------
// Пауза → «РАЗРАБОТЧИК». Вход по паролю; пароль в коде только как SHA-256. Страница статичная, поэтому это защита
// от случайного входа, а не от разбора кода. Доступ и множители хранятся в мета-ключе (META.dev) на этом устройстве;
// прохождение, в котором они сработали, получает пометку S.flags.dev («с читами»).
const DEV_HASH = '93170cb7f9e52b4e96309e704ccd1fa9d8788090561c67d02adef43f8cf93597';
const DEV_MULTS = [
  { id: 'coins', n: 'МОНЕТЫ', s: 'МОН', d: 'доход на АК45 и награды заданий', steps: [1, 2, 5, 10, 25, 100] },
  { id: 'mass', n: 'ВЕС', s: 'ВЕС', d: 'масса шерсти при сдаче на АК45', steps: [1, 2, 5, 10, 25, 100] },
  { id: 'shear', n: 'СТРИЖКА', s: 'СТР', d: 'скорость стрижки: вы и подмастерья', steps: [1, 2, 5, 10] },
  { id: 'regrow', n: 'ОТРАСТАНИЕ', s: 'ОТР', d: 'шерсть отрастает быстрее', steps: [1, 2, 5, 10] },
  { id: 'move', n: 'ХОДЬБА', s: 'ХОД', d: 'скорость ходьбы', steps: [1, 1.5, 2, 3] },
];
const devOn = () => !!(META.dev && META.dev.on);
const devMul = id => { const m = devOn() && META.dev.m ? +META.dev.m[id] : 1; return m > 0 ? m : 1; };
const devActive = () => DEV_MULTS.some(x => devMul(x.id) !== 1);
const devSummary = () => DEV_MULTS.filter(x => devMul(x.id) !== 1).map(x => x.s + '×' + devMul(x.id)).join(' ');
function devMark() { if (S.flags && !S.flags.dev) S.flags.dev = true; }
// SHA-256 без crypto.subtle (тот есть не везде на file:// и работает асинхронно); константы — из корней простых чисел
function sha256hex(str) {
  const P = []; for (let n = 2; P.length < 64; n++) { let pr = true; for (let q = 2; q * q <= n; q++) if (n % q === 0) { pr = false; break; } if (pr) P.push(n); }
  const K = P.map(p => (Math.cbrt(p) % 1) * 4294967296 | 0); let H = P.slice(0, 8).map(p => (Math.sqrt(p) % 1) * 4294967296 | 0);
  const b = new TextEncoder().encode(str), l = b.length, n = (l + 72) >> 6 << 6, m = new Uint8Array(n); m.set(b); m[l] = 0x80;
  const dv = new DataView(m.buffer); dv.setUint32(n - 4, l * 8 >>> 0); dv.setUint32(n - 8, Math.floor(l / 536870912));
  const w = new Int32Array(64), r = (x, k) => x >>> k | x << (32 - k);
  for (let o = 0; o < n; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
    for (let i = 16; i < 64; i++) w[i] = w[i - 16] + (r(w[i - 15], 7) ^ r(w[i - 15], 18) ^ w[i - 15] >>> 3) + w[i - 7] + (r(w[i - 2], 17) ^ r(w[i - 2], 19) ^ w[i - 2] >>> 10) | 0;
    let [a, bb, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const t1 = h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + (e & f ^ ~e & g) + K[i] + w[i] | 0, t2 = (r(a, 2) ^ r(a, 13) ^ r(a, 22)) + (a & bb ^ a & c ^ bb & c) | 0;
      h = g; g = f; f = e; e = d + t1 | 0; d = c; c = bb; bb = a; a = t1 + t2 | 0;
    }
    H = [a, bb, c, d, e, f, g, h].map((x, i) => x + H[i] | 0);
  }
  return H.map(x => (x >>> 0).toString(16).padStart(8, '0')).join('');
}
let devErr = '';
function renderDev(v, t) {
  t.textContent = 'РАЗРАБОТЧИК';
  if (!devOn()) {
    v.innerHTML = `<div class="pause-note">Меню для тестировщиков: множители валюты, веса и скорости. Введите пароль.</div>
      <div class="vol"><label for="dev-pass">ПАРОЛЬ</label><input type="password" id="dev-pass" autocomplete="off" spellcheck="false"></div>
      ${devErr ? `<div class="dev-err">${devErr}</div>` : ''}<button class="mbtn" data-dv="login">ВОЙТИ [ENTER]</button><button class="mbtn" data-p="back">НАЗАД</button>`;
    return;
  }
  const row = x => { const m = devMul(x.id); return `<button class="mbtn devm${m !== 1 ? ' on' : ''}" data-dm="${x.id}">${x.n}: ×${m}<small>${x.d}</small></button>`; };
  v.innerHTML = `${DEV_MULTS.map(row).join('')}
    <div class="ptog"><button class="mbtn" data-dv="c100k">+100K МОНЕТ</button><button class="mbtn" data-dv="c1m">+1M МОНЕТ</button></div>
    <div class="ptog"><button class="mbtn" data-dv="t1000">+1 000 Т ВЕСА</button><button class="mbtn" data-dv="ready">ВСЕ ОВЦЫ ГОТОВЫ</button></div>
    <div class="ptog"><button class="mbtn" data-dv="reset">ВСЕ МНОЖИТЕЛИ ×1</button><button class="mbtn danger" data-dv="lock">ЗАКРЫТЬ ДОСТУП</button></div>
    <button class="mbtn" data-p="back">НАЗАД</button>
    <div class="pause-note">Множители действуют на этом устройстве и сохраняются после перезагрузки. Прохождение, где они сработали, помечается «С ЧИТАМИ».${S.flags && S.flags.dev ? ' <b>ЭТО ПРОХОЖДЕНИЕ УЖЕ С ЧИТАМИ.</b>' : ''}</div>
    <div class="pause-note" id="dev-cfg">${REMOTE.describe().replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[c])}</div>`;
}
function devLogin() {
  const i = $('dev-pass'); if (!i) return;
  if (sha256hex(i.value.trim()) === DEV_HASH) { META.dev = { on: true, m: {} }; saveMeta(); devErr = ''; Sound.coin(); toast('МЕНЮ РАЗРАБОТЧИКА ОТКРЫТО'); }
  else { devErr = 'НЕВЕРНЫЙ ПАРОЛЬ'; Sound.error(); }
  renderPause(); const j = $('dev-pass'); if (j) j.focus();
}
function devClick(e) {
  const m = e.target.closest('[data-dm]');
  if (m && devOn()) {
    const x = DEV_MULTS.find(q => q.id === m.dataset.dm), k = x.steps.indexOf(devMul(x.id));
    META.dev.m = META.dev.m || {}; META.dev.m[x.id] = x.steps[(k + 1) % x.steps.length]; saveMeta(); calcStats(); renderPause();
    toast(x.n + ': ×' + devMul(x.id)); return true;
  }
  const b = e.target.closest('[data-dv]'); if (!b) return false;
  const a = b.dataset.dv;
  if (a === 'login') { devLogin(); return true; }
  if (!devOn()) return true;
  if (a === 'c100k' || a === 'c1m') { S.coins += a === 'c1m' ? 1e6 : 1e5; devMark(); toast('+' + (a === 'c1m' ? '1M' : '100K') + ' МОНЕТ'); }
  else if (a === 't1000') { S.delivered += 1e9; devMark(); checkLetters(); checkPlan(); checkAch(); toast('+1 000 Т НА АК45'); }
  else if (a === 'ready') { let n = 0; for (const sh of sheep) if (!sh.ready && sh.state === 'pen') { sh.regrow = 0.01; n++; } devMark(); toast('ОВЦЫ ОТРАСТАЮТ: ' + n); }
  else if (a === 'reset') { META.dev.m = {}; saveMeta(); calcStats(); toast('МНОЖИТЕЛИ СБРОШЕНЫ: ×1'); }
  else if (a === 'lock') { META.dev = { on: false, m: {} }; saveMeta(); calcStats(); toast('ДОСТУП ЗАКРЫТ, МНОЖИТЕЛИ ×1'); }
  save(); renderPause(); return true;
}
$('pause').addEventListener('keydown', e => { if (e.target.id === 'dev-pass' && e.code === 'Enter') { e.preventDefault(); devLogin(); } });
let sfxPing = 0;
$('pause').addEventListener('input', e => {
  const id = e.target.id; if (!id) return; const val = +e.target.value;
  if (id === 'sens') { S.sens = val / 100; $('sens-o').textContent = val + '%'; return; }
  if (id.startsWith('vol-')) { if (!S.vol) S.vol = { master: 1, music: 1, sfx: 1 }; S.vol[id.slice(4)] = val / 100; $(id + '-o').textContent = val + '%'; applyVolumes(); if (id === 'vol-sfx') { clearTimeout(sfxPing); sfxPing = setTimeout(() => Sound.coin(), 120); } }
});
addEventListener('keydown', e => { if (pauseOpen && e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closePause(true); } }, true);
// ---------- ввод имени собаки ----------
let nameMode = false;
function cleanName(v, max, fallback) { v = String(v || '').replace(/[<>&"]/g, '').replace(/\s+/g, ' ').trim().slice(0, max); return v || fallback; }
function openNameBox(title, cur, max) {
  modalOpen = true; nameMode = true; try { document.exitPointerLock(); } catch (e) {}
  $('namebox-t').textContent = title; const inp = $('namebox-in'); inp.maxLength = max; inp.value = cur === 'Пёс' ? '' : cur; inp.placeholder = cur;
  $('namebox').classList.remove('hidden'); syncLockHint(); setTimeout(() => { inp.focus(); inp.select(); }, 30);
}
function closeNameBox(save) {
  if (save) { S.dogName = cleanName($('namebox-in').value, 12, S.dogName || 'Бобик'); if (kennelSign) kennelSign.userData.setText(dogName().toUpperCase()); toast('ПИТОМЦА ЗОВУТ: ' + dogName().toUpperCase()); Sound.pet(); }
  nameMode = false; modalOpen = false; $('namebox').classList.add('hidden'); relock(); syncLockHint();
}
$('namebox-ok').addEventListener('click', () => closeNameBox(true));
$('namebox-no').addEventListener('click', () => closeNameBox(false));
$('namebox-in').addEventListener('keydown', e => { if (e.code === 'Enter') { e.preventDefault(); closeNameBox(true); } else if (e.code === 'Escape') { e.preventDefault(); closeNameBox(false); } });
function closeModalCls() { $('modal-body').className = ''; }
function closeModal() {
  closeModalCls(); modalOpen = false; $('modal').classList.add('hidden'); relock(); syncLockHint(); }
$('modal-ok').addEventListener('click', closeModal);
$('modal').addEventListener('click', e => { if (e.target.id === 'help-tut') { closeModal(); restartTutorial(); } });

let curPanel = null, shopTab = 'tools';
function canBuy(it) {
  if (!it) return false; const l = lvl(it.id);
  return l < it.max && !itemLock(it) && S.coins >= it.cost(l);
}
function openPanel(id) {
  if (SHOP_ENTRY[id]) { shopTab = SHOP_ENTRY[id]; id = 'shop'; }
  if (id === 'shop' && S.tutorial) S.tutorial.shop = true;
  softResume = false; curPanel = id; shopOpen = true; $('shop').classList.remove('hidden');
  try { document.exitPointerLock(); } catch (e) {}
  renderPanel(); syncLockHint(); Sound.place();
}
function closePanel(silent) { shopOpen = false; $('shop').classList.add('hidden'); if (!silent) relock(); syncLockHint(); Sound.place(); save(); }
function buy(id) {
  const it = ITEMS.find(i => i.id === id), l = lvl(id);
  if (!it || l >= it.max || itemLock(it)) return;
  const cost = it.cost(l);
  if (S.coins < cost) { Sound.error(); return; }
  S.coins -= cost; S.levels[id] = l + 1; if (id === 'tool') S.equip = null; Sound.buy();       // новый инструмент берётся в руки
  calcStats(); syncPen(); syncStations(); syncStaff(); syncConv();
  if (id === 'dog') { dog.x = player.x + 1; dog.z = player.z + 1; S.happy = 50; toast('ЩЕНОК СО ВАМИ! ГЛАДЬТЕ ЕГО [F]'); closePanel(true); openNameBox('КАК НАЗОВЁТЕ ЩЕНКА?', 'Бобик', 12); }
  if (id === 'conveyor') toast(CONV[l + 1].n.toUpperCase() + ' ПОСТРОЕН!');
  if (id === 'tool' && l + 1 === 2) toast('ТЕПЕРЬ СРЕДИ ОВЕЦ ВСТРЕЧАЮТСЯ ЗОЛОТЫЕ!');
  if (id === 'auto') {
    S.flags.autoDone = true; shopOpen = false; $('shop').classList.add('hidden');
    showModal('АВТОФЕРМА ЗАПУЩЕНА!', 'Теперь ферма работает сама: подмастерья стригут вдвое быстрее, конвейер подаёт овец вдвое чаще, а за шерсть платят на 25% больше.<br>Можно просто смотреть, а можно стричь самому.');
    Sound.win();
  }
  checkLetters(); checkAch(); save(); renderPanel();
}
// ---------- достижения ----------
// счётчики событий (S.stat) и проверка условий; новое достижение показывает всплывающую карточку и сохраняется
const statInc = (k, n = 1) => { if (!S.stat) S.stat = {}; S.stat[k] = (S.stat[k] || 0) + n; };
const statMax = (k, v) => { if (!S.stat) S.stat = {}; if (v > (S.stat[k] || 0)) S.stat[k] = v; };
const ACH_TESTS = {
  first:   () => S.sheared >= 1,
  delivery: () => (S.stat.deliveries || 0) >= 1,
  golden:  () => (S.stat.gold || 0) >= 1,
  gold10:  () => (S.stat.gold || 0) >= 10,
  gold50:  () => (S.stat.gold || 0) >= 50,
  gold100: () => (S.stat.gold || 0) >= 100,
  clean:   () => (S.stat.cleanBest || 0) >= 5,
  rhythm:  () => (S.stat.comboMax || 0) >= 2,
  friend:  () => (S.stat.pets || 0) >= 25,
  hundred: () => S.sheared >= 100,
  million: () => S.coins >= 1000000,
  autofarm: () => lvl('auto') > 0,
  plan:    () => S.delivered >= E.GOAL_G,
};
function checkAch(silent) {
  if (!S.ach) S.ach = {}; if (!S.stat) S.stat = {};
  for (const a of ACHIEVEMENTS) {
    if (S.ach[a.id] || !ACH_TESTS[a.id] || !ACH_TESTS[a.id]()) continue;
    S.ach[a.id] = Date.now();
    if (!silent) showAch(a);
  }
}
function showAch(a) {
  const box = $('reward'), el = document.createElement('div'); el.className = 'rw ach-pop';
  el.innerHTML = `<div class="rt">ДОСТИЖЕНИЕ ПОЛУЧЕНО</div><div class="rl"><img src="${iconURL(a.icon)}" alt=""><span>${a.name.toUpperCase()}</span></div><div class="rq" style="margin:8px 0 0">${a.desc}</div>`;
  box.appendChild(el); setTimeout(() => el.remove(), 6900); Sound.win(); save();
  const got = ACHIEVEMENTS.filter(x => S.ach[x.id]).length; toast('ДОСТИЖЕНИЯ: ' + got + ' ИЗ ' + ACHIEVEMENTS.length);
}
// ---------- инструмент в руках (панель 1..N внизу экрана) и достижения ----------
const eqTool = () => S.equip != null ? Math.min(S.equip, lvl('tool')) : lvl('tool');
// панель инструментов внизу экрана: по ячейке на каждый купленный инструмент, клавиши 1..N
let hotKey = '';
function renderHotbar(force) {
  const el = $('hotbar'); if (!el) return;
  const n = lvl('tool') + 1, cur = eqTool(), key = n + ':' + cur;
  if (!force && key === hotKey) return; hotKey = key;
  el.innerHTML = TOOLS.slice(0, n).map((t, i) => `<button class="hslot${i === cur ? ' on' : ''}" data-hot="${i}" title="${t.n}"><i>${i + 1}</i><img src="${iconURL('tool' + i)}" alt=""><span>${t.n}</span></button>`).join('');
}
$('hotbar').addEventListener('click', e => { const b = e.target.closest('[data-hot]'); if (b) { equipTool(+b.dataset.hot); relock(); } });
function equipTool(i) {
  if (i > lvl('tool')) { Sound.error(); toast('ЭТОТ ИНСТРУМЕНТ ЕЩЁ НЕ КУПЛЕН'); return; }
  S.equip = i === lvl('tool') ? null : i; calcStats(); Sound.place(); toast('В РУКАХ: ' + TOOLS[i].n.toUpperCase()); renderHotbar(true);
}
function renderAch() {
  const gotA = a => !!((S.ach && S.ach[a.id]) || (a.ending && META.endings[a.ending]));
  const done = ACHIEVEMENTS.filter(gotA).length;
  const cells = ACHIEVEMENTS.length ? ACHIEVEMENTS.map(a => { const got = gotA(a), hide = a.ending && !got; return `<div class="ach${got ? ' got' : ''}${hide ? ' secret' : ''}"><img class="ic" src="${iconURL(hide ? 'secret' : a.icon || 'w_charm')}" alt=""><b>${hide ? '???' : a.name}</b><small>${hide ? 'Скрытое достижение' : a.desc}</small><i>${got ? 'ПОЛУЧЕНО' : 'не получено'}</i></div>`; }).join('')
    : Array.from({ length: 12 }, () => `<div class="ach"><img class="ic" src="${iconURL('w_charm')}" alt=""><b>???</b><small>Скоро</small></div>`).join('');
  const html = `<div class="atm"><div class="atm-sum">${ACHIEVEMENTS.length ? `ПОЛУЧЕНО ${done} ИЗ ${ACHIEVEMENTS.length}` : 'ЗДЕСЬ БУДУТ НАГРАДЫ ЗА ДОСТИЖЕНИЯ. СКОРО!'}</div><div class="ach-grid">${cells}</div></div>`;
  const lEl = $('shop-list'); if (lEl._h !== html) { lEl.innerHTML = html; lEl._h = html; }
  $('shop-coins').textContent = fmt(S.coins);
}
const num = n => Math.round(n).toLocaleString('ru-RU');
function itemCard(it) {
  const l = lvl(it.id), maxed = l >= it.max, lock = !maxed ? itemLock(it) : null;
  const cost = maxed ? 0 : it.cost(l), can = !maxed && !lock && S.coins >= cost;
  const ic = iconURL(typeof it.icon === 'function' ? it.icon(l) : it.icon);
  const pips = it.max <= 12 ? Array.from({ length: it.max }, (_, k) => `<i class="${k < l ? 'on' : ''}"></i>`).join('') : '';
  return `<div class="item${can ? ' can' : ''}${maxed ? ' maxed' : ''}">
      <img class="ic" src="${ic}">
      <div class="body">
        <div class="ih"><span class="nm">${it.name}</span><span class="pips">${pips}</span></div>
        ${it.info ? `<div class="info">${it.info}</div>` : ''}
        <div class="now">СЕЙЧАС: ${it.now(l)}</div>
        ${maxed ? '<div class="nx">МАКСИМУМ</div>' : `<div class="nx">ДАЛЕЕ: ${it.next(l)}</div>`}
        <button class="buy" data-id="${it.id}" ${can ? '' : 'disabled'} title="${maxed ? '' : 'Цена: ' + exact(cost) + ' · у вас: ' + exact(S.coins)}">${maxed ? 'МАКС' : lock ? lock : 'КУПИТЬ ' + fmt(cost, true) + (can ? '' : ' · ЕЩЁ ' + fmt(cost - S.coins, true))}</button>
      </div></div>`;
}
const tabAff = t => t.items.some(id => canBuy(ITEMS.find(i => i.id === id))) || (t.sheepCard && S.owned < ST.penCap && S.coins >= curSheepPrice());
function sheepCardHtml() {
  const price = curSheepPrice(), full = S.owned >= ST.penCap, can1 = !full && S.coins >= price;
  return `<div class="item${can1 ? ' can' : ''}"><img class="ic" src="${iconURL('sheep')}"><div class="body">
      <div class="ih"><span class="nm">Овцы на ферме</span><span class="pips">${S.owned} / ${ST.penCap}</span></div>
      <div class="info">Овец покупают, пока есть место в загоне. Цена каждой следующей растёт на 25% (награды её не двигают). Чем больше овец, тем чаще есть что стричь.</div>
      <div class="now">СЕЙЧАС: цена овцы ${fmt(price, true)}${full ? ' (загон полон: расширьте загон)' : ''}</div>
      <div class="rowb"><button class="buy" data-sheep="1" ${can1 ? '' : 'disabled'} title="Цена: ${exact(price)} · у вас: ${exact(S.coins)}">КУПИТЬ ОВЦУ ${fmt(price, true)}</button></div>
      </div></div>`;
}
function renderShop() {
  const tabs = SHOP_TABS.map(t => `<button class="stab${t.id === shopTab ? ' sel' : ''}" data-stab="${t.id}">${t.n}${tabAff(t) && t.id !== shopTab ? '<i class="dot"></i>' : ''}</button>`).join('');
  const tb = $('shop-tabs'); if (tb._h !== tabs) { tb.innerHTML = tabs; tb._h = tabs; }
  const t = SHOP_TABS.find(x => x.id === shopTab) || SHOP_TABS[0];
  const nameCard = t.id === 'pet' && lvl('dog') > 0 ? `<div class="kcard"><img class="ic" src="${iconURL('dog')}"><span>ИМЯ ПИТОМЦА</span><b>${dogName().replace(/[<>&]/g, '')}</b><button data-rename="dog">ПЕРЕИМЕНОВАТЬ</button></div>` : '';
  const note = t.id === 'wool' ? `<div class="kcard" style="border-color:var(--yellow)"><span>ВЕС идёт в план АК45 (100 000 т), ЦЕНА даёт монеты. Одно не заменяет другое.</span></div>` : t.id === 'sheep' ? '' : '';
  const body = nameCard + note + (t.sheepCard ? sheepCardHtml() : '') + t.items.map(id => itemCard(ITEMS.find(i => i.id === id))).join('');
  const lEl = $('shop-list');
  if (lEl._h !== body) { const sc = lEl.scrollTop; lEl.innerHTML = body; lEl._h = body; lEl.scrollTop = lEl._tab === shopTab ? sc : 0; lEl._tab = shopTab; }
  $('shop-coins').textContent = fmt(S.coins); $('shop-coins').title = 'Точно: ' + exact(S.coins);
}
function renderPanel() {
  const P = PANELS[curPanel]; if (!P) return;
  $('shop-title').textContent = P.title; $('shop-sub').textContent = curPanel === 'shop' ? 'Сарай · АК45: ' + planText() : P.sub; $('shop-icon').src = iconURL(P.icon);
  $('shop-tabs').style.display = curPanel === 'shop' ? '' : 'none';
  if (curPanel === 'shop') return renderShop();
  if (curPanel === 'ach') return renderAch();
}
$('shop').addEventListener('click', e => {
  if (e.target.closest('[data-rename]')) { closePanel(true); openNameBox('ИМЯ ПИТОМЦА', dogName(), 12); return; }
  const stb = e.target.closest('[data-stab]'); if (stb) { shopTab = stb.dataset.stab; Sound.place(); renderPanel(); return; }
  const sb = e.target.closest('[data-sheep]'); if (sb && !sb.disabled) { buySheep(+sb.dataset.sheep); return; }
  const b = e.target.closest('[data-id]'); if (b && !b.disabled) buy(b.dataset.id);
  if (e.target.id === 'shop-close2') closePanel();
  if (e.target.id === 'reset') { if (confirm('Стереть весь прогресс?')) { inited = false; try { localStorage.removeItem(SAVE_KEY); localStorage.removeItem(BAK_KEY); } catch (er) {} location.reload(); } }
});
$('btn-sound').addEventListener('click', () => { Sound.toggle(); S.muted = Sound.muted; $('btn-sound').textContent = Sound.muted ? 'ЗВУК: ВЫКЛ' : 'ЗВУК: ВКЛ'; $('btn-sound').blur(); });

let hudT = 0;
function updateHUD(dt) {
  renderHotbar();
  hudT -= dt; if (hudT > 0) return; hudT = 0.1;
  stackTop();
  { const d = $('h-dev'), on = devActive(); d.style.display = on ? '' : 'none'; if (on) d.textContent = 'DEV ' + devSummary(); }
  $('h-coins').textContent = fmt(S.coins); $('h-coins').title = 'Точно: ' + exact(S.coins);
  $('h-bag').textContent = `${Math.floor(S.bag.vol + 1e-9)} / ${ST.cap} ед.` + (S.hst.vol >= 1 ? ` +${Math.floor(S.hst.vol)} склад` : '');
  $('h-bag').parentElement.classList.toggle('full', S.bag.vol >= ST.cap);
  $('h-leash').textContent = `${leash.length}/${ST.leash}`;
  $('h-ready').textContent = sheep.filter(s => s.state === 'pen' && s.ready).length;
  $('h-flock').textContent = `${S.owned}/${ST.penCap}`;
  $('h-sheared').textContent = fmt(S.sheared);
  $('h-tool').textContent = TOOLS[eqTool()].n.toUpperCase();
  $('h-combo').textContent = combo.n >= 3 ? '×' + comboMult().toFixed(1) : '×1.0';
  const un = unread(); $('btn-letters').textContent = 'ПОЧТА' + (un ? ' +' + un : ''); $('btn-letters').classList.toggle('blink', un > 0);
  $('h-happy-wrap').style.display = ST.dog ? '' : 'none'; $('h-dogname').textContent = dogName().toUpperCase();
  $('h-happy').style.width = S.happy + '%';
  renderTracker(); tutTick(); checkAch();
  { const pct = Math.min(100, S.delivered / E.GOAL_G * 100); $('plan-t').textContent = 'АК45: ' + planText(); $('plan-l').textContent = S.flags.doorOpen ? 'ПЛАН ВЫПОЛНЕН · ДВЕРЬ №7 ОТКРЫТА' : 'ПРОИЗВОДСТВЕННЫЙ ПЛАН'; $('plan').classList.toggle('done', !!S.flags.doorOpen); $('plan-bar').firstChild.style.width = pct + '%'; $('plan').title = 'Принято на АК45: ' + E.fmtMass(S.delivered) + ' из 100 000 т (' + pct.toFixed(pct < 10 ? 3 : 2) + '%)'; planBoardTick(); }
  $('h-auto').style.display = ST.auto ? '' : 'none'; $('h-auto').textContent = 'АВТОФЕРМА: ВКЛ'; $('h-auto').title = 'Подмастерья ×2 быстрее, конвейер ×2 чаще, цена шерсти +25%';
  if (shopOpen) renderPanel();
}

// ---------- помещение №7: финальная комната ----------
const FIN = { x: 100, z: 0 }, FB = { x1: 93.2, x2: 106.8, z1: -5.2, z2: 5.2 };
let finOpen = false, finBtns = [], finLamp = null, finLight = null;
function buildFinal() {
  const g = new THREE.Group(); g.position.set(FIN.x, 0, FIN.z); scene.add(g);
  box(g, 16, 0.3, 12.4, '#3a3f4f', 0, -0.15, 0); box(g, 16, 0.3, 12.4, '#2b2f3c', 0, 6.15, 0);                  // пол и потолок
  box(g, 16, 6, 0.4, '#4a5062', 0, 3, -6.2); box(g, 16, 6, 0.4, '#4a5062', 0, 3, 6.2); box(g, 0.4, 6, 12.4, '#4a5062', -8.2, 3, 0); box(g, 0.4, 6, 12.4, '#4a5062', 8.2, 3, 0);
  for (let x = -7; x <= 7; x += 3.5) { box(g, 0.6, 0.15, 1.8, '#fff1e8', x, 5.9, -2, flat('#fff6d8')); box(g, 0.6, 0.15, 1.8, '#fff1e8', x, 5.9, 2.5, flat('#fff6d8')); }
  // огромный носок
  box(g, 2.6, 4.2, 2.4, '#cfc8c0', -5.2, 3.0, -3.8); box(g, 5.2, 1.9, 2.4, '#cfc8c0', -4.0, 0.95, -3.8); box(g, 2.7, 0.5, 2.5, C.red, -5.2, 5.2, -3.8);
  box(g, 1.2, 1.9, 2.5, C.lgrey, -1.6, 0.95, -3.8); box(g, 1.2, 1.2, 2.5, C.lgrey, -6.3, 1.0, -3.8);
  for (let i = 0; i < 6; i++) box(g, 2.2, 0.06, 2.45, '#e6dcd0', -5.2, 1.2 + i * 0.6, -3.8);
  // вязальная машина
  const m = new THREE.Group(); m.position.set(0.2, 0, -4.6); g.add(m);
  box(m, 3.0, 1.5, 1.3, C.dgrey, 0, 0.75, 0); box(m, 3.2, 0.2, 1.5, C.lgrey, 0, 1.6, 0); for (let i = 0; i < 10; i++) box(m, 0.08, 0.7, 0.08, C.lgrey, -1.2 + i * 0.27, 1.95, 0.4);
  box(m, 3.0, 0.5, 0.2, C.night, 0, 1.0, 0.7); finLamp = box(m, 0.22, 0.22, 0.1, C.red, -1.0, 1.05, 0.82, flat(C.red)); box(m, 0.5, 0.25, 0.1, C.yellow, 0.9, 1.05, 0.82, flat(C.yellow));
  makeSign('МАШИНА', 1.6, 0.4, C.night, C.yellow, m, 0, 2.7, 0.7); reg('f_machine', m, 3.0); solid(FIN.x - 1.4, -5.4, FIN.x + 1.8, -3.9, 2);
  // терминал
  const t = new THREE.Group(); t.position.set(4.0, 0, -4.8); g.add(t);
  box(t, 2.0, 0.9, 1.0, C.woodL, 0, 0.45, 0); box(t, 1.4, 0.9, 0.1, C.night, 0, 1.6, -0.2); box(t, 1.25, 0.75, 0.05, C.lime, 0, 1.6, -0.14, flat('#0a5a2a')); box(t, 0.3, 0.2, 0.3, C.dgrey, 0, 1.0, 0);
  makeSign('ТЕРМИНАЛ', 1.6, 0.4, C.night, C.yellow, t, 0, 2.5, 0.2); reg('f_term', t, 2.9); solid(FIN.x + 2.9, -5.4, FIN.x + 5.1, -4.3, 2);
  // письменный стол с лампой: заметный, стоит на свету
  const d = new THREE.Group(); d.position.set(4.6, 0, 1.2); d.rotation.y = -Math.PI / 2; g.add(d);
  box(d, 2.2, 0.12, 1.1, C.wood, 0, 0.95, 0); for (const sx of [-1, 1]) for (const sz of [-0.45, 0.45]) box(d, 0.12, 0.9, 0.12, C.wood, sx, 0.45, sz); box(d, 0.9, 0.5, 0.9, C.brown, 0.6, 0.55, 0);
  box(d, 0.5, 0.04, 0.4, C.white, -0.6, 1.03, 0.1); box(d, 0.45, 0.04, 0.35, '#e6dcd0', -0.5, 1.07, 0.05);
  box(d, 0.08, 0.5, 0.08, C.dgrey, 0.8, 1.3, -0.3); box(d, 0.4, 0.2, 0.4, C.yellow, 0.8, 1.6, -0.3, flat('#fff0a0'));
  box(g, 1.6, 0.04, 1.6, '#fff0a0', 4.6, 0.02, 1.2, flat('#6a6a50'));
  makeSign('СТОЛ', 1.2, 0.4, C.night, C.yellow, d, 0, 2.3, 0); reg('f_desk', d, 2.6); solid(FIN.x + 3.4, 0.0, FIN.x + 5.8, 2.4, 1.1);
  // рубильник на правой стене
  const sw = new THREE.Group(); sw.position.set(7.9, 0, -2.2); sw.rotation.y = -Math.PI / 2; g.add(sw);
  box(sw, 0.9, 1.4, 0.2, C.dgrey, 0, 1.4, 0); box(sw, 0.12, 0.9, 0.12, C.red, 0, 1.6, 0.18); box(sw, 0.3, 0.3, 0.3, C.red, 0, 2.1, 0.2);
  makeSign('РУБИЛЬНИК', 1.6, 0.4, C.night, C.yellow, sw, 0, 2.6, 0.12); reg('f_switch', sw, 3.0);
  // образец шерсти на столике
  box(g, 1.0, 0.8, 0.8, C.woodL, -0.5, 0.4, 1.0); box(g, 0.6, 0.3, 0.5, C.white, -0.5, 0.95, 1.0);
  // выход
  const ex = new THREE.Group(); ex.position.set(0, 0, 5.95); ex.rotation.y = Math.PI; g.add(ex);
  box(ex, 1.8, 2.8, 0.2, C.night, 0, 1.4, 0); box(ex, 1.4, 2.5, 0.1, '#5a8a5a', 0, 1.25, 0.1); box(ex, 0.14, 0.14, 0.1, C.yellow, 0.5, 1.2, 0.17);
  makeSign('ВЫХОД', 1.4, 0.4, C.night, C.yellow, ex, 0, 3.15, 0.1); reg('f_exit', ex, 3.3);
  finLight = new THREE.PointLight(0xfff0d0, 0.45, 26); finLight.position.set(FIN.x, 5, FIN.z); scene.add(finLight);
}
function enterFinal() {
  if (inFinal) return; inFinal = true; save(); Sound.place();
  Object.assign(player, { x: FIN.x, z: FIN.z + 4.2, y: 0, vy: 0, yaw: 0, pitch: 0 }); leash.forEach(sh => { sh.state = 'leave'; sh.keepReady = true; }); leash.length = 0;
  toast('ПОМЕЩЕНИЕ №7. ЭКОНОМИКА ПРИОСТАНОВЛЕНА');
}
function exitFinal() {
  if (!inFinal) return; inFinal = false; Object.assign(player, { x: AK.x + 2.3, z: 2.6, y: 0, vy: 0, yaw: Math.PI, pitch: 0 }); Sound.place(); toast('ВЫ НА ФЕРМЕ');
}
function finShow(title, html, buttons) {
  finOpen = modalOpen = true; try { document.exitPointerLock(); } catch (e) {}
  $('fin-t').textContent = title; $('fin-body').innerHTML = html; finBtns = buttons;
  $('fin-btns').innerHTML = buttons.map((b, i) => `<button class="mbtn ${b.cls || ''}" data-fb="${i}">${b.t}</button>`).join('');
  $('fin').classList.remove('hidden'); syncLockHint();
}
function finClose() { finOpen = modalOpen = false; $('fin').classList.add('hidden'); relock(); syncLockHint(); }
$('fin').addEventListener('click', e => { const b = e.target.closest('[data-fb]'); if (b) { const f = finBtns[+b.dataset.fb]; if (f && f.fn) f.fn(); } });
const finConfirm = (id, back) => finShow('ПОДТВЕРЖДЕНИЕ', '<p>Это действие завершит ваше прохождение. Продолжить?</p>', [{ t: 'ПРОДОЛЖИТЬ', cls: 'danger', fn: () => { finClose(); commitEnding(id); } }, { t: 'ОТМЕНА', fn: back || finClose }]);
const REPORT_TXT = 'ПРОИЗВОДСТВЕННЫЙ ОТЧЁТ\nЗаказ: Носки шерстяные (пара)\nМатериал: 100 000 т (поставлено: 100 000 т)\nШаг 1: изделие №1\nШаг 2: повтор шага 1\nЗавершение: недостижимо';
const pre = t => `<pre class="fin-pre">${t}</pre>`;
function finTerminal() {
  const F = S.flags, btns = [
    { t: 'ПОЛУЧИТЬ ВОЗНАГРАЖДЕНИЕ И ЗАКРЫТЬ КОНТРАКТ', fn: () => finConfirm('neutral', finTerminal) },
    { t: 'НАЧАТЬ ПРОИЗВОДСТВО ВТОРОГО ИЗДЕЛИЯ: ДВОЙНОЕ ВОЗНАГРАЖДЕНИЕ', fn: () => finConfirm('negative', finTerminal) },
    { t: 'ПРОСМОТРЕТЬ ПРОИЗВОДСТВЕННЫЙ ОТЧЁТ', fn: finReport },
  ];
  if (F.finOriginal && !F.finCorrected) btns.push({ t: 'СВЕРИТЬ С ОРИГИНАЛЬНОЙ ЗАЯВКОЙ', fn: finCompare });
  btns.push({ t: 'ОТОЙТИ', fn: finClose });
  finShow('ТЕРМИНАЛ', pre('АДМИНИСТРАЦИЯ / ОБЪЕКТ АК45 / ПОМЕЩЕНИЕ №7\nЗаказ: Носки шерстяные\nЗаказчик: ЗАКРЫТАЯ ЗАПИСЬ\nМатериал: Шерсть\nПлан поставок: 100 000 т\nПоставки: ВЫПОЛНЕНО\nИзделий: 1 из 2\nСтатус: Требуется решение сотрудника' + (F.finCorrected ? '\nЗаявка: ИСПРАВЛЕНА (единица измерения)' : '')), btns);
}
function finReport() {
  S.flags.finReport = true; save();
  const btns = [{ t: 'НАЗАД', fn: finTerminal }];
  btns.unshift({ t: 'ОСТАНОВИТЬ ОШИБОЧНЫЙ ЗАКАЗ И ЗАКРЫТЬ ПРОИЗВОДСТВО', fn: () => finConfirm('positive', finReport) });
  finShow('ПРОИЗВОДСТВЕННЫЙ ОТЧЁТ', pre(REPORT_TXT.replace(/\\n/g, '\n')), btns);
}
function finOriginalTxt() { return `ОРИГИНАЛЬНАЯ ЗАЯВКА №000001\nЗаказчик: ${heroName()}\nИзделие: Носки шерстяные\nКоличество: 1 пара\nРазмер: 42\nМатериал: 100 000 мг (100 г)\nКомментарий: Тёплые, желательно без рисунка.`; }
function finCompare() {
  finShow('СВЕРКА С ОРИГИНАЛОМ', pre('ОРИГИНАЛ:  Материал 100 000 мг (100 г)\nПРОИЗВОД.: Материал 100 000 т\n\nРасхождение единицы измерения.'), [
    { t: 'ИСПРАВИТЬ ЕДИНИЦУ ИЗМЕРЕНИЯ: МИЛЛИГРАММЫ', fn: () => { S.flags.finCorrected = true; save(); toast('ЗАЯВКА ИСПРАВЛЕНА. МАШИНА ГОТОВА К ИЗГОТОВЛЕНИЮ ПАРЫ'); finTerminal(); } },
    { t: 'НАЗАД', fn: finTerminal }]);
}
function finInteract(id) {
  if (id === 'f_exit') return exitFinal();
  if (id === 'f_term') return finTerminal();
  if (id === 'f_machine') {
    if (S.flags.finCorrected) return finShow('ВЯЗАЛЬНАЯ МАШИНА', pre('Заявка исправлена.\nНа лотке лежит образец обычной шерсти из принятой партии.'), [{ t: 'ИЗГОТОВИТЬ 1 ПАРУ ПО ОРИГИНАЛЬНОЙ ЗАЯВКЕ', fn: () => finConfirm('secret', () => finInteract('f_machine')) }, { t: 'ОТОЙТИ', fn: finClose }]);
    return finShow('ВЯЗАЛЬНАЯ МАШИНА', pre('Выполняется производственный заказ.\nИзделие №1 готово. Следующее изделие: повтор шага 1.\nРучное управление отключено.'), [{ t: 'ОТОЙТИ', fn: finClose }]);
  }
  if (id === 'f_switch') return finShow('РУБИЛЬНИК', pre('Отключение локального участка от Администрации.\nОбщий заказ не закрывается.\nВознаграждение не предусмотрено.'), [{ t: 'ОТКЛЮЧИТЬ И ОСТАТЬСЯ', fn: () => finConfirm('stay', () => finInteract('f_switch')) }, { t: 'ОТМЕНА', fn: finClose }]);
  if (id === 'f_desk') {
    const open = () => { S.flags.finOriginal = true; save(); toast('ВЫ ПРОЧИТАЛИ ОРИГИНАЛЬНУЮ ЗАЯВКУ'); finShow('ЯЩИК СТОЛА', pre(finOriginalTxt()) + '<p>Рядом лежит производственная версия заявки: в ней материал указан как «100 000 т».</p>', [{ t: 'ПОЛОЖИТЬ НА МЕСТО', fn: finClose }]); };
    return finShow('ПИСЬМЕННЫЙ СТОЛ', '<p>На столе лежит производственный отчёт. Под столешницей закрытый ящик.</p>', [{ t: 'ЧИТАТЬ ОТЧЁТ', fn: () => { S.flags.finReport = true; finShow('ПРОИЗВОДСТВЕННЫЙ ОТЧЁТ', pre(REPORT_TXT.replace(/\\n/g, '\n')), [{ t: 'НАЗАД', fn: () => finInteract('f_desk') }]); } }, { t: 'ОТКРЫТЬ ЯЩИК', fn: open }, { t: 'ОТОЙТИ', fn: finClose }]);
  }
}
// ---------- концовки, титры, галерея ----------
const ENDINGS = [
  { id: 'positive', n: 'Заказ выполнен', d: 'Остановить ошибочный повтор на основании производственного отчёта.' },
  { id: 'neutral',  n: 'Спасибо за работу', d: 'Получить вознаграждение и уйти.' },
  { id: 'negative', n: 'Ещё один носок', d: 'Подтвердить новый производственный цикл.' },
  { id: 'stay',     n: 'Мне и здесь хорошо', d: 'Отключить локальный участок рубильником и остаться.' },
  { id: 'secret',   n: 'Идеально по размеру', d: 'Найти оригинал заявки, исправить её и изготовить пару для себя.' },
];
const makeTx = h => str => str.replace(/\{имя\}/g, h.name || 'Стригаль').replace(/\{([^{}|]+)\|([^{}|]+)\}/g, (m, a, b) => h.gender === 'f' ? b : a);
// одно действие = ровно один финал. Порядок записи: метаданные (галерея), затем прохождение со статусом «завершено»; только после этого эпилог
function commitEnding(id) {
  if (S.phase === 'ended') return;
  const hero = S.hero || { name: 'Стригаль', gender: 'm', model: 0 }, dogHad = lvl('dog') > 0;
  META.endings[id] = Date.now(); META.lastHero = hero; META.lastDog = dogHad; saveMeta();
  S.phase = 'ended'; S.ending = id; S.delivered = Math.max(S.delivered, E.GOAL_G); const a = ACHIEVEMENTS.find(x => x.ending === id); if (a && !S.ach[a.id]) S.ach[a.id] = Date.now();
  save(); stopEpilogueInput(); Sound.win();
  playEnding(id, hero, dogHad, () => showCredits(() => toMenu()));
}
function stopEpilogueInput() { try { document.exitPointerLock(); } catch (e) {} for (const k in keys) keys[k] = false; mouse.down = false; }
function playEnding(id, hero, dogHad, done) {
  const base = makeTx(hero);
  Comic.start(hero, done, str => base(str).replace('[[dog]]', dogHad ? ' Рядом лежит пёс.' : ''), id);
}
const CREDITS = ['СТРИГАЛЬ', '', 'Спасибо, что стригли', '', 'Идея, дизайн, сюжет: автор игры', 'Код, графика, музыка: сделано в браузере', '', 'Овцы благодарят вас за каждую стрижку', '', 'КОНЕЦ'];
let creditsT = null;
function showCredits(done) {
  const el = $('credits'); $('credits-in').innerHTML = CREDITS.map(l => `<p>${l || '&nbsp;'}</p>`).join(''); el.classList.remove('hidden'); $('credits-in').style.animation = 'none'; void $('credits-in').offsetWidth; $('credits-in').style.animation = '';
  const end = () => { clearTimeout(creditsT); el.classList.add('hidden'); removeEventListener('keydown', onK, true); done(); };
  const onK = e => { if (e.code === 'Escape' || e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); end(); } };
  addEventListener('keydown', onK, true); $('credits-skip').onclick = end; creditsT = setTimeout(end, 22000);
}
function openGallery() {
  menu.gal = true; $('gallery').classList.remove('hidden');
  $('gallery-list').innerHTML = ENDINGS.map(en => { const got = !!META.endings[en.id]; return `<div class="gl${got ? ' got' : ''}"><b>${got ? en.n : '???'}</b><small>${got ? en.d : 'Концовка не открыта'}</small>${got ? `<button class="mbtn" data-replay="${en.id}">СМОТРЕТЬ</button>` : ''}</div>`; }).join('');
}
function closeGallery() { menu.gal = false; $('gallery').classList.add('hidden'); }
$('gallery').addEventListener('click', e => {
  if (e.target.id === 'gallery-back') return closeGallery();
  const r = e.target.closest('[data-replay]'); if (r) { closeGallery(); playEnding(r.dataset.replay, META.lastHero || { name: 'Стригаль', gender: 'm', model: 0 }, !!META.lastDog, () => { openGallery(); menuRender(); }); }
});
$('m-gal').addEventListener('click', openGallery);

// ---------- запуск ----------
function fit() {
  const stage = $('stage');
  const place = z => {
    uiZ = z; document.documentElement.style.setProperty('--ui', z);
    const hud = $('hud').getBoundingClientRect().height;          // видимая высота (с учётом «Размера интерфейса»)
    const s = Math.max(0.5, Math.floor(Math.min(innerWidth / VW, (innerHeight - hud - 4) / VH) * 8) / 8);
    stage.style.width = VW * s + 'px'; stage.style.height = VH * s + 'px';
    $('hud').style.width = VW * s / z + 'px';                     // zoom умножает ширину HUD — делим, чтобы он совпадал со сценой
    return s;
  };
  // панели рассчитаны на сцену 960×540; крупнее двукратного размера относительно масштаба сцены они в неё не помещаются
  // (на маленьком экране сцена сжимается, а текст — нет). Тогда действующий масштаб снижается до предела, выбор игрока хранится.
  const want = uiSize(), s = place(want), cap = Math.max(1, Math.floor(2 * s * 4) / 4);
  if (cap < want) place(cap);
}
addEventListener('resize', fit);
applyUI();
let last = performance.now();
let hudH = 0;
function frame(now) {
  const hh = $('hud').getBoundingClientRect().height; if (Math.abs(hh - hudH) > 0.5) { hudH = hh; fit(); }   // HUD может перенестись на 2 строки: пересчитать размер сцены
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (started) { if (S.phase !== 'ended' && !pauseOpen) update(dt, now); /* пауза (Esc) останавливает мир: помощников, конвейер, таймеры заданий */ frameUI(); updateVisuals(dt, now); updateHUD(dt); }
  else { camera.position.set(2, 1.62, -2.2); camera.rotation.set(0.05, 0, 0); }
  if (POST.active) POST.render(dt); else renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
function start() {
  if (started) return; started = true;
  $('title').classList.add('hidden'); checkAch(true); Sound.setMuted(!!S.muted); Sound.init(); Sound.setMusic(!S.musicOff); applyVolumes(); setGfx(new URLSearchParams(location.search).get('q') || S.gfx || 'high'); fit();
  $('btn-sound').textContent = Sound.muted ? 'ЗВУК: ВЫКЛ' : 'ЗВУК: ВКЛ';
  relock(); syncLockHint();
  if (!S.sheared && !S.coins && !S.flags.intro) {
    S.flags.intro = true; checkLetters();
    showModal('НАЗНАЧЕНИЕ НА ОБЪЕКТ АК45', 'Вас назначили ответственным за поставку шерсти на склад АК45. У вас пять овец, ножницы и ферма в деревне Овсянка.<br><br>Производственный план: <b>100 000 тонн шерсти</b>. Когда он будет выполнен, откроется <b>помещение №7</b> (дверь рядом с окном приёмки) и вы сможете завершить контракт.<br><br>Письма и задания приходят в <b>почтовый ящик</b> у дорожки (клавиша L), все улучшения продаются в <b>магазине в сарае</b>.');
  }
}
function initWorld() {
  if (inited) return;
  load(); LPX.init(); buildWorld(); buildStations(); calcStats(); syncPen(); syncStations(); restoreFlock(); syncStaff(); syncConv(); LPX.apply();
  inited = true;
}
// ---------- главное меню ----------
const menu = { items: ['m-new', 'm-load', 'm-gal', 'm-exit'], sel: 0, confirm: false, bye: false, hero: false, gal: false };
function menuEnabled(id) { return id !== 'm-load' || !!peekSave(); }
function menuRender() {
  const sv = peekSave();
  $('m-load').disabled = !sv;
  $('m-save').textContent = sv ? 'СТРИГ. ' + fmt(sv.sheared || 0) + ' · АК45 ' + E.fmtMass(sv.delivered || 0) + (sv.flags && sv.flags.dev ? ' · С ЧИТАМИ' : '') : newerSave() ? 'СОХРАНЕНИЕ ИЗ НОВОЙ ВЕРСИИ ИГРЫ: ОБНОВИТЕ СТРАНИЦУ (CTRL+F5)' : hasOldSave() ? 'СТАРОЕ СОХРАНЕНИЕ ЦЕЛО, НО V3 НАЧИНАЕТСЯ С НОВОЙ ИГРЫ' : 'НЕТ СОХРАНЕНИЯ';
  menu.items.forEach((id, i) => $(id).classList.toggle('sel', i === menu.sel && !menu.confirm));
  $('m-confirm-note').textContent = !sv && newerSave() ? 'СОХРАНЕНИЕ НОВОЙ ВЕРСИИ НЕ СОТРЁТСЯ: ОНО БУДЕТ ОТЛОЖЕНО' : 'ТЕКУЩЕЕ СОХРАНЕНИЕ БУДЕТ СТЁРТО';
  $('m-confirm').classList.toggle('hidden', !menu.confirm);
  $('menu').classList.toggle('hidden', menu.confirm);
}
function menuMove(d) {
  for (let k = 0; k < menu.items.length; k++) { menu.sel = (menu.sel + d + menu.items.length) % menu.items.length; if (menuEnabled(menu.items[menu.sel])) break; }
  menuRender();
}
function begin(mode, hero) {
  if (started) return;
  if (mode === 'load' && !peekSave()) return;
  if (mode === 'new') { try {
    // сохранение новее игры не стираем: откладываем в отдельный ключ, его подхватит обновлённая версия вручную
    if (newerSave()) localStorage.setItem(SAVE_KEY + '.newer', localStorage.getItem(SAVE_KEY));
    localStorage.removeItem(SAVE_KEY); localStorage.removeItem(BAK_KEY); } catch (e) {} }
  menu.confirm = false; initWorld();
  if (mode === 'new') S.tutorial = { step: 0, done: false, sold: false, shop: false, mail: false };
  if (mode === 'new') S.hero = hero && hero.name ? { name: cleanName(hero.name, 14, 'Стригаль'), gender: hero.gender === 'f' ? 'f' : 'm', model: Math.max(0, Math.min(4, hero.model | 0)) } : { name: 'Стригаль', gender: 'm', model: 0 };
  document.body.classList.add('playing'); start();
}
// ---------- экран персонажа (имя и пол) ----------
let heroG = 'm';
let heroM = 0;
function heroPick(g) {
  heroG = g; document.querySelectorAll('#hero-gender .mbtn').forEach(b => b.classList.toggle('sel', b.dataset.g === g));
  $('hero-models').innerHTML = HEROES[g].map((m, i) => `<button class="hm${i === heroM ? ' sel' : ''}" data-m="${i}"><img src="${heroURL(g, i)}" alt=""><span>${m.n}</span></button>`).join('');
  $('hero-pic').src = heroURL(g, heroM); $('hero-mname').textContent = HEROES[g][heroM].n.toUpperCase();
}
$('hero-models').addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (b) { heroM = +b.dataset.m; heroPick(heroG); } });
function showHero() { menu.confirm = false; menuRender(); menu.hero = true; $('hero').classList.remove('hidden'); heroPick(heroG); const i = $('hero-name'); i.value = ''; setTimeout(() => i.focus(), 30); }
function heroBack() { menu.hero = false; $('hero').classList.add('hidden'); }
function heroOk() {
  const name = cleanName($('hero-name').value, 14, heroG === 'f' ? 'Марфа' : 'Фёдор'), h = { name, gender: heroG, model: heroM };
  menu.hero = false; $('hero').classList.add('hidden');
  const txH = str => str.replace(/\{имя\}/g, h.name).replace(/\{([^{}|]+)\|([^{}|]+)\}/g, (m, a, b) => h.gender === 'f' ? b : a);
  Comic.start(h, () => begin('new', h), txH, 'intro');            // комикс-вступление, затем игра
}
$('comic-next').addEventListener('click', () => Comic.next()); $('comic-skip').addEventListener('click', () => Comic.finish());
document.querySelectorAll('#hero-gender .mbtn').forEach(b => b.addEventListener('click', () => heroPick(b.dataset.g)));
$('hero-ok').addEventListener('click', heroOk); $('hero-back').addEventListener('click', heroBack);
$('hero-name').addEventListener('keydown', e => { if (e.code === 'Enter') { e.preventDefault(); heroOk(); } else if (e.code === 'Escape') { e.preventDefault(); heroBack(); } });
function menuNew() { if (peekSave() || newerSave()) { menu.confirm = true; menuRender(); } else showHero(); }
function menuExit() {
  try { window.close(); } catch (e) {}
  // вкладку, открытую пользователем, браузер закрыть скриптом не даёт: показываем экран прощания
  setTimeout(() => { menu.bye = true; $('bye').classList.remove('hidden'); }, 150);
}
function toMenu() { save(); inited = false; location.reload(); }   // прогресс уже записан; перезагрузка возвращает чистое меню
$('m-new').addEventListener('click', menuNew);
$('m-load').addEventListener('click', () => begin('load'));
$('m-exit').addEventListener('click', menuExit);
$('m-yes').addEventListener('click', () => showHero());
$('m-no').addEventListener('click', () => { menu.confirm = false; menuRender(); });
$('bye-back').addEventListener('click', () => { menu.bye = false; $('bye').classList.add('hidden'); });
$('btn-menu').addEventListener('click', toMenu);
$('lock-go').addEventListener('click', e => { e.stopPropagation(); relock(); });
['m-new', 'm-load', 'm-gal', 'm-exit'].forEach((id, i) => $(id).addEventListener('mouseenter', () => { if (menuEnabled(id)) { menu.sel = i; menuRender(); } }));
addEventListener('keydown', e => {
  if (started) return;
  if (menu.hero || Comic.open) return;
  if (menu.gal) { if (e.code === 'Escape' || e.code === 'Enter') { e.preventDefault(); closeGallery(); } return; }          // экран персонажа и комикс обрабатывают клавиши сами
  e.stopImmediatePropagation();   // клавиши меню не должны попадать в игровой обработчик (иначе Enter закроет вводную модалку)
  if (menu.bye) { if (e.code === 'Enter' || e.code === 'Escape') { e.preventDefault(); $('bye-back').click(); } return; }
  if (menu.confirm) { if (e.code === 'KeyY') { e.preventDefault(); showHero(); } else if (e.code === 'Escape' || e.code === 'Enter' || e.code === 'KeyN') { e.preventDefault(); $('m-no').click(); } return; }   // Enter = отмена: стирание только осознанно
  if (e.code === 'ArrowDown' || e.code === 'KeyS') { e.preventDefault(); menuMove(1); }
  else if (e.code === 'ArrowUp' || e.code === 'KeyW') { e.preventDefault(); menuMove(-1); }
  else if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); $(menu.items[menu.sel]).click(); }
}, true);
menu.sel = peekSave() ? 1 : 0;   // есть сохранение: курсор на «Загрузить», иначе на «Новая игра»
menuRender();
fit(); requestAnimationFrame(frame);
addEventListener('beforeunload', save);
window.__game = {
  begin, peekSave, toMenu, menu, S, get ST() { return ST; }, sheep, stations, stationState, sendToStation, context: () => context(), PEN, penDims, nearestReady, buySheep, addSheep, curSheepPrice, SHEEP_KINDS, leash, player, combo, buy, fetchToStation, interact, sell: acceptWool, acceptWool, E, META, enterFinal, exitFinal, finInteract, commitEnding, get inFinal() { return inFinal; }, setFree(v) { FREE = v; syncLockHint(); },
  mouse, get aimed() { return aimed; }, get hov() { return hov; }, camera, scene, renderer, openPanel, closePanel, openMail, closeMail, jump, OBJ, unread,
  decor: () => ({ cube: DECOR, lp: LPX.decor, paths: PATH_RECTS }), applyLook, quests: { accept: acceptQuest, tick: tickQuests, track: qTrack, fill: qFill, unlocked: qUnlocked, finish: finishSheep, list: QUESTS }, get shopOpen() { return shopOpen; }, get mailOpen() { return mailOpen; }, LETTERS, get aff() { return aff; },
};
