'use strict';
/* ============================================================
   СТРИГАЛЬ 8-BIT — основной код: мир, механики, рендер, магазин
   ============================================================ */
const W = 320, H = 180;
const cv = document.getElementById('c');
const ctx = cv.getContext('2d');
ctx.imageSmoothingEnabled = false;

// ---------- палитра (PICO-8 + пара оттенков) ----------
const C = {
  night: '#1d2b53', plum: '#7e2553', green: '#008751', brown: '#ab5236', dgrey: '#5f574f',
  lgrey: '#c2c3c7', white: '#fff1e8', red: '#ff004d', orange: '#ffa300', yellow: '#ffec27',
  lime: '#00e436', blue: '#29adff', lav: '#83769c', pink: '#ff77a8', peach: '#ffccaa',
  grass2: '#12a156', wood: '#8a4326', woodL: '#c97a4a', hay: '#c9a04a', hay2: '#a8832f', dirt: '#d9b77e',
};
const FONT = '8px "Press Start 2P", "Courier New", monospace';

// ---------- сохранение ----------
const SAVE_KEY = 'strigal8bit.v1';
const S = { coins: 0, wool: 0, stock: 0, sheared: 0, levels: {}, happy: 0, flags: {}, muted: false };
function load() {
  try { const j = JSON.parse(localStorage.getItem(SAVE_KEY)); if (j) Object.assign(S, j); } catch (e) {}
}
function save() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) {} }
const lvl = id => S.levels[id] || 0;

// ---------- вычисляемые характеристики ----------
let ST = {};
function calcStats() {
  const t = TOOLS[lvl('tool')];
  const dog = lvl('dog') > 0;
  const happyBonus = dog && S.happy > 0 ? 0.1 + 0.1 * lvl('treats') : 0;
  const auto = lvl('auto') > 0;
  ST = {
    r: t.r * (1 + 0.12 * lvl('wide')),
    speed: t.s * (1 + 0.15 * lvl('sharp')),
    move: 55 * (1 + 0.08 * lvl('legs')),
    cap: 60 + 40 * lvl('str') + CARTS[lvl('cart')].b + 60 * lvl('collar'),
    leash: 1 + lvl('herd'),
    stations: 1 + lvl('stations'),
    price: BREEDS[lvl('breed')].m * (1 + 0.1 * lvl('trade')) * STALLS[lvl('stall')].m *
           SHOPS[lvl('shop')].m * (1 + happyBonus) * (auto ? 1.25 : 1),
    regrow: CFG.REGROW_BASE / (1 + 0.3 * lvl('pasture')),
    penSize: CFG.PEN_START + CFG.PEN_STEP * lvl('pen'),
    golden: 0.02 + 0.01 * lvl('luck') + 0.015 * lvl('nose'),
    helpers: lvl('helper'),
    helperRate: 4 * (auto ? 2 : 1),
    droverInt: lvl('drover') ? DROVER_INT[lvl('drover') - 1] * (auto ? 0.5 : 1) : 0,
    dogInt: lvl('shepherd') ? DOG_INT[lvl('shepherd') - 1] : 0,
    seller: lvl('seller'),
    dog, auto,
  };
}

// ---------- утилиты ----------
const rnd = (a, b) => a + Math.random() * (b - a);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function fmt(n) {
  n = Math.floor(n);
  if (n < 10000) return String(n);
  const u = ['', 'K', 'M', 'B', 'T']; let i = 0, x = n;
  while (x >= 1000 && i < 4) { x /= 1000; i++; }
  return (x >= 100 ? x.toFixed(0) : x.toFixed(1)).replace(/\.0$/, '') + u[i];
}
let seed = 12345;
const srnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;

// ---------- спрайты ----------
function sprite(rows, pal) {
  const c = document.createElement('canvas'); c.width = rows[0].length; c.height = rows.length;
  const g = c.getContext('2d');
  rows.forEach((r, y) => [...r].forEach((ch, x) => { if (pal[ch]) { g.fillStyle = pal[ch]; g.fillRect(x, y, 1, 1); } }));
  return c;
}
function drawSpr(s, x, y, flip) {
  x = Math.round(x); y = Math.round(y);
  if (!flip) { ctx.drawImage(s, x, y); return; }
  ctx.save(); ctx.translate(x + s.width, y); ctx.scale(-1, 1); ctx.drawImage(s, 0, 0); ctx.restore();
}
const PERSON_TOP = ['..hhhh..', '.hhhhhh.', 'HHHHHHHH', '..ffff..', '..fefe..', '..ffff..', '.rrbbrr.', 'frrbbrrf', '.rbbbbr.', '..bbbb..'];
const mkPerson = (shirt, hat, pants) => {
  const pal = { h: hat, H: C.brown, f: C.peach, e: C.night, r: shirt, b: pants, B: C.night };
  return [
    sprite([...PERSON_TOP, '..b..b..', '.BB..BB.'], pal),
    sprite([...PERSON_TOP, '...bb...', '...BB...'], pal),
  ];
};
const SPR = {
  player: mkPerson(C.red, C.orange, C.blue),
  helper: mkPerson(C.lime, C.lgrey, C.plum),
  drover: mkPerson(C.blue, C.brown, C.night),
  seller: mkPerson(C.yellow, C.red, C.dgrey),
};
const DOG_ROWS = ['d.....dd...', '......dddd.', '.dddddddddk', 'ddddddddDDD', '.dddddddDD.', '.d.d...d.d.', '.d.d...d.d.', '.k.k...k.k.'];
SPR.dog = sprite(DOG_ROWS, { d: C.brown, D: C.peach, k: C.night });
const SHEEP_ROWS = ['..WWWWWW....', '.WWWWWWWWhh.', 'WWWWWWWWWhhh', 'WWWWWWWWWWhh', '.WWgWWgWWWh.', '..gggggg....', '..l.l..l.l..', '..l.l..l.l..'];
const SHORN_ROWS = ['............', '............', '...pppppp...', '..ppppppphh.', '..pPppPpphhh', '...pppppphh.', '...l.l..l.l.', '...l.l..l.l.'];
SPR.sheep = sprite(SHEEP_ROWS, { W: C.white, g: C.lgrey, h: C.dgrey, l: C.night });
SPR.gold = sprite(SHEEP_ROWS, { W: C.yellow, g: C.orange, h: C.dgrey, l: C.night });
SPR.shorn = sprite(SHORN_ROWS, { p: C.pink, P: '#e0508a', h: C.dgrey, l: C.night });

