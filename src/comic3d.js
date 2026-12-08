'use strict';
/* ============================================================
   СТРИГАЛЬ 3D — комикс-вступление. Шесть кадров в пиксель-арте, нарисованных кодом; сцены задуманы в сетке 256×144, рисуются в 512×288 с градиентами, свечением и мягкими тенями («64 бита»).
   Comic.start(hero, onDone): hero = { name, gender }; onDone вызывается после последнего кадра или пропуска.
   Управление: Пробел, Enter, → или клик — дальше; Esc или кнопка — пропустить.
   ============================================================ */
const Comic = (() => {
  const W = 256, H = 144;
  const px = (g, x, y, w, h, c) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };
  const _sc = new WeakMap();
  const sprCanvas = (rows, pal) => {
    if (_sc.has(rows)) return _sc.get(rows);
    const w = Math.max(...rows.map(r => r.length)), c = document.createElement('canvas'); c.width = w; c.height = rows.length; const g = c.getContext('2d');
    rows.forEach((r, j) => [...r].forEach((ch, i) => { const col = (pal || ICON_PAL)[ch]; if (col) { g.fillStyle = col; g.fillRect(i, j, 1, 1); } }));
    _sc.set(rows, c); return c;
  };
  const shadow = (g, cx, y, rx) => { g.save(); const gr = g.createRadialGradient(cx, y, 0, cx, y, rx); gr.addColorStop(0, 'rgba(0,0,0,.34)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.beginPath(); g.ellipse(cx, y, rx, rx * 0.28, 0, 0, 6.2832); g.fill(); g.restore(); };
  // чёткое увеличение: сначала «пиксель в пиксель» (×8), затем мягкое приведение к нужному размеру; получаются ровные края без мыла
  const _big = new WeakMap();
  const crisp = img => { if (_big.has(img)) return _big.get(img); const f = 8, c = document.createElement('canvas'); c.width = img.width * f; c.height = img.height * f; const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(img, 0, 0, c.width, c.height); _big.set(img, c); return c; };
  const drawSmooth = (g, img, x, y, w, h) => { g.save(); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(crisp(img), x, y, w, h); g.restore(); };
  const spr = (g, rows, x, y, s, pal) => { const c = sprCanvas(rows, pal); shadow(g, x + c.width * s / 2, y + c.height * s - 1, c.width * s * 0.55); drawSmooth(g, c, x, y, c.width * s, c.height * s); };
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
  const sky = (g, t, cols = ['#5aa9ff', '#cfeeff']) => {
    const gr = g.createLinearGradient(0, 0, 0, 104); gr.addColorStop(0, cols[0]); gr.addColorStop(1, cols[1]); g.fillStyle = gr; g.fillRect(0, 0, W, H);
    const sun = g.createRadialGradient(214, 24, 0, 214, 24, 70); sun.addColorStop(0, 'rgba(255,244,190,.75)'); sun.addColorStop(1, 'rgba(255,244,190,0)'); g.fillStyle = sun; g.fillRect(0, 0, W, 110);
    for (let i = 0; i < 4; i++) {                                        // мягкие облака из нескольких эллипсов
      const x = ((t * (5 + i * 2.5) + i * 80) % (W + 90)) - 45, y = 14 + i * 12; g.fillStyle = 'rgba(255,255,255,.92)'; g.beginPath();
      [[0, 0, 15, 5], [10, -3, 11, 6], [-11, 1, 10, 4], [22, 1, 9, 4]].forEach(([dx, dy, rx, ry]) => { g.moveTo(x + dx + rx, y + dy); g.ellipse(x + dx, y + dy, rx, ry, 0, 0, 6.2832); }); g.fill();
    }
  };
  const hills = (g, base, col, amp, f, off = 0) => {
    g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= W; x += 2) g.lineTo(x, base - amp * Math.sin((x + off) / f)); g.lineTo(W, H); g.closePath();
    const gr = g.createLinearGradient(0, base - amp, 0, base + 30); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,40,20,.35)'); g.fillStyle = col; g.fill(); g.fillStyle = gr; g.fill();
    g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 0.6; g.beginPath(); for (let x = 0; x <= W; x += 2) { const y = base - amp * Math.sin((x + off) / f); x ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke();
  };
  const hero = (g, h, x, y, s) => { shadow(g, x + 6 * s, y + 16 * s - 1, 8 * s); drawSmooth(g, heroCanvas(h.gender === 'f' ? 'f' : 'm', h.model | 0), x, y, 12 * s, 16 * s); };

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
  // ---- дополнительные сцены v3 ----
  const grass = (g, y0 = 104) => { px(g, 0, y0, W, H - y0, '#12a156'); for (let i = 0; i < 40; i++) px(g, (i * 61) % W, y0 + 4 + (i * 13) % 34, 2, 3, '#0b7a41'); };
  const sockShape = (g, x, y, s2, c = '#fff1e8') => { px(g, x, y, 11 * s2, 18 * s2, c); px(g, x, y + 12 * s2, 22 * s2, 7 * s2, c); px(g, x, y, 11 * s2, 2 * s2, '#ff004d'); px(g, x + 17 * s2, y + 12 * s2, 5 * s2, 7 * s2, '#c2c3c7'); px(g, x, y + 12 * s2, 4 * s2, 4 * s2, '#c2c3c7'); };
  const SCN = {
    ak: (g, t) => {                                   // склад АК45 и табло плана
      sky(g, t, ['#a8c7ff', '#cfe3ff']); hills(g, 96, '#0b7a41', 8, 26, 10); grass(g, 100);
      px(g, 50, 40, 156, 66, '#c2c3c7'); px(g, 46, 34, 164, 8, '#5f574f'); for (let i = 0; i < 9; i++) px(g, 58 + i * 17, 46, 2, 56, '#a9aab3');
      px(g, 64, 62, 44, 26, '#1d2b53'); px(g, 66, 64, 40, 22, '#6fb6d6'); px(g, 62, 88, 52, 4, '#c97a4a');
      px(g, 150, 54, 34, 52, '#1d2b53'); px(g, 152, 56, 30, 48, '#5f574f'); text(g, '№7', 167, 50, 7, '#fff1e8');
      px(g, 84, 18, 88, 14, '#000'); px(g, 82, 16, 88, 14, '#1d2b53'); text(g, 'АК45', 126, 23, 9, '#ffec27');
      px(g, 60, 108, 136, 18, '#000'); px(g, 58, 106, 136, 18, '#1d2b53'); px(g, 58, 106, 136, 2, '#00e436'); text(g, '0 / 100 000 т', 126, 116, 8, '#00e436');
    },
    door: (g, t, h) => {                              // письмо про помещение №7
      px(g, 0, 0, W, H, '#8a4326'); for (let x = 0; x < W; x += 20) px(g, x, 0, 2, 100, '#6a3320'); px(g, 0, 100, W, 44, '#5f3a1c');
      const by = Math.sin(t * 2.5) * 1.5;
      px(g, 40, 14 + by, 110, 80, '#000'); px(g, 37, 11 + by, 110, 80, '#fff1e8'); px(g, 37, 11 + by, 110, 3, '#c9a04a');
      text(g, 'ПЛАН: 100 000 т', 92, 26 + by, 7, '#7e2553'); text(g, 'ПОСЛЕ ВЫПОЛНЕНИЯ:', 92, 44 + by, 6, '#1d2b53'); text(g, 'ПОМЕЩЕНИЕ №7', 92, 58 + by, 8, '#ff004d'); text(g, 'ДОСТУП ОТКРОЕТСЯ', 92, 74 + by, 6, '#1d2b53');
      px(g, 176, 30, 50, 70, '#1d2b53'); px(g, 180, 34, 42, 66, '#3a3f4f'); px(g, 214, 68, 4, 4, '#ffec27'); text(g, '№7', 201, 24, 8, '#fff1e8');
      hero(g, h, 150, 56, 3);
    },
    machine: (g, t, h, c) => {                        // зал: носок, машина, принтер
      const mode = c.mode || 'run';
      px(g, 0, 0, W, H, '#1d2b53'); px(g, 0, 108, W, 36, '#3a3f4f'); px(g, 0, 108, W, 2, '#5f574f');
      sockShape(g, 22, 14, 4); px(g, 136, 50, 100, 58, '#5f574f'); px(g, 140, 54, 92, 8, '#c2c3c7');
      for (let i = 0; i < 10; i++) px(g, 144 + i * 9, 62, 3, 18, '#c2c3c7');
      const on = mode === 'run' ? Math.sin(t * 6) > 0 : false;
      px(g, 144, 90, 8, 8, on ? '#ff004d' : '#3a1020'); px(g, 158, 90, 8, 8, mode === 'run' ? (Math.sin(t * 6 + 2) > 0 ? '#00e436' : '#06402a') : mode === 'pair' ? '#00e436' : '#06402a');
      px(g, 190, 88, 36, 20, '#c2c3c7'); px(g, 196, 80 + (mode === 'paper' ? 0 : 6), 24, 18, '#fff1e8');
      if (mode === 'pair') { sockShape(g, 168, 60, 0.9); sockShape(g, 198, 60, 0.9); }
      hero(g, h, 110, 60, 3);
    },
    road: (g, t, h) => { SCENES[1](g, t); },
    sunset: (g, t, h, c) => {                         // закат у сарая
      const gr = g.createLinearGradient(0, 0, 0, 104); gr.addColorStop(0, '#7e2553'); gr.addColorStop(0.55, '#ff77a8'); gr.addColorStop(1, '#ffccaa'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
      px(g, 180, 62, 30, 30, '#ffec27'); hills(g, 98, '#0b7a41', 8, 28, 30); grass(g, 104);
      for (let r = 0; r < 44; r++) px(g, 20 + r * 0.1, 54 + r, 96, 1, r % 6 === 0 ? '#8a2f2f' : '#a8483a'); px(g, 14, 40, 116, 16, '#1d2b53'); px(g, 56, 82, 22, 26, '#1d2b53');
      px(g, 120, 90, 52, 5, '#c97a4a'); px(g, 124, 95, 4, 12, '#8a4326'); px(g, 164, 95, 4, 12, '#8a4326');
      hero(g, h, 134, 70, 3); if (c.dog) spr(g, ICONS.dog, 108, 94, 2); if (c.socks) { px(g, 140, 100, 6, 4, '#fff1e8'); px(g, 150, 100, 6, 4, '#fff1e8'); }
      for (let i = 0; i < 4; i++) spr(g, SP.sheep, 20 + i * 30 + (i % 2) * 8, 118 + Math.round(Math.sin(t * 2 + i)), 2);
    },
    worker: (g, t, h, c) => {                         // новый сотрудник получает пять овец
      sky(g, t, ['#a8e0ff', '#cfeeff']); hills(g, 84, '#12a156', 6, 30, 0); grass(g, 92);
      const nh = { gender: h.gender === 'f' ? 'm' : 'f', model: 2 };
      hero(g, nh, 40, 66, 3); spr(g, ICONS.tool0, 90, 70 + Math.round(Math.sin(t * 3) * 2), 3);
      for (let i = 0; i < 5; i++) spr(g, SP.sheep, 130 + i * 24, 80 + (i % 2) * 8 + Math.round(Math.sin(t * 2 + i)), 3);
      text(g, 'НОВЫЙ СОТРУДНИК', 128, 26, 8, '#1d2b53');
    },
    cycle: (g, t, h) => {                             // цикл №2
      px(g, 0, 0, W, 100, '#e8d5b0'); px(g, 0, 100, W, 44, '#a8832f');
      const by = Math.sin(t * 3) * 2; px(g, 70, 16 + by, 116, 70, '#000'); px(g, 67, 13 + by, 116, 70, '#fff1e8'); px(g, 67, 13 + by, 116, 3, '#ff77a8');
      text(g, 'ПРОИЗВОДСТВЕННЫЙ', 125, 28 + by, 6, '#7e2553'); text(g, 'ЦИКЛ №2', 125, 44 + by, 11, '#ff004d'); text(g, 'СОТРУДНИК НАЗНАЧЕН', 125, 66 + by, 6, '#1d2b53');
      hero(g, h, 16, 56, 4); for (let i = 0; i < 3; i++) spr(g, SP.sheep, 196 + i * 18, 92 + (i % 2) * 6, 2);
    },
  };
  // ---- наборы кадров: вступление и пять концовок ----
  // fx: 'sun' лучи, 'dust' пылинки. Метки [[dog]] подставляет игра (пёс рядом, если он был).
  const SETS = {
    intro: { scenes: [SCENES[0], SCENES[1], SCENES[4], SCN.ak, SCN.door, SCENES[5]], fx: ['dust', 'sun', 'sun', 'sun', 'dust', ''], last: 'НАЧАТЬ [ПРОБЕЛ]', caps: [
      '{Дорогой|Дорогая} {имя}! В почтовом ящике письмо: «Ваше заявление одобрено». Работа есть, и даже далеко ехать не нужно.',
      'Автобус, ещё автобус, и вот она, Овсянка. Дальше пешком.',
      'На ферме вас ждали пять овец и старые ножницы. Остальное, как сказано в письме, придёт с опытом.',
      'Рядом серый склад АК45. На табло ровные цифры: 0 / 100 000 т. «Тонн?..» Наверное, опечатка.',
      'Второе письмо: «После выполнения плана откроется помещение №7. Назначение изделия не относится к вашим обязанностям». Ну что ж.',
      'СТРИГАЛЬ. Первый рабочий день.' ] },
    positive: { scenes: [(g, t, h) => SCN.machine(g, t, h, { mode: 'run' }), (g, t, h) => SCN.machine(g, t, h, { mode: 'paper' }), SCN.road], fx: ['dust', 'dust', 'sun'], last: 'ДАЛЬШЕ [ПРОБЕЛ]', caps: [
      'Отчёт ясен: шаг 2 повторяет шаг 1, завершение недостижимо. Вы отменяете ошибочный повтор. Терминал: «Повтор отменён. Заявка на нового сотрудника аннулирована».',
      'Машина затихает. Принтер выдаёт справку: «Контракт завершён. Отдел кадров желает вам хорошего дня».',
      'Ворота открыты. Вы идёте по дороге домой, а на ферме тихо.' ] },
    neutral: { scenes: [(g, t, h) => SCN.machine(g, t, h, { mode: 'paper' }), SCN.road, SCN.worker], fx: ['dust', 'sun', 'sun'], last: 'ДАЛЬШЕ [ПРОБЕЛ]', caps: [
      'Вы получаете обещанное вознаграждение. Терминал: «Ваша часть контракта выполнена. Ответственность передана следующему сотруднику».',
      'Автобус увозит вас из Овсянки.',
      'А на ферме новый работник получает пять овец и ножницы. Система продолжается.' ] },
    negative: { scenes: [(g, t, h) => SCN.machine(g, t, h, { mode: 'run' }), SCN.cycle, (g, t, h) => SCN.door(g, t, h)], fx: ['dust', 'dust', 'dust'], last: 'ДАЛЬШЕ [ПРОБЕЛ]', caps: [
      'Вы принимаете предложение: двойная награда за второе изделие. Терминал: «Создание следующего цикла… Изделие №1… Сотрудник назначен».',
      'Пять овец, ножницы и тот же герой. На документах: «Производственный цикл №2».',
      'Новый рабочий день. В этот раз точно последний.' ] },
    stay: { scenes: [(g, t, h) => SCN.machine(g, t, h, { mode: 'off' }), (g, t, h) => SCN.sunset(g, t, h, { dog: true }), (g, t, h) => SCN.sunset(g, t, h, { dog: true })], fx: ['dust', 'sun', 'sun'], last: 'ДАЛЬШЕ [ПРОБЕЛ]', caps: [
      'Вы опускаете рубильник. Участок отключается от Администрации, оборудование затихает.',
      'Спокойный закат, овцы на пастбище. Вы сидите у сарая.[[dog]]',
      '«На сегодня достаточно».' ] },
    secret: { scenes: [(g, t, h) => SCN.door(g, t, h), (g, t, h) => SCN.machine(g, t, h, { mode: 'pair' }), (g, t, h) => SCN.sunset(g, t, h, { socks: true })], fx: ['dust', 'dust', 'sun'], last: 'ДАЛЬШЕ [ПРОБЕЛ]', caps: [
      'Оригинальная заявка №000001: 100 000 миллиграммов, а не тонн. Вы исправляете единицу измерения.',
      'Машина вяжет пару обычных белых носков. Принтер: «Ваш заказ успешно доставлен. Спасибо, что выбрали нас!»',
      'Скамейка у сарая, новые носки. Идеально по размеру.' ] },
  };
  let st = null;
  const el = id => document.getElementById(id);
  // постобработка в полном разрешении 512×288: свечение, тёплый свет, лучи, пылинки, виньетка, зерно
  let bloomCv = null;
  function post(g, cv, t, scene) {
    const CW = cv.width, CH = cv.height;
    if (!bloomCv) { bloomCv = document.createElement('canvas'); bloomCv.width = 128; bloomCv.height = 72; }
    const bg = bloomCv.getContext('2d'); bg.imageSmoothingEnabled = true; bg.clearRect(0, 0, 128, 72); bg.drawImage(cv, 0, 0, 128, 72);
    g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.15; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(bloomCv, 0, 0, CW, CH); g.restore();
    const warm = g.createLinearGradient(0, 0, CW, CH); warm.addColorStop(0, 'rgba(255,214,150,.10)'); warm.addColorStop(0.55, 'rgba(255,214,150,0)'); warm.addColorStop(1, 'rgba(40,30,110,.14)'); g.fillStyle = warm; g.fillRect(0, 0, CW, CH);
    if (scene === 'sun') {                                      // солнечные лучи
      g.save(); g.globalCompositeOperation = 'lighter'; for (let i = 0; i < 4; i++) { const a = 0.05 + 0.025 * Math.sin(t * 0.8 + i * 1.7), x0 = CW * (0.72 + i * 0.07), gr = g.createLinearGradient(x0, 0, x0 - 160, CH); gr.addColorStop(0, `rgba(255,240,190,${a})`); gr.addColorStop(1, 'rgba(255,240,190,0)'); g.fillStyle = gr; g.beginPath(); g.moveTo(x0, 0); g.lineTo(x0 + 34, 0); g.lineTo(x0 - 150, CH); g.lineTo(x0 - 210, CH); g.closePath(); g.fill(); } g.restore();
    }
    if (scene === 'dust') {                                         // пылинки в помещении
      g.fillStyle = 'rgba(255,245,210,.5)'; for (let i = 0; i < 18; i++) { const x = (i * 97 + t * (6 + i % 4)) % CW, y = (i * 53 + Math.sin(t * 0.7 + i) * 14 + CH) % CH; g.beginPath(); g.arc(x, y, 1 + (i % 3) * 0.4, 0, 6.2832); g.fill(); }
    }
    const vg = g.createRadialGradient(CW / 2, CH / 2, CH * 0.35, CW / 2, CH / 2, CH * 0.95); vg.addColorStop(0, 'rgba(8,4,28,0)'); vg.addColorStop(1, 'rgba(8,4,28,.5)'); g.fillStyle = vg; g.fillRect(0, 0, CW, CH);
    g.fillStyle = 'rgba(255,255,255,.05)'; for (let i = 0; i < 90; i++) g.fillRect((Math.random() * CW) | 0, (Math.random() * CH) | 0, 1, 1);          // плёночное зерно
  }
  function typeCaption() {
    const c = el('comic-cap'), full = st.caps[st.i]; st.k = 0; st.typing = true; clearInterval(st.timer);
    st.timer = setInterval(() => { st.k += 2; c.textContent = full.slice(0, st.k); if (st.k >= full.length) { st.typing = false; clearInterval(st.timer); } }, 22);
  }
  function frame(now) {
    if (!st) return;
    const cv = el('comic-c'), g = cv.getContext('2d'), tt = (now - st.t0) / 1000;
    g.setTransform(2, 0, 0, 2, 0, 0); g.imageSmoothingEnabled = false;
    st.set.scenes[st.i](g, tt, st.hero, {});
    g.setTransform(1, 0, 0, 1, 0, 0); post(g, cv, tt, st.set.fx[st.i]);
    st.raf = requestAnimationFrame(frame);
  }
  function show(i) {
    st.i = i; el('comic-dots').textContent = st.set.scenes.map((_, j) => j === i ? '●' : '○').join(' ');
    el('comic-next').textContent = i === st.set.scenes.length - 1 ? st.set.last : 'ДАЛЬШЕ [ПРОБЕЛ]'; st.t0 = performance.now(); typeCaption();
    el('comic-c').classList.remove('flash'); void el('comic-c').offsetWidth; el('comic-c').classList.add('flash');
  }
  function next() { if (!st) return; if (st.typing) { clearInterval(st.timer); st.typing = false; el('comic-cap').textContent = st.caps[st.i]; return; } if (st.i >= st.set.scenes.length - 1) return finish(); show(st.i + 1); }
  function finish() { if (!st) return; const cb = st.done; cancelAnimationFrame(st.raf); clearInterval(st.timer); el('comic').classList.add('hidden'); window.removeEventListener('keydown', onKey, true); st = null; if (cb) cb(); }
  function onKey(e) {
    if (['Space', 'Enter', 'ArrowRight'].includes(e.code)) { e.preventDefault(); e.stopImmediatePropagation(); next(); }
    else if (e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); finish(); }
  }
  function start(heroObj, done, tx, setId = 'intro') {
    const set = SETS[setId] || SETS.intro;
    st = { i: 0, hero: heroObj, done, set, caps: set.caps.map(c => tx ? tx(c) : c), raf: 0, t0: performance.now() };
    el('comic').classList.remove('hidden'); window.addEventListener('keydown', onKey, true); show(0); st.raf = requestAnimationFrame(frame);
  }
  document.addEventListener('DOMContentLoaded', () => {});
  return { start, next, finish, get open() { return !!st; }, scenes: SETS.intro.scenes.length, sets: Object.keys(SETS) };
})();
