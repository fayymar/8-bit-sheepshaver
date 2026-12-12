'use strict';
/* ============================================================
   СТРИГАЛЬ 3D — стиль графики «cozy low poly» (экспериментальный)

   Это ОТДЕЛЬНЫЙ режим: S.style = 'blocks' (кубики, по умолчанию) | 'lowpoly'.
   Включается в меню паузы («СТИЛЬ ГРАФИКИ») или адресом ?style=lowpoly.
   Переключение идёт на лету, без перезагрузки страницы.

   Как это устроено (чтобы game3d.js почти не менялся):
   1. Статический декор (деревья, кусты, облака, крыша сарая, навес, земля…) строится в game3d.js
      как раньше, кубиками. Вокруг такого блока кода стоят две строки-хука:
          const _t = LPX.begin(родитель);  …старый код…  LPX.end(родитель, _t, g => LPX.<построитель>(g, …));
      LPX.end прячет кубики в группу «blocks» и по требованию строит рядом группу «low poly»;
      дальше показывается ровно одна из двух (вторая вынута из сцены, ничего не стоит).
   2. Подвижные сущности (люди, пёс, овца в загоне, тело овцы на столе) возвращают себя через
      LPX.skin(g, вид, аргументы): в режиме lowpoly содержимое группы заменяется на низкополигональное,
      а при переключении группа перестраивается «на месте» (ссылки на g, userData.arm/tail/wool остаются).
   3. Материалы: LPX.tint(material) запоминает исходный цвет и в режиме lowpoly красит в пастель.
   4. Свет, туман, небо, тон теней: LPX.apply() (вызывается при старте и при переключении).
   Воксели шерсти (ядро геймплея) не тронуты: те же точки, то же число, те же лучи/попадания.
   Меняются только форма вокселя (грани вместо куба) и цвет. Тело, голова и ноги овцы — low poly.

   Что читается из game3d.js: THREE, scene, sun, hemi, skyDome, ripples, stations, sheep, penBuilt,
   mat/wmat, applyLook, makePerson/makeDog/makeSheepMesh, S, C. Игровую логику, коллизии
   и положение интерактивных объектов модуль не трогает.
   ============================================================ */