// ---------- мир ----------
const PEN = { x1: 12, y1: 26, x2: 120, y2: 164 };
const GATE = { x: 126, y: 143 };
const MARKET = { x: 288, y: 120 };
const BARN = { x: 288, y: 66 };
const stations = [{ x: 138, y: 22 }, { x: 198, y: 22 }, { x: 138, y: 72 }, { x: 198, y: 72 }]
  .map((d, i) => ({ ...d, i, sheep: null, incoming: null, work: 0 }));
const COLS = 8, ROWS = 5, CELL = 4;
const isCorner = (cx, cy) => (cx === 0 || cx === COLS - 1) && (cy === 0 || cy === ROWS - 1);
const slotCenter = st => ({ x: st.x + 26, y: st.y + 18 });

const sheep = [], leash = [], floaters = [], parts = [];
const player = { x: 150, y: 140, face: 1, anim: 0, moving: false };
const dog = { x: 140, y: 146, face: 1, anim: 0, moving: false };
const timers = { drover: 0, dog: 0, seller: 0, courier: 0, save: 0, snip: 0, hint: 0 };

function randPen() { return { x: rnd(PEN.x1 + 6, PEN.x2 - 14), y: rnd(PEN.y1 + 4, PEN.y2 - 12) }; }
function newSheep(ready = true) {
  const p = randPen();
  return { x: p.x, y: p.y, tx: p.x, ty: p.y, state: 'pen', ready, golden: false, wait: rnd(0, 3),
           regrow: ready ? 0 : rnd(5, 40), hop: rnd(0, 6), face: Math.random() < 0.5 ? 1 : -1, cells: null, st: null };
}
function syncPen() { while (sheep.length < ST.penSize) sheep.push(newSheep()); }

function spawnParts(x, y, n, colors, spd = 30, life = 0.6) {
  for (let i = 0; i < n; i++)
    parts.push({ x, y, vx: rnd(-spd, spd), vy: rnd(-spd * 1.4, -spd * 0.2), life: rnd(life * 0.6, life), c: colors[(Math.random() * colors.length) | 0] });
}
function floater(x, y, text, color = C.white) { floaters.push({ x, y, text, color, life: 1.2 }); }

// ---------- ввод ----------
const keys = {}, mouse = { x: 0, y: 0, down: false, in: false };
let started = false, shopOpen = false, modalOpen = false;
addEventListener('keydown', e => {
  if (!started) return;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
  keys[e.code] = true;
  if (e.repeat) return;
  if (modalOpen) { if (e.code === 'Enter' || e.code === 'Space' || e.code === 'Escape') closeModal(); return; }
  if (e.code === 'KeyU' || e.code === 'Tab') toggleShop();
  else if (e.code === 'Escape' && shopOpen) toggleShop(false);
  else if (e.code === 'KeyM') { Sound.toggle(); S.muted = Sound.muted; toast(Sound.muted ? 'ЗВУК ВЫКЛ' : 'ЗВУК ВКЛ'); }
  else if (!shopOpen) {
    if (e.code === 'KeyE' || e.code === 'Space') interact();
    else if (e.code === 'KeyF') petDog();
    else if (e.code === 'KeyQ') releaseLeash();
  }
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; mouse.down = false; });
function setMouse(e) {
  const r = cv.getBoundingClientRect();
  mouse.x = (e.clientX - r.left) * W / r.width; mouse.y = (e.clientY - r.top) * H / r.height;
}
cv.addEventListener('mousemove', e => { setMouse(e); mouse.in = true; });
cv.addEventListener('mouseleave', () => { mouse.in = false; });
cv.addEventListener('mousedown', e => { setMouse(e); if (e.button === 0) mouse.down = true; });
addEventListener('mouseup', () => { mouse.down = false; });
cv.addEventListener('contextmenu', e => e.preventDefault());

