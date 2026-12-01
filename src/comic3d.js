'use strict';
/* ============================================================
   СТРИГАЛЬ 3D — комикс-вступление. Шесть кадров в пиксель-арте, нарисованных кодом на canvas 256×144.
   Comic.start(hero, onDone): hero = { name, gender }; onDone вызывается после последнего кадра или пропуска.
   Управление: Пробел, Enter, → или клик — дальше; Esc или кнопка — пропустить.
   ============================================================ */
const Comic = (() => {
  const W = 256, H = 144;
  const px = (g, x, y, w, h, c) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };
  const spr = (g, rows, x, y, s, pal) => rows.forEach((r, j) => [...r].forEach((ch, i) => { const c = (pal || ICON_PAL)[ch]; if (c) px(g, x + i * s, y + j * s, s, s, c); }));
  const text = (g, t, x, y, size, color, align = 'center', shadow) => {
    g.font = `${size}px "Press Start 2P", monospace`; g.textAlign = align; g.textBaseline = 'middle';
    if (shadow) { g.fillStyle = shadow; g.fillText(t, x + 1, y + 1); }
    g.fillStyle = color; g.fillText(t, x, y);
  };
  const SP = {
    post:  ['..bbbb....', '.bbbbbb...', '..aaaa....', '..akka....', '..aaaa....', '.bbbbbbb..', 'bbbbbbbbn.', 'bbbbbbbnnn', '.bbbbbbnn.', '..bb.bb...', '..bb.bb...', '.nn..nn...'],
    elder: ['..vvvvvv..', '.vvvvvvvv.', '..gggggg..', '.gaaaaaag.', '.gakaakag.', '.gaaaaaag.', '.gwwwwwwg.', '..wwwwww..', '.eeeeeeee.', 'eeeeeeeeee', 'ee.eeee.ee', '..ee..ee..', '..nn..nn..'],
    sheep: ['..........', '..wwww....', '.wwwwwwdd.', 'wwwwwwwddd', 'wwwwwwwdd.', '.wwwwww...', '..k.k.k...', '..k.k.k...'],
  };
  const sky = (g, t, cols = ['#8fd3ff', '#a8e0ff']) => { px(g, 0, 0, W, H, cols[0]); px(g, 0, 40, W, 30, cols[1]); for (let i = 0; i < 3; i++) { const x = ((t * (6 + i * 3) + i * 90) % (W + 60)) - 40, y = 14 + i * 13; px(g, x, y, 30, 7, '#fff1e8'); px(g, x + 6, y - 4, 18, 5, '#fff1e8'); } };
  const hills = (g, base, col, amp, f, off = 0) => { for (let x = 0; x < W; x++) { const h = base - Math.round(amp * Math.sin((x + off) / f)); px(g, x, h, 1, H - h, col); } };
  const hero = (g, h, x, y, s) => { g.imageSmoothingEnabled = false; g.drawImage(heroCanvas(h.gender === 'f' ? 'f' : 'm', h.model | 0), Math.round(x), Math.round(y), 12 * s, 16 * s); };

  const SCENES = [
    // 1. письмо
    (g, t, h) => {
      px(g, 0, 0, W, 100, '#e8d5b0'); for (let x = 0; x < W; x += 16) px(g, x, 0, 8, 100, '#dcc79c');
      px(g, 0, 100, W, 44, '#a8832f'); for (let x = 0; x < W; x += 26) px(g, x, 100, 2, 44, '#8f6f26'); px(g, 0, 100, W, 3, '#5f574f');
      px(g, 92, 8, 66, 92, '#7e2553'); px(g, 96, 12, 58, 88, '#ab5236'); px(g, 104, 20, 18, 30, '#8a4326'); px(g, 128, 20, 18, 30, '#8a4326'); px(g, 104, 58, 18, 30, '#8a4326'); px(g, 128, 58, 18, 30, '#8a4326'); px(g, 144, 56, 4, 4, '#ffec27');
      hero(g, h, 28, 36, 4); spr(g, SP.post, 176, 40, 5);
      const by = Math.sin(t * 3) * 2; px(g, 126, 70 + by, 40, 26, '#000'); px(g, 124, 68 + by, 40, 26, '#fff1e8'); px(g, 124, 68 + by, 40, 2, '#ff77a8'); px(g, 124, 92 + by, 40, 2, '#ff77a8'); px(g, 138, 76 + by, 12, 10, '#ff004d'); px(g, 141, 79 + by, 6, 4, '#ff77a8');
      for (let i = 0; i < 6; i++) if (Math.sin(t * 5 + i * 2) > 0.2) px(g, 112 + ((i * 29) % 60), 58 + ((i * 17) % 40), 2, 2, '#ffec27');
    },
    // 2. дорога в Овсянку
    (g, t) => {
      sky(g, t); px(g, 196, 18, 18, 18, '#ffec27'); px(g, 192, 22, 26, 10, '#ffec27'); hills(g, 92, '#0b7a41', 12, 26, 40); hills(g, 100, '#12a156', 10, 20, 0);
      px(g, 0, 108, W, 36, '#12a156'); px(g, 0, 98, W, 22, '#5f574f'); px(g, 0, 98, W, 2, '#c2c3c7'); px(g, 0, 118, W, 2, '#c2c3c7');
      for (let x = -((t * 40) % 32); x < W; x += 32) px(g, x, 108, 16, 2, '#ffec27');
      const bx = ((t * 14) % (W + 120)) - 90, bb = Math.round(Math.sin(t * 9) * 1);
      px(g, bx, 72 + bb, 84, 28, '#ffa300'); px(g, bx + 2, 70 + bb, 80, 4, '#ffec27'); px(g, bx, 92 + bb, 84, 3, '#7e2553');
      for (let i = 0; i < 5; i++) px(g, bx + 6 + i * 15, 76 + bb, 11, 10, '#7df9ff'); px(g, bx + 70, 76 + bb, 12, 18, '#7df9ff');
      px(g, bx + 10, 98, 12, 12, '#1d2b53'); px(g, bx + 56, 98, 12, 12, '#1d2b53'); px(g, bx + 14, 102, 4, 4, '#c2c3c7'); px(g, bx + 60, 102, 4, 4, '#c2c3c7');
      px(g, 214, 62, 4, 40, '#ab5236'); px(g, 170, 50, 80, 20, '#000'); px(g, 168, 48, 80, 20, '#1d2b53'); px(g, 168, 48, 80, 2, '#ffec27'); px(g, 168, 66, 80, 2, '#ffec27'); text(g, 'ОВСЯНКА', 208, 58, 7, '#ffec27');
    },
    // 3. ферма
    (g, t) => {
      sky(g, t, ['#a8c7ff', '#cfe3ff']); hills(g, 96, '#0b7a41', 9, 24, 20); px(g, 0, 104, W, 40, '#12a156');
      for (let i = 0; i < 40; i++) px(g, (i * 61) % W, 108 + (i * 13) % 34, 2, 3, '#0b7a41');
      for (let r = 0; r < 52; r++) px(g, 22 + r * 0.12, 54 + r, 100, 1, r % 6 === 0 ? '#c0003c' : '#e8004a');            // покосившийся сарай
      for (let r = 0; r < 24; r++) px(g, 14 + r * 0.12 + (24 - r) * 0.9 * 0.7, 30 + r, 118 - (24 - r) * 1.4, 1, '#1d2b53');
      px(g, 60, 78, 24, 28, '#1d2b53'); px(g, 62, 80, 20, 26, '#000'); px(g, 100, 70, 8, 8, '#c9a04a'); px(g, 30, 96, 22, 10, '#c9a04a'); px(g, 34, 90, 14, 6, '#a8832f');
      px(g, 148, 70, 4, 36, '#ab5236'); px(g, 124, 62, 52, 16, '#000'); px(g, 122, 60, 52, 16, '#ff004d'); px(g, 122, 60, 52, 2, '#fff1e8'); px(g, 122, 74, 52, 2, '#fff1e8'); text(g, 'ПРОДАЁТСЯ', 148, 68, 6, '#fff1e8');
      for (let x = 174; x < 256; x += 14) { px(g, x, 94, 3, 14, '#8a4326'); if (x !== 202 && x !== 230) px(g, x, 98, 14, 2, '#c97a4a'); }
      px(g, 200, 106, 16, 3, '#c97a4a');
      for (let i = 0; i < 5; i++) { const sx = 140 + i * 22 + (i % 2) * 4, sy = 116 + (i % 3) * 3 + Math.round(Math.sin(t * 2 + i) * 1); spr(g, SP.sheep, sx, sy, 2); }
    },
    // 4. староста и долг
    (g, t, h) => {
      px(g, 0, 0, W, 100, '#8a4326'); for (let x = 0; x < W; x += 20) px(g, x, 0, 2, 100, '#6a3320'); px(g, 0, 100, W, 44, '#5f3a1c'); px(g, 0, 100, W, 3, '#3b2412');
      px(g, 8, 20, 40, 44, '#7df9ff'); px(g, 8, 20, 40, 3, '#fff1e8'); px(g, 26, 20, 3, 44, '#fff1e8'); px(g, 8, 40, 40, 3, '#fff1e8');
      hero(g, h, 40, 52, 3); spr(g, SP.elder, 168, 28, 6);
      const by = Math.sin(t * 2.5) * 1.5;
      px(g, 72, 26 + by, 92, 54, '#000'); px(g, 69, 23 + by, 92, 54, '#fff1e8'); px(g, 69, 23 + by, 92, 3, '#c9a04a');
      text(g, 'ДОЛГ БАНКУ', 115, 36 + by, 7, '#7e2553'); text(g, '25 000 000', 115, 52 + by, 8, '#ff004d'); text(g, 'МОНЕТ', 115, 66 + by, 7, '#7e2553');
      px(g, 136, 62 + by, 16, 14, '#ff004d'); px(g, 139, 65 + by, 10, 8, '#ff77a8');
    },
    // 5. овцы с надеждой
    (g, t) => {
      sky(g, t, ['#a8e0ff', '#cfeeff']); hills(g, 84, '#12a156', 6, 30, 0); px(g, 0, 92, W, 52, '#00a050'); for (let i = 0; i < 60; i++) px(g, (i * 47) % W, 96 + (i * 11) % 46, 2, 3, '#0b7a41');
      for (let i = 0; i < 5; i++) { const bx = 8 + i * 48, by = 60 + Math.round(Math.sin(t * 2.2 + i * 1.3) * 3) + (i % 2) * 6; spr(g, SP.sheep, bx, by, 4); px(g, bx + 16, by + 12, 4, 4, '#1d2b53'); }
      spr(g, ICONS.tool0, 112 + 4, 40 + Math.round(Math.sin(t * 3) * 2), 3);
      for (let i = 0; i < 7; i++) { const hx = 20 + i * 34, hy = 40 - ((t * 14 + i * 13) % 34); px(g, hx, hy, 4, 3, '#ff77a8'); px(g, hx + 5, hy, 4, 3, '#ff77a8'); px(g, hx, hy + 2, 9, 3, '#ff77a8'); px(g, hx + 2, hy + 5, 5, 2, '#ff77a8'); }
    },
    // 6. заголовок
    (g, t) => {
      px(g, 0, 0, W, H, '#1d2b53'); for (let i = 0; i < 50; i++) if (Math.sin(t * 2 + i) > -0.3) px(g, (i * 53) % W, (i * 29) % 80, 2, 2, i % 3 ? '#fff1e8' : '#ffec27');
      px(g, 0, 104, W, 40, '#0b7a41'); px(g, 0, 104, W, 3, '#12a156');
      text(g, 'СТРИГАЛЬ', W / 2, 56, 28, '#ffec27', 'center', '#ff004d'); text(g, 'НАЧНЁМ!', W / 2, 90, 11, '#ff77a8', 'center', '#7e2553');
      spr(g, SP.sheep, 36, 100 + Math.round(Math.sin(t * 3)), 4); spr(g, SP.sheep, 180, 100 + Math.round(Math.sin(t * 3 + 2)), 4);
    },
  ];
  const CAPS = [
    '{Дорогой|Дорогая} {имя}! В почтовом ящике письмо из города: дядя оставил вам ферму в деревне Овсянка. Ура? Ну, почти.',
    'Автобус, ещё автобус, и вот она, Овсянка. Дальше пешком.',
    'Ферма встретила вас покосившимся сараем, пятью овцами и полной тишиной. На заборе табличка «ПРОДАЁТСЯ».',
    'Староста деревни протянул бумагу: «Рад вас видеть! Только ферма в долгах. Банку нужно 25 000 000 монет, иначе участок уйдёт с торгов».',
    'Овцы смотрели на вас с надеждой. Одна даже принесла вам ножницы. Намёк понят.',
    'Что ж, начнём!',
  ];
  let st = null;
  const el = id => document.getElementById(id);
  function typeCaption() {
    const c = el('comic-cap'), full = st.caps[st.i]; st.k = 0; st.typing = true; clearInterval(st.timer);
    st.timer = setInterval(() => { st.k += 2; c.textContent = full.slice(0, st.k); if (st.k >= full.length) { st.typing = false; clearInterval(st.timer); } }, 22);
  }
  function frame(now) {
    if (!st) return;
    const g = el('comic-c').getContext('2d'); g.imageSmoothingEnabled = false;
    SCENES[st.i](g, (now - st.t0) / 1000, st.hero);
    st.raf = requestAnimationFrame(frame);
  }
  function show(i) {
    st.i = i; el('comic-dots').textContent = SCENES.map((_, j) => j === i ? '●' : '○').join(' ');
    el('comic-next').textContent = i === SCENES.length - 1 ? 'НАЧАТЬ [ПРОБЕЛ]' : 'ДАЛЬШЕ [ПРОБЕЛ]'; st.t0 = performance.now(); typeCaption();
    el('comic-c').classList.remove('flash'); void el('comic-c').offsetWidth; el('comic-c').classList.add('flash');
  }
  function next() { if (!st) return; if (st.typing) { clearInterval(st.timer); st.typing = false; el('comic-cap').textContent = st.caps[st.i]; return; } if (st.i >= SCENES.length - 1) return finish(); show(st.i + 1); }
  function finish() { if (!st) return; const cb = st.done; cancelAnimationFrame(st.raf); clearInterval(st.timer); el('comic').classList.add('hidden'); window.removeEventListener('keydown', onKey, true); st = null; if (cb) cb(); }
  function onKey(e) {
    if (['Space', 'Enter', 'ArrowRight'].includes(e.code)) { e.preventDefault(); e.stopImmediatePropagation(); next(); }
    else if (e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); finish(); }
  }
  function start(heroObj, done, tx) {
    st = { i: 0, hero: heroObj, done, caps: CAPS.map(c => tx ? tx(c) : c), raf: 0, t0: performance.now() };
    el('comic').classList.remove('hidden'); window.addEventListener('keydown', onKey, true); show(0); st.raf = requestAnimationFrame(frame);
  }
  document.addEventListener('DOMContentLoaded', () => {});
  return { start, next, finish, get open() { return !!st; }, scenes: SCENES.length };
})();