const LPX = (() => {
  const PREF_KEY = 'strigal8bit.style';
  let style = 'blocks';
  let forced = false;                       // true, пока строится «кубический» вариант сущности (чтобы skin не заменял его)
  const sites = [];                         // статический декор: { parent, A (кубики), B (low poly), low }
  const reg = [];                           // материалы, перекрашиваемые в пастель
  const base = {};                          // исходные значения света/тумана/неба
  let waters = null;

  // ---------- мелкие помощники ----------
  const rng = seed => { let a = (seed | 0) + 0x6D2B79F5; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const hv = (x, y, z, k) => { const s = Math.sin(Math.round(x * 1e4) / 1e4 * 127.1 + Math.round(y * 1e4) / 1e4 * 311.7 + Math.round(z * 1e4) / 1e4 * 74.7 + k * 19.19) * 43758.5453; return s - Math.floor(s); };
  const sm = (a, b, t) => { t = Math.max(0, Math.min(1, (t - a) / (b - a))); return t * t * (3 - 2 * t); };
  const hashS = (x, z) => ((Math.round(x * 100) * 73856093) ^ (Math.round(z * 100) * 19349663)) | 0;
  const col = c => c && c.isColor ? c : new THREE.Color(c);
  const WARM = new THREE.Color('#fff0dc');
  // пастель: меньше насыщенность, светлее, чуть теплее
  const _hsl = {};
  function pastel(hex) {
    const c = new THREE.Color(hex); c.getHSL(_hsl);
    c.setHSL(_hsl.h, _hsl.s * 0.74, Math.min(0.95, _hsl.l * 0.74 + 0.25)); c.lerp(WARM, 0.07); return c;
  }

  // ---------- палитра low poly ----------
  const LOW = {
    fog: '#f4e7d6', skyTop: '#6fb2ee', skyMid: '#a9d4f4', skyLow: '#e3ecf0',
    hemiSky: '#fff0d8', hemiGround: '#d6c6a4', sun: '#ffd9a2',
    trunk: ['#a47a5c', '#c59a74'], pine: [['#5c9f86', '#7fc59c'], ['#66ab90', '#94d4aa'], ['#72b99a', '#a4e0b4']],
    leaf: [['#74bf7e', '#a7db90'], ['#80c88c', '#b5e59b'], ['#6ab57f', '#9dd78f']],
    berry: ['#ff8f9a', '#ff7f8a', '#ffb0c0'], stone: [['#aaa6b8', '#d3cfdc'], ['#bdb3ad', '#ddd4cb'], ['#a4a8b6', '#cdd1dc']],
    wood: ['#b98a62', '#d5ab80'], woodD: ['#a9794f', '#c79a6e'],
  };

  // ---------- суп из треугольников: сборка многих форм в один Mesh с цветами вершин ----------
  const _ni = new Map();
  const nonIdx = g => { let r = _ni.get(g); if (!r) { r = g.index ? g.toNonIndexed() : g; r.computeBoundingBox(); r.userData.y0 = r.boundingBox.min.y; r.userData.dy = (r.boundingBox.max.y - r.boundingBox.min.y) || 1; _ni.set(g, r); } return r; };
  const GC = {};                                                    // общие геометрии
  const gc = (k, f) => GC[k] || (GC[k] = f());
  const BOX = () => gc('box', () => new THREE.BoxGeometry(1, 1, 1));
  const ICO = d => gc('ico' + d, () => new THREE.IcosahedronGeometry(1, d));
  const OCT = () => gc('oct', () => new THREE.OctahedronGeometry(1, 0));
  const CYL = (rt, rb, seg) => gc('cyl' + rt + '_' + rb + '_' + seg, () => new THREE.CylinderGeometry(rt, rb, 1, seg));       // высота 1, масштабируется
  const CONE = seg => gc('cone' + seg, () => new THREE.ConeGeometry(1, 1, seg));                                                 // радиус 1, высота 1
  const CAPS = (len, seg) => gc('caps' + len + '_' + seg, () => new THREE.CapsuleGeometry(1, len, 2, seg));    // радиус 1, цилиндрическая часть len
  const TORUS = () => gc('torus', () => new THREE.TorusGeometry(1, 0.2, 4, 8));
  // капсула радиуса r и общей высоты total (sx, sz — сплющивание по осям)
  const cap = (sp, p, r, total, c, o) => { o = o || {}; return sp.add(CAPS(Math.round((total - 2 * r) / r * 100) / 100, o.seg || 7), Object.assign({ p, s: [r * (o.sx || 1), r, r * (o.sz || 1)], c }, o.o)); };
  const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _v = new THREE.Vector3();
  const _c0 = new THREE.Color(), _c1 = new THREE.Color();
  class Soup {
    constructor(seed) { this.P = []; this.C = []; this.R = rng(seed || 1); this.seed = seed || 1; }
    // geo — единичная форма; o: p позиция, s масштаб (число или [x,y,z]), r поворот [x,y,z], c цвет или [низ, верх], j дрожание вершин, t разброс тона граней
    add(geo, o) {
      const g = nonIdx(geo), P = g.attributes.position, n = P.count, y0 = g.userData.y0, dy = g.userData.dy;
      const p = o.p || [0, 0, 0], s = o.s == null ? 1 : o.s, r = o.r || [0, 0, 0], j = o.j || 0, tv = o.t == null ? 0.07 : o.t, seed = this.seed + (o.k || 0);
      _p.set(p[0], p[1], p[2]); _q.setFromEuler(_e.set(r[0], r[1], r[2], 'YXZ'));
      if (typeof s === 'number') _s.set(s, s, s); else _s.set(s[0], s[1], s[2]);
      _m4.compose(_p, _q, _s);
      if (Array.isArray(o.c)) { _c0.set(o.c[0]); _c1.set(o.c[1]); } else { _c0.set(o.c); _c1.copy(_c0); }
      for (let i = 0; i < n; i += 3) {
        const tone = 1 + (this.R() - 0.5) * 2 * tv;
        for (let k = 0; k < 3; k++) {
          let x = P.getX(i + k), y = P.getY(i + k), z = P.getZ(i + k);
          const t = (y - y0) / dy;
          if (j) { x += (hv(x, y, z, seed) - 0.5) * 2 * j; y += (hv(x, y, z, seed + 1) - 0.5) * 2 * j; z += (hv(x, y, z, seed + 2) - 0.5) * 2 * j; }
          _v.set(x, y, z).applyMatrix4(_m4); this.P.push(_v.x, _v.y, _v.z);
          this.C.push((_c0.r + (_c1.r - _c0.r) * t) * tone, (_c0.g + (_c1.g - _c0.g) * t) * tone, (_c0.b + (_c1.b - _c0.b) * t) * tone);
        }
      }
      return this;
    }
    box(w, h, d, x, y, z, c, o) { return this.add(BOX(), Object.assign({ p: [x, y, z], s: [w, h, d], c }, o)); }
    geometry() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3));
      g.computeVertexNormals(); g.userData.own = true; return g;     // без индексов: нормали получаются «плоскими» (flat shading)
    }
    mesh(shadow = true, material = VMAT) {
      const m = new THREE.Mesh(this.geometry(), material); m.castShadow = shadow; m.receiveShadow = true; return m;
    }
  }
  const VMAT = new THREE.MeshLambertMaterial({ vertexColors: true }); VMAT.userData.lpNoTint = true;
  const CLOUDMAT = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: new THREE.Color('#9a9a9a') }); CLOUDMAT.userData.lpNoTint = true;

  // ---------- рельеф: игровая плоскость плоская, холмы только за краями мира ----------
  const FLAT = { x: 42, zN: 34, zS: 30 };                      // внутри этого прямоугольника y = 0 (коллизии и дорожки не меняются)
  function hAt(x, z) {
    const dx = Math.max(0, Math.abs(x) - FLAT.x), dz = Math.max(0, z < 0 ? -FLAT.zN - z : z - FLAT.zS), d = Math.hypot(dx, dz);
    if (d <= 0) return 0;
    const rise = sm(0, 64, d) * 15, bumps = (Math.sin(x * 0.075 + 1.3) * Math.cos(z * 0.062 + 0.4) * 0.5 + Math.sin(x * 0.13 + z * 0.09 + 2) * 0.3 + Math.sin(x * 0.21 - z * 0.17) * 0.2 + 0.4) * 3.2;
    return rise + bumps * sm(0, 22, d);
  }
  function groundMesh() {
    const ax = [], az = [];
    const axis = (arr, lo, hi, a, b, fine, coarse) => { let v = lo; arr.push(v); while (v < hi - 1e-6) { v += (v >= a && v < b) ? fine : coarse; arr.push(Math.min(v, hi)); } };
    axis(ax, -118, 118, -44, 44, 2, 7.4); axis(az, -112, 112, -36, 32, 2, 7.4);
    const P = [], Cc = [], A = new THREE.Color('#a7dd93'), B = new THREE.Color('#c4eb9f'), Cg = new THREE.Color('#92d1a0'), Dh = new THREE.Color('#9fd6b6'), Tp = new THREE.Color('#cdeaa7'), tmp = new THREE.Color();
    const cl = (x, z) => {
      const h = hAt(x, z), n1 = Math.sin(x * 0.11 + 0.7) * Math.sin(z * 0.13 + 1.9) * 0.5 + 0.5, n2 = Math.sin(x * 0.047 + z * 0.061 + 3) * 0.5 + 0.5, n3 = Math.sin(x * 0.4 + z * 0.33) * 0.5 + 0.5;
      tmp.copy(A).lerp(B, n1 * 0.7 + n3 * 0.15); tmp.lerp(Cg, sm(0.55, 0.9, n2) * 0.55);
      tmp.lerp(Dh, sm(1, 9, h) * 0.55); tmp.lerp(Tp, sm(7, 15, h) * 0.5); return [tmp.r, tmp.g, tmp.b];
    };
    const push = (x, z) => { P.push(x, hAt(x, z), z); const c = cl(x, z); Cc.push(c[0], c[1], c[2]); };
    for (let i = 0; i < ax.length - 1; i++) for (let k = 0; k < az.length - 1; k++) {
      const x0 = ax[i], x1 = ax[i + 1], z0 = az[k], z1 = az[k + 1];
      if ((i + k) % 2) { push(x0, z0); push(x0, z1); push(x1, z0); push(x1, z0); push(x0, z1); push(x1, z1); }
      else { push(x0, z0); push(x0, z1); push(x1, z1); push(x0, z0); push(x1, z1); push(x1, z0); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3)); g.computeVertexNormals(); g.userData.own = true;
    const m = new THREE.Mesh(g, VMAT); m.receiveShadow = true; return m;
  }

  // ---------- деревья ----------
  function tree(B, kind, h) {
    const t = B.parent, R = rng(hashS(t.position.x, t.position.z));
    B.position.y = hAt(t.position.x, t.position.z);
    const sc = 0.88 + R() * 0.3, sp = new Soup(hashS(t.position.z, t.position.x));
    if (kind < 0.34) {                    // сосна: ярусы-конусы с лёгким разбросом
      const tr = 0.7 + h * 0.35, tiers = 3 + (R() < 0.4 ? 1 : 0);
      sp.add(CYL(0.12, 0.2, 6), { p: [0, tr / 2, 0], s: [1, tr, 1], c: LOW.trunk, j: 0.02 });
      const gp = LOW.pine[(R() * 3) | 0];
      for (let k = 0; k < tiers; k++) {
        const f = k / tiers, r = 1.55 - f * 0.9 + R() * 0.12, hh = 1.5 - f * 0.25;
        sp.add(CONE(7), { p: [(R() - 0.5) * 0.12, tr * 0.7 + k * 0.85 + hh / 2, (R() - 0.5) * 0.12], s: [r, hh, r], r: [(R() - 0.5) * 0.08, R() * 6, (R() - 0.5) * 0.08], c: [gp[0], gp[1]], j: 0.09, k });
      }
    } else {                              // лиственное: ствол + кроны из «картофелин»
      const apple = kind < 0.55, th = h * 0.8 + 0.4, gp = LOW.leaf[(R() * 3) | 0];
      sp.add(CYL(0.15, 0.25, 6), { p: [0, th / 2, 0], s: [1, th, 1], c: LOW.trunk, j: 0.02 });
      if (R() < 0.6) sp.add(CYL(0.07, 0.12, 5), { p: [0.3, th * 0.8, 0.1], s: [1, 0.8, 1], r: [0, 0, -0.8], c: LOW.trunk });
      const blobs = [[0, th + 0.85, 0, 1.45, 1.1], [0.95, th + 0.55, 0.3, 0.95, 0.8], [-0.85, th + 0.6, -0.35, 1.0, 0.85], [0.1, th + 1.55, -0.1, 0.9, 0.75]];                  // первая — крупная (80 граней), остальные — по 20
      blobs.forEach((b, i) => sp.add(ICO(i ? 0 : 1), { p: [b[0], b[1], b[2]], s: [b[3], b[4], b[3]], r: [0, R() * 6, 0], c: [gp[0], gp[1]], j: 0.16, k: 7 + i }));
      if (apple) for (let i = 0; i < 7; i++) { const a = R() * 6.28, rr = 1.15 + R() * 0.4; sp.add(ICO(0), { p: [Math.cos(a) * rr, th + 0.5 + R() * 0.9, Math.sin(a) * rr], s: 0.13, c: LOW.berry[i % 3], t: 0.03 }); }
    }
    const m = sp.mesh(); m.rotation.y = R() * 6.28; m.scale.setScalar(sc); B.add(m);
  }

  // ---------- кусты, камни, цветы, грибы, фонари ----------
  function bushInto(sp, R, x, y, z, big) {
    const gp = LOW.leaf[(R() * 3) | 0], k = big ? 1.15 : 1, ry = R() * 6.28;
    [[0, 0.42, 0, 0.68, 0.46], [0.5, 0.36, 0.1, 0.5, 0.36], [-0.48, 0.34, -0.08, 0.52, 0.38], [0.05, 0.62, -0.12, 0.45, 0.34]].forEach((b, i) => {
      const c = Math.cos(ry), s = Math.sin(ry);
      sp.add(ICO(i ? 0 : 1), { p: [x + (b[0] * c - b[2] * s) * k, y + b[1] * k, z + (b[0] * s + b[2] * c) * k], s: [b[3] * k, b[4] * k, b[3] * k], r: [0, R() * 6, 0], c: [gp[0], gp[1]], j: 0.14, k: i });
    });
    for (let i = 0; i < 4; i++) { const a = R() * 6.28, rr = 0.55 * k; sp.add(ICO(0), { p: [x + Math.cos(a) * rr, y + 0.35 * k + R() * 0.4, z + Math.sin(a) * rr], s: 0.07, c: LOW.berry[i % 3], t: 0.02 }); }
  }
  function bush(B, x, z, big) {
    const R = rng(hashS(x, z)), sp = new Soup(hashS(z, x)); bushInto(sp, R, x, hAt(x, z), z, big); B.add(sp.mesh());
  }
  function rockInto(sp, R, x, y, z, s) {
    const g = LOW.stone[(R() * 3) | 0];
    sp.add(ICO(1), { p: [x, y + s * 0.2, z], s: [s, s * 0.62, s * (0.8 + R() * 0.4)], r: [0, R() * 6, 0], c: g, j: 0.22, k: 3, t: 0.05 });
  }
  const decor = [];                               // где встал декор: [x, z, отступ] — для проверки тестом
  function details(B, free) {
    const R = rng(9137); decor.length = 0;
    const place = (n, m) => { const o = []; for (let i = 0, k = 0; i < n && k < n * 25; k++) { const x = -58 + R() * 116, z = -46 + R() * 82; if (free(x, z, m)) { o.push([x, z]); decor.push([x, z, m || 0]); i++; } } return o; };
    // детали режутся на ячейки 26×26 м: каждая — отдельный Mesh, и камера отсекает те, что не видны
    const cells = {}, CELL = 26, cell = (kind, x, z) => { const k = kind + ':' + Math.floor(x / CELL) + ',' + Math.floor(z / CELL); return cells[k] || (cells[k] = { sp: new Soup(hashS(Math.floor(x / CELL), Math.floor(z / CELL)) + kind.length * 17), shadow: false }); };      // мелочь (камни, кусты, грибы) тень не отбрасывает: так дешевле карта теней
    const petals = ['#fff4e6', '#ffe58a', '#ffb3c8', '#a5d6ff', '#ffb98a', '#d6b0ff'];
    for (const [x, z] of place(260)) {            // цветы
      const y = hAt(x, z), hh = 0.2 + R() * 0.12, fl = cell('flower', x, z).sp;
      fl.add(CONE(3), { p: [x, y + hh / 2, z], s: [0.025, hh, 0.025], c: '#74c183', t: 0.03 });
      fl.add(OCT(), { p: [x, y + hh + 0.02, z], s: [0.1 + R() * 0.04, 0.045, 0.1], r: [0, R() * 3, 0], c: petals[(R() * petals.length) | 0], t: 0.04 });
      fl.add(OCT(), { p: [x, y + hh + 0.05, z], s: 0.04, c: '#ffd35a', t: 0.02 });
    }
    const gcs = [['#6fbf7c', '#9bdc92'], ['#7bc98a', '#a9e39b'], ['#5fae75', '#8fd38e']];
    for (const [x, z] of place(340)) {            // пучки травы: по три загнутых лезвия
      const y = hAt(x, z), a0 = R() * 6.28, gcl = gcs[(R() * 3) | 0], gr = cell('grass', x, z).sp;
      for (let i = 0; i < 3; i++) { const a = a0 + i * 2.1, hh = 0.2 + R() * 0.16; gr.add(CONE(3), { p: [x + Math.cos(a) * 0.04, y + hh / 2, z + Math.sin(a) * 0.04], s: [0.035, hh, 0.035], r: [Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4], c: gcl, t: 0.05 }); }
    }
    for (const [x, z] of place(28, 1.0)) rockInto(cell('solid', x, z).sp, R, x, hAt(x, z), z, 0.3 + R() * 0.5);        // камни
    for (const [x, z] of place(26, 1.4)) bushInto(cell('solid', x, z).sp, R, x, hAt(x, z), z, false);                    // кусты
    for (const [x, z] of place(16, 0.6)) {                                                                         // грибы
      const y = hAt(x, z), sd = cell('solid', x, z).sp;
      sd.add(CYL(0.05, 0.07, 5), { p: [x, y + 0.1, z], s: [1, 0.2, 1], c: '#fff1e2', t: 0.02 });
      sd.add(ICO(1), { p: [x, y + 0.21, z], s: [0.19, 0.11, 0.19], c: ['#ff8c8c', '#ffa4a0'], j: 0.04 });
      sd.add(OCT(), { p: [x + 0.06, y + 0.3, z + 0.03], s: 0.03, c: '#fff6ee', t: 0.01 }); sd.add(OCT(), { p: [x - 0.05, y + 0.29, z - 0.05], s: 0.028, c: '#fff6ee', t: 0.01 });
    }
    const lp = cell('solid', 19, -5).sp;
    for (const [x, z] of [[16.6, -5.2], [21.4, -5.2]]) {                                          // фонари у входа в сарай
      lp.add(CYL(0.05, 0.08, 6), { p: [x, 1.0, z], s: [1, 2.0, 1], c: ['#6d6a80', '#8b88a0'] });
      lp.add(CONE(6), { p: [x, 2.52, z], s: [0.34, 0.26, 0.34], c: '#7c78a0', t: 0.03 });
    }
    for (const k in cells) B.add(cells[k].sp.mesh(cells[k].shadow));
    const lamp = new THREE.MeshBasicMaterial({ color: '#ffe5a0' }); lamp.userData.lpNoTint = true;
    for (const [x, z] of [[16.6, -5.2], [21.4, -5.2]]) { const l = new THREE.Mesh(gc('lampg', () => new THREE.OctahedronGeometry(0.24, 0)), lamp); l.scale.set(1, 1.2, 1); l.position.set(x, 2.25, z); B.add(l); }
  }
  function paths(B, rects) {
    const R = rng(77), soft = new THREE.MeshLambertMaterial({ color: '#ece6d4', polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), edge = new THREE.MeshLambertMaterial({ color: '#d9ceb2', polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    soft.userData.lpNoTint = edge.userData.lpNoTint = true;
    const sp = new Soup(31);
    for (const [w, d, x, z] of rects) {
      const e = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.5, d + 0.5), edge); e.rotation.x = -Math.PI / 2; e.position.set(x, 0.008, z); e.receiveShadow = true; B.add(e);
      const f = new THREE.Mesh(new THREE.PlaneGeometry(w, d), soft); f.rotation.x = -Math.PI / 2; f.position.set(x, 0.012, z); f.receiveShadow = true; B.add(f);
      for (let i = 0, n = Math.round(w * d * 0.9); i < n; i++) sp.add(ICO(0), { p: [x + (R() - 0.5) * (w - 0.3), 0.02, z + (R() - 0.5) * (d - 0.3)], s: [0.09 + R() * 0.07, 0.04, 0.08 + R() * 0.06], r: [0, R() * 3, 0], c: R() < 0.5 ? ['#cdb888', '#dccaa0'] : ['#e3d2a8', '#f1e4be'], t: 0.05 });
    }
    B.add(sp.mesh(false));
  }
  function pond(B, cx, cz) {
    const R = rng(55), sp = new Soup(41);
    for (let i = 0; i < 16; i++) {                // камыш
      const a = R() * 6.28, r = 5.6 + R() * 0.8, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      for (let k = 0; k < 3; k++) {
        const hh = 0.9 + R() * 0.8, lx = (R() - 0.5) * 0.25, lz = (R() - 0.5) * 0.25, tx = (R() - 0.5) * 0.2, tz = (R() - 0.5) * 0.2;
        sp.add(CONE(3), { p: [x + lx, hh / 2, z + lz], s: [0.03, hh, 0.03], r: [tz, 0, -tx], c: ['#5cae72', '#8ed48e'], t: 0.04 });
        if (k === 0) cap(sp, [x + lx + tx * 0.6, hh + 0.02, z + lz + tz * 0.6], 0.045, 0.22, '#b07a55', { seg: 5, o: { t: 0.03 } });
      }
    }
    for (let i = 0; i < 8; i++) { const a = i * 0.8, r = 6.6, s = 0.4 + (i % 3) * 0.25; rockInto(sp, R, cx + Math.cos(a) * r, 0, cz + Math.sin(a) * r, s * 0.7); }
    B.add(sp.mesh());
  }

  // ---------- облака ----------
  function cloud(B) {
    const c = B.parent, R = rng(hashS(c.position.x, c.position.z + 7)), sp = new Soup(hashS(c.position.z, c.position.x));
    [[-2.3, -0.1, 0, 1.55, 0.95], [0, 0.35, 0.1, 2.05, 1.25], [2.3, -0.05, -0.1, 1.6, 1.0], [0.8, 1.0, 0.2, 1.3, 0.95], [-1.0, 0.75, -0.1, 1.1, 0.8]].forEach((b, i) => {
      sp.add(ICO(1), { p: [b[0] + (R() - 0.5) * 0.4, b[1], b[2] + (R() - 0.5) * 0.4], s: [b[3], b[4], b[3] * 0.85], r: [0, R() * 6, 0], c: ['#ffe9ee', '#ffffff'], j: 0.1, k: i, t: 0.03 });
    });
    const m = sp.mesh(false, CLOUDMAT); m.scale.setScalar(1.5); B.add(m);
  }

  // ---------- сарай, навес, будка, забор ----------
  function gable(w, h, depth) {
    const sh = new THREE.Shape(); sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(0, h); sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false }); g.translate(0, 0, -depth / 2); return g;
  }
  function barn(B) {
    const sp = new Soup(11), wall = ['#eaa090', '#f6bcab'], wl = ['#eaa090', '#f6bcab'], bat = ['#f6c4b4', '#fdd6c8'], roof = ['#8398c6', '#a5b8e0'], trim = '#f8e6c9', wood = ['#c99565', '#e0b383'];
    sp.box(11.8, 0.06, 11.8, 0, 0.03, 0, '#e6c294', { t: 0.03 });                                   // пол
    for (let x = -5.5; x <= 5.5; x += 1.1) sp.box(0.05, 0.02, 11.8, x, 0.07, 0, '#d4aa7c', { t: 0.02 });
    sp.box(12, 5, 0.3, 0, 2.5, -5.85, wall); sp.box(0.3, 5, 12, -5.85, 2.5, 0, wl); sp.box(0.3, 5, 12, 5.85, 2.5, 0, wl);
    sp.box(3.5, 5, 0.3, -4.25, 2.5, 5.85, wall); sp.box(3.5, 5, 0.3, 4.25, 2.5, 5.85, wall); sp.box(5, 1.4, 0.3, 0, 4.3, 5.85, wall);
    for (let x = -5.5; x <= 5.5; x += 1) { sp.box(0.08, 5, 0.05, x, 2.5, -5.68, bat, { t: 0.02 }); if (Math.abs(x) > 2.6) sp.box(0.08, 5, 0.05, x, 2.5, 6.02, bat, { t: 0.02 }); }
    sp.box(0.34, 5.1, 0.34, -2.6, 2.55, 5.95, wood); sp.box(0.34, 5.1, 0.34, 2.6, 2.55, 5.95, wood); sp.box(5.5, 0.28, 0.4, 0, 3.58, 5.97, wood);      // косяки и балка проёма
    for (const sx of [-1, 1]) { sp.box(0.36, 0.3, 12.3, sx * 5.85, 5.05, 0, trim); }                       // белые карнизы
    sp.add(gable(11.9, 2.75, 0.3), { p: [0, 5, 5.85], c: wall }); sp.add(gable(11.9, 2.75, 0.3), { p: [0, 5, -5.85], c: wall });   // фронтоны
    sp.add(CYL(0.62, 0.62, 12), { p: [0, 6.25, 6.04], s: [1, 0.12, 1], r: [Math.PI / 2, 0, 0], c: trim }); sp.add(CYL(0.46, 0.46, 12), { p: [0, 6.25, 6.1], s: [1, 0.1, 1], r: [Math.PI / 2, 0, 0], c: '#6c7fa8' });   // круглое окошко
    sp.box(0.06, 0.95, 0.04, 0, 6.25, 6.16, trim); sp.box(0.95, 0.06, 0.04, 0, 6.25, 6.16, trim);
    sp.box(6.9, 0.35, 12.8, -3.05, 6.55, 0, roof, { r: [0, 0, 0.45] }); sp.box(6.9, 0.35, 12.8, 3.05, 6.55, 0, roof, { r: [0, 0, -0.45] });   // скошенная крыша
    sp.box(6.9, 0.1, 12.6, -2.93, 6.4, 0, '#f0cfa4', { r: [0, 0, 0.45], t: 0.03 }); sp.box(6.9, 0.1, 12.6, 2.93, 6.4, 0, '#f0cfa4', { r: [0, 0, -0.45], t: 0.03 });   // тёплая обшивка потолка изнутри
    sp.box(0.7, 0.22, 13.0, 0, 8.02, 0, ['#6a7ca6', '#6a7ca6'], { t: 0.02 });                              // конёк
    B.add(sp.mesh());
  }
  function awning(B) {
    const sp = new Soup(12);
    for (let i = 0; i < 8; i++) {
      const c = i % 2 ? ['#fff4e2', '#fffaf0'] : ['#f48f82', '#fbab9d'], x = -1.93 + i * 0.55;
      sp.box(0.56, 0.1, 1.9, x, 2.85, -0.1, c, { r: [0.12, 0, 0] });
      sp.add(CONE(4), { p: [x, 2.52, -1.12], s: [0.31, 0.42, 0.12], r: [Math.PI, Math.PI / 4, 0], c: c, t: 0.02 });                 // зубчатый край
    }
    B.add(sp.mesh());
  }
  function kennelRoof(B) {
    const sp = new Soup(13), rc = ['#dd7f70', '#ee9a8a'];
    sp.box(1.1, 0.12, 1.8, -0.45, 1.3, 0, rc, { r: [0, 0, 0.7] }); sp.box(1.1, 0.12, 1.8, 0.45, 1.3, 0, rc, { r: [0, 0, -0.7] });
    sp.add(gable(1.64, 0.62, 0.08), { p: [0, 1.0, 0.76], c: ['#d9a77a', '#e7bd92'] }); sp.add(gable(1.64, 0.62, 0.08), { p: [0, 1.0, -0.76], c: ['#d9a77a', '#e7bd92'] });
    B.add(sp.mesh());
  }
  // забор загона: столбики разной высоты, перекладины с лёгким провисанием; возвращает false в режиме blocks
  function fence(parent, x1, z1, x2, z2, len, n) {
    if (style !== 'lowpoly') return false;
    const sp = new Soup(hashS(x1 + x2, z1 + z2)), R = sp.R, alongX = Math.abs(z2 - z1) < 0.01, hs = [];
    for (let i = 0; i <= n; i++) {
      const x = x1 + (x2 - x1) * i / n, z = z1 + (z2 - z1) * i / n, h = 1.08 + R() * 0.3; hs.push(h);
      sp.add(CYL(0.11, 0.15, 6), { p: [x, h / 2, z], s: [1, h, 1], r: [(R() - 0.5) * 0.05, 0, (R() - 0.5) * 0.05], c: LOW.wood, j: 0.015 });
      sp.add(CONE(6), { p: [x, h + 0.07, z], s: [0.14, 0.16, 0.14], c: LOW.woodD });
    }
    const sl = len / n;
    for (let i = 0; i < n; i++) for (const y of [0.45, 0.95]) {
      const cx = x1 + (x2 - x1) * (i + 0.5) / n, cz = z1 + (z2 - z1) * (i + 0.5) / n, dy = (R() - 0.5) * 0.06, tilt = (hs[i + 1] - hs[i]) * 0.5 / sl;
      sp.add(BOX(), { p: [cx, y + dy, cz], s: alongX ? [sl, 0.13, 0.1] : [0.1, 0.13, sl], r: alongX ? [0, 0, tilt] : [tilt, 0, 0], c: LOW.woodD, t: 0.05 });
    }
    parent.add(sp.mesh()); return true;
  }

  // ---------- люди, пёс, овцы ----------
  function person(g, shirt, hat, pants) {
    const sh = pastel(shirt), ht = pastel(hat), pn = pastel(pants), skin = pastel('#ffccaa'), dark = new THREE.Color('#5a5a80');
    const sp = new Soup(61);
    sp.add(CYL(0.075, 0.065, 8), { p: [-0.1, 0.3, 0], s: [1, 0.56, 1], c: [dark, dark] }); sp.add(CYL(0.075, 0.065, 8), { p: [0.1, 0.3, 0], s: [1, 0.56, 1], c: [pn, pn] });
    sp.add(ICO(1), { p: [-0.1, 0.04, 0.03], s: [0.09, 0.05, 0.14], c: '#6b5a72' }); sp.add(ICO(1), { p: [0.1, 0.04, 0.03], s: [0.09, 0.05, 0.14], c: '#6b5a72' });
    cap(sp, [0, 0.9, 0], 0.21, 0.7, [sh, sh.clone().lerp(new THREE.Color('#ffffff'), 0.25)], { sz: 0.7, seg: 8 });
    sp.add(ICO(1), { p: [0, 1.38, 0], s: 0.17, c: [skin, skin], j: 0.01 });
    sp.add(ICO(0), { p: [-0.065, 1.39, 0.15], s: 0.026, c: '#46426b' }); sp.add(ICO(0), { p: [0.065, 1.39, 0.15], s: 0.026, c: '#46426b' });
    sp.add(ICO(0), { p: [-0.1, 1.33, 0.14], s: 0.028, c: '#ffa6b4' }); sp.add(ICO(0), { p: [0.1, 1.33, 0.14], s: 0.028, c: '#ffa6b4' });
    sp.add(CYL(0.27, 0.27, 10), { p: [0, 1.52, 0], s: [1, 0.035, 1], c: [ht, ht] }); sp.add(CYL(0.13, 0.17, 9), { p: [0, 1.6, 0], s: [1, 0.15, 1], c: [ht, ht.clone().lerp(new THREE.Color('#ffffff'), 0.2)] });
    cap(sp, [-0.28, 0.9, 0], 0.06, 0.5, [sh, sh], { seg: 6 }); sp.add(ICO(0), { p: [-0.28, 0.66, 0], s: 0.07, c: skin });                    // левая рука висит
    g.add(sp.mesh());
    const arm = new THREE.Group(); arm.position.set(0.28, 1.12, 0);
    const a = new Soup(62); cap(a, [0, -0.22, 0], 0.06, 0.5, [sh, sh], { seg: 6 }); a.add(ICO(1), { p: [0, -0.5, 0], s: 0.07, c: skin });
    arm.add(a.mesh()); g.add(arm); g.userData.arm = arm;
  }
  function dog(g) {
    const br = ['#c68b66', '#dba67c'], dk = ['#8a5a45', '#a06c55'], sp = new Soup(71);
    sp.add(ICO(1), { p: [0, 0.43, 0], s: [0.4, 0.2, 0.17], c: br, j: 0.015 }); sp.add(ICO(1), { p: [0.2, 0.46, 0], s: [0.22, 0.2, 0.17], c: br, j: 0.015 });
    sp.add(ICO(1), { p: [0.46, 0.64, 0], s: [0.16, 0.15, 0.14], c: br, j: 0.01 });                                    // голова
    sp.add(ICO(1), { p: [0.6, 0.58, 0], s: [0.11, 0.075, 0.085], c: '#ffdcc4' }); sp.add(ICO(0), { p: [0.7, 0.6, 0], s: 0.035, c: '#4a3f58' });
    sp.add(ICO(0), { p: [0.56, 0.69, 0.085], s: 0.027, c: '#4a3f58' }); sp.add(ICO(0), { p: [0.56, 0.69, -0.085], s: 0.027, c: '#4a3f58' });
    sp.add(ICO(1), { p: [0.4, 0.74, 0.125], s: [0.05, 0.12, 0.065], r: [0.35, 0, 0.15], c: dk }); sp.add(ICO(1), { p: [0.4, 0.74, -0.125], s: [0.05, 0.12, 0.065], r: [-0.35, 0, 0.15], c: dk });  // уши
    sp.add(TORUS(), { p: [0.36, 0.55, 0], s: 0.125, r: [0, Math.PI / 2, 0], c: '#ff8fa3' });             // ошейник
    for (const [x, z] of [[0.25, 0.1], [0.25, -0.1], [-0.25, 0.1], [-0.25, -0.1]]) { sp.add(CYL(0.05, 0.04, 6), { p: [x, 0.15, z], s: [1, 0.3, 1], c: dk }); sp.add(ICO(0), { p: [x + 0.01, 0.03, z], s: [0.07, 0.04, 0.06], c: '#ffe0cc' }); }
    g.add(sp.mesh());
    const tail = new THREE.Group(); tail.position.set(-0.36, 0.52, 0);
    const tl = new Soup(72); tl.add(CONE(5), { p: [-0.12, 0.06, 0], s: [0.05, 0.3, 0.05], r: [0, 0, Math.PI / 2 - 0.5], c: ['#d9a37d', '#c68b66'] }); tl.add(ICO(0), { p: [-0.26, 0.14, 0], s: 0.04, c: '#ffe0cc' });
    tail.add(tl.mesh()); g.add(tail); g.userData.tail = tail;
  }
  const PUFF = () => gc('puff', () => { const g = new THREE.IcosahedronGeometry(0.55, 1); const P = g.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i); P.setXYZ(i, x + (hv(x, y, z, 1) - 0.5) * 0.09, y + (hv(x, y, z, 2) - 0.5) * 0.09, z + (hv(x, y, z, 3) - 0.5) * 0.09); } g.computeVertexNormals(); g.userData.own = false; return g; });
  const SHADOWMAT = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.2 });
  const SHEEP_DARK = ['#7d7494', '#9a91b0'], SHEEP_LEG = ['#8a8099', '#a89fb8'];
  function sheepMesh(g) {
    const shared = GC.sheepBody;                                   // тело и пух одинаковы у всех овец: геометрия общая (не пересоздаётся и не утекает)
    if (shared) { g.add(new THREE.Mesh(shared.body, VMAT)).castShadow = true; g.children[0].receiveShadow = true; sheepParts(g, shared.tufts); return; }
    const sp = new Soup(81);
    sp.add(ICO(1), { p: [0.6, 0.82, 0], s: [0.19, 0.17, 0.16], c: SHEEP_DARK, j: 0.01 });                               // голова
    sp.add(ICO(1), { p: [0.56, 1.0, 0.2], s: [0.07, 0.05, 0.11], r: [0.5, 0, 0], c: SHEEP_DARK }); sp.add(ICO(1), { p: [0.56, 1.0, -0.2], s: [0.07, 0.05, 0.11], r: [-0.5, 0, 0], c: SHEEP_DARK });   // уши
    sp.add(ICO(0), { p: [0.73, 0.88, 0.09], s: 0.05, c: '#fff6ee' }); sp.add(ICO(0), { p: [0.73, 0.88, -0.09], s: 0.05, c: '#fff6ee' });
    sp.add(ICO(0), { p: [0.765, 0.88, 0.09], s: 0.028, c: '#3d3a58' }); sp.add(ICO(0), { p: [0.765, 0.88, -0.09], s: 0.028, c: '#3d3a58' });
    sp.add(ICO(1), { p: [0.77, 0.76, 0], s: [0.07, 0.05, 0.09], c: '#ffa9c3' });                                          // нос
    sp.add(ICO(1), { p: [-0.5, 0.78, 0], s: 0.1, c: '#fff6ee', j: 0.02 });                                              // хвостик
    for (const [x, z] of [[0.3, 0.2], [0.3, -0.2], [-0.3, 0.2], [-0.3, -0.2]]) { sp.add(CYL(0.065, 0.05, 6), { p: [x, 0.21, z], s: [1, 0.42, 1], c: SHEEP_LEG }); sp.add(ICO(0), { p: [x + 0.01, 0.025, z], s: [0.07, 0.04, 0.065], c: '#3d3a52' }); }
    const body = sp.geometry(); body.userData.own = false;
    const m0 = new THREE.Mesh(body, VMAT); m0.castShadow = m0.receiveShadow = true; g.add(m0);
    const tf = new Soup(82), R = tf.R;
    [[0.36, 0.93, 0.1], [-0.2, 0.96, -0.13], [0.05, 0.95, 0.18], [-0.38, 0.86, 0.1], [0.38, 0.52, -0.26], [-0.32, 0.5, 0.25], [0.1, 0.44, -0.28], [0.3, 0.48, 0.25]].forEach((b, i) => tf.add(ICO(0), { p: b, s: 0.1 + (i % 3) * 0.014, r: [0, R() * 6, 0], c: '#ffffff', j: 0.03, k: i, t: 0.03 }));
    const tg = tf.geometry(); tg.userData.own = false; GC.sheepBody = { body, tufts: tg };
    sheepParts(g, tg);
  }
  function sheepParts(g, tg) {
    const wool = new THREE.Mesh(PUFF(), wmat(C.white)); wool.position.set(0, 0.68, 0); wool.scale.set(0.95, 0.62, 0.66); wool.castShadow = wool.receiveShadow = true; g.add(wool);
    const tm = new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#555555', vertexColors: true }); tm.userData.lpNoTint = true;
    const tufts = new THREE.Mesh(tg, tm); g.add(tufts);
    const sh = new THREE.Mesh(gc('shadowdisc', () => { const d = new THREE.CircleGeometry(0.6, 10); return d; }), SHADOWMAT);
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.02; g.add(sh);
    g.userData.wool = wool; g.userData.tufts = tufts;
  }
  // овца на столе: тело вместо кубиков (скин, голова, ноги); воксели шерсти остаются
  function voxBody(a, cy) {
    if (GC.voxBody && GC.voxBody.cy === cy) { const m = new THREE.Mesh(GC.voxBody.g, VMAT); m.castShadow = m.receiveShadow = true; return m; }      // у всех овец на столе тело одинаковое
    const sp = new Soup(91), sk = pastel(C.skin);
    sp.add(ICO(1), { p: [0, cy, 0], s: [a.x * 0.74, a.y * 0.74, a.z * 0.74], c: [sk, sk.clone().lerp(new THREE.Color('#ffffff'), 0.2)], j: 0.01 });
    sp.add(ICO(1), { p: [0.78, cy + 0.12, 0], s: [0.19, 0.17, 0.16], c: SHEEP_DARK, j: 0.01 });
    sp.add(ICO(1), { p: [0.74, cy + 0.26, 0.2], s: [0.07, 0.05, 0.1], r: [0.5, 0, 0], c: SHEEP_DARK }); sp.add(ICO(1), { p: [0.74, cy + 0.26, -0.2], s: [0.07, 0.05, 0.1], r: [-0.5, 0, 0], c: SHEEP_DARK });
    sp.add(ICO(0), { p: [0.93, cy + 0.17, 0.1], s: 0.05, c: '#fff6ee' }); sp.add(ICO(0), { p: [0.93, cy + 0.17, -0.1], s: 0.05, c: '#fff6ee' });
    sp.add(ICO(0), { p: [0.965, cy + 0.17, 0.1], s: 0.028, c: '#3d3a58' }); sp.add(ICO(0), { p: [0.965, cy + 0.17, -0.1], s: 0.028, c: '#3d3a58' });
    sp.add(ICO(1), { p: [0.96, cy + 0.02, 0], s: [0.07, 0.05, 0.09], c: '#ffa9c3' });
    const lh = cy - a.y * 0.74 + 0.08;
    for (const [x, z] of [[0.36, 0.2], [0.36, -0.2], [-0.36, 0.2], [-0.36, -0.2]]) sp.add(CYL(0.095, 0.075, 6), { p: [x, lh / 2, z], s: [1, lh, 1], c: SHEEP_LEG, j: 0.01 });
    const g = sp.geometry(); g.userData.own = false; GC.voxBody = { g, cy };
    const m = new THREE.Mesh(g, VMAT); m.castShadow = m.receiveShadow = true; return m;
  }
  // кусочек шерсти: икосаэдр с мягкими (сглаженными) нормалями, чтобы воксели читались как комочки ваты
  const WOOL = () => gc('wool', () => { const g = new THREE.IcosahedronGeometry(0.66, 0), P = g.attributes.position, N = new Float32Array(P.count * 3), v = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) { v.set(P.getX(i), P.getY(i), P.getZ(i)).normalize(); N[i * 3] = v.x; N[i * 3 + 1] = v.y; N[i * 3 + 2] = v.z; }
    g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); return g; });
  function voxStyle(v) {
    const low = style === 'lowpoly', g = v.g;
    if (!v.lpb) v.lpb = { blocks: g.children.slice(0, v.nBody), low: null };
    if (low && !v.lpb.low) v.lpb.low = voxBody(v.a, v.cy);
    v.lpb.blocks.forEach(o => g.remove(o)); if (v.lpb.low) g.remove(v.lpb.low);
    const nb = low ? v.lpb.low : null; if (low) g.add(nb); else v.lpb.blocks.forEach(o => g.add(o));
    v.inst.geometry = low ? WOOL() : UNIT;
    v.inst.material.color.setHex(low ? 0xfff4e8 : 0xffffff); v.inst.material.emissive.setHex(low ? 0x403a36 : 0x383838);
  }

  // виды сущностей: low-вариант строится здесь, «кубический» — исходной функцией из game3d.js
  const SK = {
    person: { low: (g, a) => person(g, a[0], a[1], a[2]), blocks: a => makePerson(a[0], a[1], a[2]) },
    dog: { low: g => dog(g), blocks: () => makeDog() },
    sheep: { low: g => sheepMesh(g), blocks: () => makeSheepMesh() },
  };
  function clearKids(g) {
    for (let i = g.children.length - 1; i >= 0; i--) { const o = g.children[i]; g.remove(o); if (o.geometry && o.geometry.userData.own && o.geometry.dispose) o.geometry.dispose(); }
    delete g.userData.arm; delete g.userData.tail; delete g.userData.wool; delete g.userData.tufts;
  }
  function restyle(g) {
    const lp = g.userData.lp; clearKids(g);
    if (style === 'lowpoly') SK[lp.kind].low(g, lp.args);
    else {
      forced = true; const g2 = SK[lp.kind].blocks(lp.args); forced = false; scene.remove(g2);
      [...g2.children].forEach(c => g.add(c)); for (const k in g2.userData) if (k !== 'lp') g.userData[k] = g2.userData[k];
    }
  }

  // ---------- материалы: пастель ----------
  const tintable = m => m && (m.isMeshLambertMaterial || m.isMeshBasicMaterial) && !m.map && !m.vertexColors && !m.transparent && !m.userData.lpNoTint;
  function applyTint(m) {
    const u = m.userData; if (u.lpc === undefined) return;
    if (style === 'lowpoly') { m.color.copy(pastel(u.lpc)); if (u.lpe) m.emissive.copy(m.color).multiplyScalar(u.lpk); }
    else { m.color.setHex(u.lpc); if (u.lpe) m.emissive.setHex(u.lpe); }
  }
  function tint(m) {
    if (!tintable(m)) return m;
    if (m.userData.lpc === undefined) {
      m.userData.lpc = m.color.getHex(); m.userData.lpe = m.emissive ? m.emissive.getHex() : 0; m.userData.lpk = m.userData.lpe && m.color.r > 0.01 ? m.emissive.r / m.color.r : 0.25; reg.push(m);
    }
    applyTint(m); return m;
  }

  // ---------- свет, туман, небо ----------
  let lowSky = null;
  function glob() {
    const low = style === 'lowpoly';
    if (!base.ok) {
      base.ok = true; base.fog = scene.fog.color.getHex(); base.near = scene.fog.near; base.far = scene.fog.far; base.hemi = [hemi.color.getHex(), hemi.groundColor.getHex(), hemi.intensity]; base.sun = [sun.color.getHex(), sun.intensity]; base.sky = skyDome.material.map;
    }
    if (low && !lowSky) {
      const c = document.createElement('canvas'); c.width = 2; c.height = 64; const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 64);
      [[0, LOW.skyTop], [0.3, LOW.skyMid], [0.46, LOW.skyLow], [0.5, LOW.fog], [1, LOW.fog]].forEach(([p, col]) => gr.addColorStop(p, col));
      g.fillStyle = gr; g.fillRect(0, 0, 2, 64); lowSky = new THREE.CanvasTexture(c); lowSky.magFilter = lowSky.minFilter = THREE.LinearFilter;
    }
    scene.background.set(low ? LOW.fog : base.fog); scene.fog.color.set(low ? LOW.fog : base.fog); scene.fog.near = low ? 44 : base.near; scene.fog.far = low ? 112 : base.far;
    hemi.color.set(low ? LOW.hemiSky : base.hemi[0]); hemi.groundColor.set(low ? LOW.hemiGround : base.hemi[1]); hemi.intensity = low ? 0.74 : base.hemi[2];
    sun.color.set(low ? LOW.sun : base.sun[0]); sun.intensity = low ? 0.44 : base.sun[1];
    skyDome.material.map = low ? lowSky : base.sky; skyDome.material.needsUpdate = true;
    (waters || []).forEach(w => {                                  // пруд: в low poly — спокойный пастельный цвет без мерцания
      const i = ripples.indexOf(w);
      if (low) { if (i >= 0) ripples.splice(i, 1); w.material.color.set('#86c7e4'); w.material.emissive.set('#3a7ea3'); w.material.emissiveIntensity = 0.3; w.material.opacity = 0.92; }
      else if (i < 0) ripples.push(w);
    });
  }

  function showSite(s) {
    if (style === 'lowpoly') {
      if (!s.B) { s.B = new THREE.Group(); s.parent.add(s.B); s.low(s.B); s.B.updateMatrix(); }
      if (s.A.parent) s.parent.remove(s.A); if (!s.B.parent) s.parent.add(s.B);
    } else { if (s.B && s.B.parent) s.parent.remove(s.B); if (!s.A.parent) s.parent.add(s.A); }
  }
  function apply() {
    if (!waters) waters = ripples.slice();
    glob();
    sites.forEach(showSite);
    const skip = new Set(); if (typeof stations !== 'undefined') stations.forEach(st => { skip.add(st.topMat); skip.add(st.discMat); });
    scene.traverse(o => { const m = o.material; if (m && m.isMaterial && !skip.has(m)) tint(m); });
    reg.forEach(applyTint);
    scene.traverse(o => { if (o.userData && o.userData.lp && o.userData.lp.kind !== 'vox') restyle(o); });
    if (typeof stations !== 'undefined') stations.forEach(st => { if (st.vox) voxStyle(st.vox); });
    if (typeof sheep !== 'undefined') sheep.forEach(s => applyLook(s));
    if (typeof penBuilt !== 'undefined') { penBuilt = ''; }          // загон перестроится при следующем кадре в нужном стиле
    scene.traverse(o => { if (o.material && o.material.isMaterial) o.material.needsUpdate = true; });
  }

  return {
    get on() { return style === 'lowpoly'; },
    get style() { return style; },
    hAt, pastel, Soup,
    // выбор стиля при старте мира: адрес ?style=lowpoly > сохранённая настройка > сохранение игры > кубики
    init() {
      const ok = v => v === 'lowpoly' || v === 'blocks' ? v : (v === 'low' || v === 'lp' ? 'lowpoly' : null);
      let u = null, pref = null;
      try { u = new URLSearchParams(location.search).get('style'); } catch (e) {}
      try { pref = localStorage.getItem(PREF_KEY); } catch (e) {}
      style = ok(u) || ok(pref) || ok(S.style) || 'blocks'; S.style = style; glob();
    },
    set(s) {
      if (s !== 'lowpoly' && s !== 'blocks') return; if (s === style) return;
      style = s; S.style = s; try { localStorage.setItem(PREF_KEY, s); } catch (e) {}
      apply();
    },
    apply,
    tint,
    begin: parent => parent.children.length,
    end(parent, tok, low) {
      const A = new THREE.Group(); A.name = 'lp-blocks'; parent.children.slice(tok).forEach(k => A.add(k)); parent.add(A);
      const s = { parent, A, B: null, low }; sites.push(s); showSite(s); return s;
    },
    skin(g, kind, args) {
      if (forced) return g;
      g.userData.lp = { kind, args: args || [] }; if (style === 'lowpoly') restyle(g); return g;
    },
    // овца на столе: вызывается в конце makeVoxSheep
    vox(v) { if (style === 'lowpoly') voxStyle(v); return v; },
    // кисти игры: вид шерсти овцы в загоне (пух скрывается у остриженной)
    look(s, shorn) {
      const u = s.mesh.userData, t = u.tufts; if (!t) return;
      t.visible = !shorn; const w = u.wool.material;
      if (w.userData.coat) { t.material.color.set(w.userData.coat); t.material.emissive.copy(t.material.color).multiplyScalar(0.25); }   // шерсть с текстурой: белый цвет материала, цвет вида — в userData.coat
      else { t.material.color.copy(w.color); t.material.emissive.copy(w.emissive || w.color); }
    },
    fence, ground: groundMesh, tree, bush, details, decor, paths, pond, cloud, barn, awning, kennelRoof,
  };
})();