// ---------- действия ----------
function woolValue() { return (S.wool + S.stock) * ST.price; }
function sell(fromBag = true, at = MARKET) {
  const amount = (fromBag ? S.wool : 0) + S.stock;
  if (amount <= 0) return false;
  const coins = amount * ST.price;
  S.coins += coins; if (fromBag) S.wool = 0; S.stock = 0;
  floater(at.x - 12, at.y - 20, '+' + fmt(coins), C.yellow);
  spawnParts(at.x, at.y - 10, 8, [C.yellow, C.orange], 40, 0.8);
  Sound.coin();
  return true;
}
function freeStation(near) {
  let best = null, bd = 1e9;
  for (let i = 0; i < ST.stations; i++) {
    const st = stations[i]; if (st.sheep || st.incoming) continue;
    const d = near ? dist(near, slotCenter(st)) : i;
    if (d < bd) { bd = d; best = st; }
  }
  return best;
}
function nearestReady() {
  let best = null, bd = 20;
  for (const s of sheep) if (s.state === 'pen' && s.ready) { const d = dist(player, { x: s.x + 6, y: s.y + 4 }); if (d < bd) { bd = d; best = s; } }
  return best;
}
function sendToStation(sh, st) { sh.state = 'walk'; sh.st = st; st.incoming = sh; }
function fetchToStation() {
  const st = freeStation(); if (!st) return false;
  const ready = sheep.filter(s => s.state === 'pen' && s.ready);
  if (!ready.length) return false;
  sendToStation(ready[(Math.random() * ready.length) | 0], st);
  return true;
}
function releaseLeash() {
  if (!leash.length) return;
  leash.forEach(s => { s.state = 'leave'; s.tx = randPen().x; s.ty = randPen().y; s.keepReady = true; });
  leash.length = 0; toast('ОВЦЫ ОТПУЩЕНЫ');
}
function petDog() {
  if (!ST.dog) return;
  if (dist(player, dog) > 28) { toast('ПЁС СЛИШКОМ ДАЛЕКО'); return; }
  S.happy = Math.min(100, S.happy + 35);
  spawnParts(dog.x + 5, dog.y - 2, 6, [C.pink, C.red], 22, 0.9);
  floater(dog.x, dog.y - 14, 'ГАВ!', C.pink); Sound.pet();
}
function context() {
  const p = player;
  if (dist(p, MARKET) < 32) return { label: woolValue() > 0 ? `ПРОДАТЬ ШЕРСТЬ (+${fmt(woolValue())})` : 'НЕЧЕГО ПРОДАВАТЬ', act: () => { if (!sell()) { Sound.error(); toast('МЕШОК ПУСТ'); } } };
  if (dist(p, BARN) < 32) return { label: 'УЛУЧШЕНИЯ', act: () => toggleShop(true) };
  if (leash.length) {
    const st = freeStation(p);
    if (st && dist(p, slotCenter(st)) < 38) return { label: 'ПОСТАВИТЬ ОВЦУ НА СТАНЦИЮ', act: () => {
      const sh = leash.shift(); sendToStation(sh, st); Sound.place(); } };
  }
  if (leash.length < ST.leash) {
    const sh = nearestReady();
    if (sh) return { label: `ВЗЯТЬ ОВЦУ (${leash.length + 1}/${ST.leash})`, sh, act: () => {
      sh.state = 'leash'; leash.push(sh); Sound.grab(); floater(sh.x, sh.y - 8, 'БЭ!', C.white); } };
  }
  return null;
}
function interact() { const c = context(); if (c) c.act(); }

// ---------- обновление ----------
function update(dt) {
  calcStats();
  syncPen();
  const modal = shopOpen || modalOpen;

  // игрок
  let dx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  let dy = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
  player.moving = !modal && (dx || dy);
  if (player.moving) {
    const l = Math.hypot(dx, dy);
    player.x += dx / l * ST.move * dt; player.y += dy / l * ST.move * dt;
    if (dx) player.face = dx > 0 ? 1 : -1;
    player.anim += dt * 9;
  }
  player.x = Math.max(6, Math.min(W - 14, player.x));
  player.y = Math.max(14, Math.min(H - 16, player.y));

  // пёс
  if (ST.dog) {
    const tx = player.x - player.face * 12, ty = player.y + 6;
    const d = Math.hypot(tx - dog.x, ty - dog.y);
    dog.moving = d > 6;
    if (dog.moving) {
      const sp = Math.min(d * 4, ST.move * 1.25);
      dog.x += (tx - dog.x) / d * sp * dt; dog.y += (ty - dog.y) / d * sp * dt;
      dog.face = tx > dog.x ? 1 : -1; dog.anim += dt * 12;
    }
    S.happy = Math.max(0, S.happy - (100 / 60) * (1 - 0.25 * lvl('treats')) * dt);
  }

  // овцы
  for (const sh of sheep) {
    sh.hop += dt * 8;
    if (sh.state === 'pen') {
      if (!sh.ready) {
        sh.regrow -= dt;
        if (sh.regrow <= 0) {
          sh.ready = true; sh.golden = Math.random() < ST.golden;
          if (sh.golden) { spawnParts(sh.x + 6, sh.y + 2, 10, [C.yellow, C.white], 30, 0.9); }
        }
      }
      sh.wait -= dt;
      if (sh.wait <= 0) { const p = randPen(); sh.tx = p.x; sh.ty = p.y; sh.wait = rnd(2, 6); }
      stepToward(sh, sh.tx, sh.ty, 9, dt);
      if (sh.golden && Math.random() < dt * 3) spawnParts(sh.x + rnd(0, 12), sh.y + rnd(0, 6), 1, [C.yellow, C.white], 8, 0.5);
    } else if (sh.state === 'walk') {
      const c = slotCenter(sh.st);
      if (stepToward(sh, c.x - 6, c.y - 4, 48, dt)) {
        sh.state = 'station'; sh.st.sheep = sh; sh.st.incoming = null;
        sh.cells = Array.from({ length: COLS * ROWS }, (_, i) => (isCorner(i % COLS, (i / COLS) | 0) ? 0 : 1));
      }
    } else if (sh.state === 'leave') {
      if (stepToward(sh, sh.tx, sh.ty, 50, dt)) {
        sh.state = 'pen'; sh.wait = rnd(1, 3);
        if (!sh.keepReady) { sh.ready = false; sh.golden = false; sh.regrow = ST.regrow * rnd(0.8, 1.2); }
        sh.keepReady = false;
      }
    }
  }
  // овцы на поводке
  leash.forEach((sh, i) => {
    const tgt = i === 0 ? { x: player.x - player.face * 3, y: player.y + 4 } : { x: leash[i - 1].x + 2, y: leash[i - 1].y };
    const d = Math.hypot(tgt.x - sh.x, tgt.y - sh.y);
    if (d > 11) { const k = Math.min(1, dt * 7); sh.x += (tgt.x - sh.x) / d * (d - 11) * k; sh.y += (tgt.y - sh.y) / d * (d - 11) * k; }
    if (Math.abs(tgt.x - sh.x) > 1) sh.face = tgt.x > sh.x ? 1 : -1;
  });

  // стрижка мышью
  if (mouse.down && !modal) shearByMouse(dt);

  // автоматизация
  if (ST.helpers > 0) autoShear(dt);
  if (ST.droverInt) { timers.drover += dt; if (timers.drover >= ST.droverInt) { timers.drover = 0; fetchToStation(); } }
  if (ST.dogInt) { timers.dog += dt; if (timers.dog >= ST.dogInt) { timers.dog = 0; if (fetchToStation()) { floater(dog.x, dog.y - 14, 'ГАВ!', C.pink); Sound.bark(); } } }
  if (ST.seller >= 1) { timers.seller += dt; if (timers.seller >= 4) { timers.seller = 0; if (S.stock > 0) sell(false); } }
  if (ST.seller >= 2) { timers.courier += dt; if (timers.courier >= 6) { timers.courier = 0; if (S.wool > 0) sell(true); } }

  // освобождение станций
  for (const st of stations) if (st.sheep && st.sheep.cells.every(c => c <= 0)) finishSheep(st);

  // частицы и надписи
  for (const p of parts) { p.life -= dt; p.vy += 90 * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
  for (let i = parts.length - 1; i >= 0; i--) if (parts[i].life <= 0) parts.splice(i, 1);
  for (const f of floaters) { f.life -= dt; f.y -= 14 * dt; }
  for (let i = floaters.length - 1; i >= 0; i--) if (floaters[i].life <= 0) floaters.splice(i, 1);

  timers.snip -= dt; timers.hint -= dt;
  timers.save += dt; if (timers.save > 5) { timers.save = 0; save(); }
  if (S.sheared >= CFG.FLOCK_TOTAL && !S.flags.won) {
    S.flags.won = true; Sound.win();
    showModal('ВСЁ СТАДО ОСТРИЖЕНО!', `Вы острижены ${CFG.FLOCK_TOTAL} овец. Деревня гордится вами!<br>Игра продолжается — копите на ${S.flags.autoDone ? 'новые рекорды' : 'АВТОФЕРМУ'}.`);
  }
}
function stepToward(o, tx, ty, speed, dt) {
  const d = Math.hypot(tx - o.x, ty - o.y);
  if (d < 1.2) return true;
  const m = Math.min(d, speed * dt);
  o.x += (tx - o.x) / d * m; o.y += (ty - o.y) / d * m;
  if (Math.abs(tx - o.x) > 0.5) o.face = tx > o.x ? 1 : -1;
  return d - m < 1.2;
}
function cellCenter(st, i) { return { x: st.x + 10 + (i % COLS) * CELL + 2, y: st.y + 8 + ((i / COLS) | 0) * CELL + 2 }; }

function shearByMouse(dt) {
  let blocked = false, cut = false;
  for (let k = 0; k < ST.stations; k++) {
    const st = stations[k], sh = st.sheep; if (!sh) continue;
    const m = { x: mouse.x, y: mouse.y };
    if (m.x < st.x + 2 || m.x > st.x + 54 || m.y < st.y + 2 || m.y > st.y + 38) { if (dist(m, slotCenter(st)) > ST.r + 28) continue; }
    for (let i = 0; i < sh.cells.length; i++) {
      if (sh.cells[i] <= 0) continue;
      if (dist(m, cellCenter(st, i)) > ST.r + 1.5) continue;
      if (S.wool >= ST.cap) { blocked = true; continue; }
      cut = true;
      sh.cells[i] -= ST.speed * dt;
      if (sh.cells[i] <= 0) {
        const v = CFG.CELL_WOOL * (sh.golden ? CFG.GOLD_MULT : 1);
        S.wool = Math.min(ST.cap, S.wool + v);
        const c = cellCenter(st, i);
        spawnParts(c.x, c.y, 3, sh.golden ? [C.yellow, C.orange] : [C.white, C.lgrey], 25, 0.5);
        if (timers.snip <= 0) { Sound.snip(); timers.snip = 0.06; }
        if (sh.golden) Sound.gold();
      }
    }
  }
  if (blocked && !cut && timers.hint <= 0) { timers.hint = 2; toast('МЕШОК ПОЛОН — ОТНЕСИТЕ ШЕРСТЬ НА РЫНОК!'); Sound.error(); }
}
function autoShear(dt) {
  let budget = ST.helpers * ST.helperRate * dt;
  for (let k = 0; k < ST.stations && budget > 0; k++) {
    const st = stations[k], sh = st.sheep; if (!sh) continue;
    for (let i = 0; i < sh.cells.length && budget > 0; i++) {
      if (sh.cells[i] <= 0) continue;
      const take = Math.min(budget, sh.cells[i]);
      sh.cells[i] -= take; budget -= take; st.work = 0.15;
      if (sh.cells[i] <= 0) {
        S.stock += CFG.CELL_WOOL * (sh.golden ? CFG.GOLD_MULT : 1);
        const c = cellCenter(st, i); spawnParts(c.x, c.y, 2, [C.white, C.lgrey], 20, 0.4);
      }
    }
  }
}
function finishSheep(st) {
  const sh = st.sheep; st.sheep = null; sh.cells = null;
  sh.state = 'leave'; const p = randPen(); sh.tx = p.x; sh.ty = p.y;
  S.sheared++;
  spawnParts(sh.x + 6, sh.y + 2, 6, [C.white, C.pink], 30, 0.7);
}

// ---------- отрисовка ----------
let bg = null, bgStations = -1;
function buildBg() {
  const b = document.createElement('canvas'); b.width = W; b.height = H;
  const g = b.getContext('2d'); seed = 777;
  g.fillStyle = C.green; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 260; i++) { // травинки
    const x = (srnd() * W) | 0, y = (srnd() * H) | 0;
    g.fillStyle = C.grass2; g.fillRect(x, y, 2, 1); g.fillRect(x + 1, y - 1, 1, 1);
  }
  for (let i = 0; i < 40; i++) { // цветы
    g.fillStyle = [C.white, C.yellow, C.pink][(srnd() * 3) | 0];
    g.fillRect((srnd() * W) | 0, (srnd() * H) | 0, 1, 1);
  }
  // тропинки
  g.fillStyle = C.dirt;
  g.fillRect(122, 134, 150, 20); g.fillRect(272, 56, 32, 100); g.fillRect(130, 118, 140, 4);
  for (let i = 0; i < 120; i++) { g.fillStyle = srnd() < 0.5 ? C.hay : C.peach; g.fillRect(122 + ((srnd() * 150) | 0), 134 + ((srnd() * 20) | 0), 1, 1); }
  // загон: солома
  g.fillStyle = C.hay; g.fillRect(PEN.x1 - 4, PEN.y1 - 6, PEN.x2 - PEN.x1 + 12, PEN.y2 - PEN.y1 + 14);
  for (let i = 0; i < 260; i++) { g.fillStyle = srnd() < 0.5 ? C.hay2 : C.dirt; g.fillRect(PEN.x1 - 4 + ((srnd() * 120) | 0), PEN.y1 - 6 + ((srnd() * 150) | 0), 2, 1); }
  // забор
  const fx1 = PEN.x1 - 6, fy1 = PEN.y1 - 8, fx2 = PEN.x2 + 8, fy2 = PEN.y2 + 8;
  const rail = (x, y, w, h) => { g.fillStyle = C.brown; g.fillRect(x, y, w, h); g.fillStyle = C.woodL; g.fillRect(x, y, w, 1); };
  rail(fx1, fy1, fx2 - fx1, 2); rail(fx1, fy2, fx2 - fx1, 2);
  rail(fx1, fy1, 2, fy2 - fy1); rail(fx2, fy1, 2, GATE.y - 11 - fy1); rail(fx2, GATE.y + 11, 2, fy2 - GATE.y - 11);
  g.fillStyle = C.wood;
  for (let x = fx1; x <= fx2; x += 10) { g.fillRect(x, fy1 - 2, 3, 6); g.fillRect(x, fy2 - 2, 3, 6); }
  for (let y = fy1; y <= fy2; y += 10) { g.fillRect(fx1 - 1, y, 4, 3); if (y < GATE.y - 12 || y > GATE.y + 12) g.fillRect(fx2 - 1, y, 4, 3); }
  g.fillRect(fx2 - 1, GATE.y - 13, 4, 4); g.fillRect(fx2 - 1, GATE.y + 10, 4, 4); // столбы ворот
  // кусты и камни
  [[250, 160], [262, 168], [20, 172], [310, 170], [128, 170]].forEach(([x, y]) => {
    g.fillStyle = C.grass2; g.fillRect(x, y, 10, 6); g.fillRect(x + 2, y - 2, 6, 2);
    g.fillStyle = '#006b3f'; g.fillRect(x, y + 4, 10, 2); g.fillStyle = C.red; g.fillRect(x + 3, y + 1, 1, 1); g.fillRect(x + 7, y + 2, 1, 1);
  });
  // амбар (лавка улучшений)
  const bx = 264, by = 12;
  g.fillStyle = C.red; g.fillRect(bx, by + 14, 48, 34);
  g.fillStyle = '#c0003c'; for (let x = bx; x < bx + 48; x += 4) g.fillRect(x, by + 14, 1, 34);
  g.fillStyle = C.night; g.fillRect(bx - 2, by + 6, 52, 4); g.fillRect(bx, by + 2, 48, 6); g.fillRect(bx + 8, by - 2, 32, 4); g.fillRect(bx + 14, by - 5, 20, 3);
  g.fillStyle = C.plum; g.fillRect(bx + 2, by + 10, 44, 4);
  g.fillStyle = C.white; g.fillRect(bx + 14, by + 26, 20, 22);
  g.fillStyle = C.brown; g.fillRect(bx + 16, by + 28, 16, 20);
  g.fillStyle = C.white; for (let i = 0; i < 16; i++) { g.fillRect(bx + 16 + i, by + 28 + (i * 20 / 16 | 0), 1, 1); g.fillRect(bx + 31 - i, by + 28 + (i * 20 / 16 | 0), 1, 1); }
  g.fillStyle = C.yellow; g.fillRect(bx + 20, by + 17, 8, 5);
  // рынок (прилавок)
  const mx = 264, my = 98;
  g.fillStyle = C.wood; g.fillRect(mx + 2, my + 12, 4, 22); g.fillRect(mx + 42, my + 12, 4, 22);
  g.fillStyle = C.woodL; g.fillRect(mx + 2, my + 24, 44, 8); g.fillStyle = C.brown; g.fillRect(mx + 2, my + 30, 44, 4);
  for (let i = 0; i < 12; i++) { g.fillStyle = i % 2 ? C.white : C.red; g.fillRect(mx + i * 4, my + 4, 4, 10); }
  g.fillStyle = C.red; g.fillRect(mx, my, 48, 4);
  for (let i = 0; i < 12; i++) { g.fillStyle = i % 2 ? C.white : C.red; g.fillRect(mx + i * 4, my + 14, 4, 2); }
  g.fillStyle = C.white; g.fillRect(mx + 8, my + 21, 8, 3); g.fillRect(mx + 20, my + 20, 10, 4); g.fillStyle = C.lgrey; g.fillRect(mx + 8, my + 23, 8, 1);
  return b;
}
function txt(s, x, y, color = C.white, align = 'left') {
  ctx.font = FONT; ctx.textBaseline = 'top'; ctx.textAlign = align;
  ctx.fillStyle = C.night; ctx.fillText(s, Math.round(x) + 1, Math.round(y) + 1);
  ctx.fillStyle = color; ctx.fillText(s, Math.round(x), Math.round(y));
}
function drawStationBase(st, unlocked) {
  if (!unlocked) {
    ctx.fillStyle = 'rgba(255,241,232,.35)';
    for (let x = st.x; x < st.x + 56; x += 4) { ctx.fillRect(x, st.y + 4, 2, 1); ctx.fillRect(x, st.y + 37, 2, 1); }
    for (let y = st.y + 4; y < st.y + 38; y += 4) { ctx.fillRect(st.x, y, 1, 2); ctx.fillRect(st.x + 55, y, 1, 2); }
    return;
  }
  ctx.fillStyle = C.wood; ctx.fillRect(st.x, st.y + 4, 56, 34);
  ctx.fillStyle = C.woodL; ctx.fillRect(st.x, st.y + 4, 56, 1);
  ctx.fillStyle = C.brown; for (let y = st.y + 9; y < st.y + 38; y += 6) ctx.fillRect(st.x + 1, y, 54, 1);
  ctx.fillStyle = C.night; ctx.fillRect(st.x, st.y + 38, 56, 1);
}
function drawStationSheep(st) {
  const sh = st.sheep; if (!sh) return;
  const ox = st.x + 10, oy = st.y + 8, gold = sh.golden;
  ctx.fillStyle = C.dgrey; // ноги и голова
  [3, 9, 19, 25].forEach(l => ctx.fillRect(ox + l, oy + 20, 3, 6));
  ctx.fillRect(ox + 32, oy + 5, 8, 8); ctx.fillRect(ox + 33, oy + 3, 3, 3); ctx.fillRect(ox + 38, oy + 3, 3, 3);
  ctx.fillStyle = C.white; ctx.fillRect(ox + 35, oy + 7, 2, 2); ctx.fillStyle = C.night; ctx.fillRect(ox + 36, oy + 8, 1, 1);
  ctx.fillStyle = C.pink; ctx.fillRect(ox + 38, oy + 11, 3, 2);
  for (let i = 0; i < sh.cells.length; i++) {
    const cx = i % COLS, cy = (i / COLS) | 0; if (isCorner(cx, cy)) continue;
    const x = ox + cx * CELL, y = oy + cy * CELL, w = sh.cells[i];
    ctx.fillStyle = C.pink; ctx.fillRect(x, y, CELL, CELL);
    ctx.fillStyle = '#e0508a'; ctx.fillRect(x, y + 3, CELL, 1);
    if (w > 0) {
      const inset = w > 0.66 ? 0 : w > 0.33 ? 1 : 2, n = CELL - inset * 2;
      ctx.fillStyle = gold ? C.yellow : C.white; ctx.fillRect(x + inset, y + inset, n, n);
      ctx.fillStyle = gold ? C.orange : C.lgrey; ctx.fillRect(x + inset, y + inset + n - 1, n, 1); ctx.fillRect(x + inset + n - 1, y + inset, 1, n);
    }
  }
}
function drawPerson(spr, x, y, flip, moving, anim) { drawSpr(spr[moving && (anim | 0) % 2 ? 1 : 0], x, y - (moving && (anim | 0) % 2 ? 1 : 0), flip); }
function drawPenSheep(sh) {
  const bob = sh.state === 'pen' || sh.state === 'leave' || sh.state === 'walk' || sh.state === 'leash' ? Math.abs(Math.sin(sh.hop)) * (sh.state === 'pen' ? 0.4 : 1.2) : 0;
  const spr = !sh.ready && sh.state === 'pen' || sh.state === 'leave' && !sh.keepReady ? SPR.shorn : sh.golden ? SPR.gold : SPR.sheep;
  drawSpr(spr, sh.x, sh.y - bob, sh.face < 0);
}
function render() {
  if (bgStations !== 0 || !bg) { bg = buildBg(); bgStations = 0; }
  ctx.drawImage(bg, 0, 0);

  // станции
  stations.forEach((st, i) => drawStationBase(st, i < ST.stations));
  const drawables = [];
  stations.forEach((st, i) => { if (i < ST.stations) drawables.push([st.y + 20, () => drawStationSheep(st)]); });
  for (const sh of sheep) if (sh.state !== 'station') drawables.push([sh.y + 8, () => drawPenSheep(sh)]);

  // помощники у станций
  for (let i = 0; i < ST.helpers; i++) {
    const st = stations[i % ST.stations], k = (i / ST.stations) | 0;
    const x = st.x + 44 - k * 12, y = st.y + 29, working = st.sheep && st.work > 0;
    drawables.push([y + 12, () => drawPerson(SPR.helper, x, y + (working && (performance.now() / 120 | 0) % 2 ? 1 : 0), true, false, 0)]);
  }
  if (lvl('drover')) drawables.push([160, () => drawPerson(SPR.drover, 132, 126, true, false, 0)]);
  if (lvl('seller')) drawables.push([140, () => drawPerson(SPR.seller, 300, 128, true, false, 0)]);
  if (ST.dog) drawables.push([dog.y + 8, () => {
    const hop = dog.moving ? Math.abs(Math.sin(dog.anim)) * 2 : 0;
    drawSpr(SPR.dog, dog.x, dog.y - hop, dog.face < 0);
    if (S.happy > 0 && (performance.now() / 400 | 0) % 2) { ctx.fillStyle = C.red; ctx.fillRect(dog.x + 4, dog.y - 6, 2, 1); ctx.fillRect(dog.x + 7, dog.y - 6, 2, 1); ctx.fillRect(dog.x + 4, dog.y - 5, 5, 1); ctx.fillRect(dog.x + 5, dog.y - 4, 3, 1); ctx.fillRect(dog.x + 6, dog.y - 3, 1, 1); }
  }]);
  drawables.push([player.y + 12, () => {
    drawPerson(SPR.player, player.x, player.y, player.face < 0, player.moving, player.anim);
  }]);
  drawables.sort((a, b) => a[0] - b[0]).forEach(d => d[1]());

  // подсказка над овцой, которую можно взять
  const ctxInfo = context();
  if (ctxInfo && ctxInfo.sh) {
    const s = ctxInfo.sh, by = Math.sin(performance.now() / 150) * 1.5;
    ctx.fillStyle = C.yellow; ctx.fillRect(s.x + 4, s.y - 8 + by, 5, 1); ctx.fillRect(s.x + 5, s.y - 7 + by, 3, 1); ctx.fillRect(s.x + 6, s.y - 6 + by, 1, 1);
  }

  // вывески
  txt('ЛАВКА', 288, 28, C.white, 'center');
  txt('РЫНОК', 288, 134, C.white, 'center');
  txt('ЗАГОН', 66, 1, C.white, 'center');

  // частицы
  for (const p of parts) { ctx.fillStyle = p.c; ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 1); }
  for (const f of floaters) { ctx.globalAlpha = Math.min(1, f.life * 2); txt(f.text, f.x, f.y, f.color); ctx.globalAlpha = 1; }

  // подсказка действия
  if (ctxInfo && !shopOpen && !modalOpen) {
    const s = `[E] ${ctxInfo.label}`;
    ctx.font = FONT; const w = ctx.measureText(s).width + 8;
    ctx.fillStyle = 'rgba(29,43,83,.85)'; ctx.fillRect(160 - w / 2, 168, w, 11);
    txt(s, 160, 170, C.white, 'center');
  } else if (ST.dog && !shopOpen && dist(player, dog) < 24) {
    txt('[F] ПОГЛАДИТЬ ПСА', 160, 170, C.pink, 'center');
  }

  // курсор-кисть
  if (mouse.in && !shopOpen && !modalOpen) {
    const r = Math.round(ST.r);
    ctx.strokeStyle = mouse.down ? C.red : C.yellow; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(Math.round(mouse.x) + 0.5, Math.round(mouse.y) + 0.5, r, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = mouse.down ? C.red : C.yellow; ctx.fillRect(Math.round(mouse.x), Math.round(mouse.y), 1, 1);
  }
  for (const st of stations) if (st.work > 0) st.work -= 0.016;
}

// ---------- интерфейс (DOM) ----------
const $ = id => document.getElementById(id);
function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.classList.remove('show'); void t.offsetWidth; t.classList.add('show');
}
function showModal(title, html) {
  modalOpen = true; $('modal-title').textContent = title; $('modal-body').innerHTML = html; $('modal').classList.remove('hidden');
}
function closeModal() { modalOpen = false; $('modal').classList.add('hidden'); }
$('modal-ok').addEventListener('click', closeModal);

let curCat = 'tools';
function toggleShop(force) {
  shopOpen = force === undefined ? !shopOpen : force;
  $('shop').classList.toggle('hidden', !shopOpen);
  if (shopOpen) renderShop();
  Sound.place();
}
function buy(id) {
  const it = ITEMS.find(i => i.id === id), l = lvl(id);
  if (!it || l >= it.max || (it.req && it.req())) return;
  const cost = it.cost(l);
  if (S.coins < cost) { Sound.error(); return; }
  S.coins -= cost; S.levels[id] = l + 1; Sound.buy();
  calcStats(); syncPen();
  if (id === 'dog') { dog.x = player.x - 12; dog.y = player.y + 6; S.happy = 50; toast('ПЁС СО ВАМИ! ГЛАДЬТЕ ЕГО [F]'); }
  if (id === 'auto') {
    S.flags.autoDone = true; closeShopForModal();
    showModal('АВТОФЕРМА ЗАПУЩЕНА!', 'Теперь ферма работает сама: подмастерья стригут, погонщик подаёт овец, продавец продаёт.<br>Можно просто смотреть — или стричь самому ещё быстрее.');
    Sound.win();
  }
  save(); renderShop();
}
function closeShopForModal() { shopOpen = false; $('shop').classList.add('hidden'); }
function renderShop() {
  const tabs = CATS.map(c => {
    const aff = ITEMS.some(i => i.cat === c.id && lvl(i.id) < i.max && !(i.req && i.req()) && S.coins >= i.cost(lvl(i.id)));
    return `<button class="tab${c.id === curCat ? ' on' : ''}" data-cat="${c.id}">${c.label}${aff ? '<b>!</b>' : ''}</button>`;
  }).join('');
  const list = ITEMS.filter(i => i.cat === curCat).map(it => {
    const l = lvl(it.id), maxed = l >= it.max, lock = !maxed && it.req ? it.req() : null;
    const cost = maxed ? 0 : it.cost(l), can = !maxed && !lock && S.coins >= cost;
    const pips = it.max <= 12 ? Array.from({ length: it.max }, (_, k) => `<i class="${k < l ? 'on' : ''}"></i>`).join('') : '';
    return `<div class="item${can ? ' can' : ''}${maxed ? ' maxed' : ''}">
      <div class="ih"><span class="nm">${it.name}</span><span class="pips">${pips}</span></div>
      <div class="now">СЕЙЧАС: ${it.now(l)}</div>
      ${maxed ? '<div class="nx">МАКСИМУМ</div>' : `<div class="nx">ДАЛЕЕ: ${it.next(l)}</div>`}
      <button class="buy" data-id="${it.id}" ${can ? '' : 'disabled'}>${maxed ? 'МАКС' : lock ? lock : 'КУПИТЬ ' + fmt(cost)}</button>
    </div>`;
  }).join('');
  $('shop-tabs').innerHTML = tabs; $('shop-list').innerHTML = list;
  $('shop-coins').textContent = fmt(S.coins);
}
$('shop').addEventListener('click', e => {
  const t = e.target.closest('[data-cat]'); if (t) { curCat = t.dataset.cat; renderShop(); Sound.place(); return; }
  const b = e.target.closest('[data-id]'); if (b && !b.disabled) buy(b.dataset.id);
  if (e.target.id === 'shop-close') toggleShop(false);
  if (e.target.id === 'reset') { if (confirm('Стереть весь прогресс?')) { try { localStorage.removeItem(SAVE_KEY); } catch (er) {} location.reload(); } }
});
$('btn-shop').addEventListener('click', () => toggleShop());
$('btn-sound').addEventListener('click', () => { Sound.toggle(); S.muted = Sound.muted; $('btn-sound').textContent = Sound.muted ? 'ЗВУК: ВЫКЛ' : 'ЗВУК: ВКЛ'; });

let hudT = 0;
function updateHUD(dt) {
  hudT -= dt; if (hudT > 0) return; hudT = 0.1;
  $('h-coins').textContent = fmt(S.coins);
  $('h-bag').textContent = `${fmt(S.wool)}/${fmt(ST.cap)}` + (S.stock > 0 ? ` +${fmt(S.stock)}` : '');
  $('h-bag').parentElement.classList.toggle('full', S.wool >= ST.cap);
  $('h-leash').textContent = `${leash.length}/${ST.leash}`;
  $('h-ready').textContent = sheep.filter(s => s.state === 'pen' && s.ready).length;
  $('h-sheared').textContent = `${fmt(S.sheared)}/${CFG.FLOCK_TOTAL}`;
  $('h-tool').textContent = TOOLS[lvl('tool')].n.toUpperCase();
  $('h-happy-wrap').style.display = ST.dog ? '' : 'none';
  $('h-happy').style.width = S.happy + '%';
  $('h-auto').style.display = ST.auto ? '' : 'none';
  if (shopOpen) renderShop();
}

// ---------- запуск ----------
function fit() {
  const hud = $('hud').offsetHeight;
  const s = Math.max(1, Math.floor(Math.min(innerWidth / W, (innerHeight - hud - 4) / H) * 4) / 4);
  const stage = $('stage'); stage.style.width = W * s + 'px'; stage.style.height = H * s + 'px';
  $('hud').style.width = W * s + 'px';
}
addEventListener('resize', fit);

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (started) { update(dt); updateHUD(dt); }
  render();
  requestAnimationFrame(frame);
}
function start() {
  if (started) return; started = true;
  $('title').classList.add('hidden'); Sound.setMuted(!!S.muted); Sound.init();
  $('btn-sound').textContent = Sound.muted ? 'ЗВУК: ВЫКЛ' : 'ЗВУК: ВКЛ';
}
load(); calcStats(); syncPen();
if (S.coins > 0 || S.sheared > 0) $('title-start').textContent = 'НАЖМИТЕ ЛЮБУЮ КЛАВИШУ, ЧТОБЫ ПРОДОЛЖИТЬ';
$('title').addEventListener('mousedown', start);
addEventListener('keydown', e => { if (!started) { e.preventDefault(); start(); } }, true);
fit();
requestAnimationFrame(frame);
addEventListener('beforeunload', save);
window.__game = { S, get ST() { return ST; }, sheep, stations, leash, player, buy, fetchToStation, interact, sell };
