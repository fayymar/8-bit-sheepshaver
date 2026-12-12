// Текстуры из Figma (assets/textures → TEXDATA в сборке, модуль TEX в src/game3d.js).
// Проверяет: все картинки манифеста загружены и нужного размера; земля, дорожки, таблички, овцы, инструменты 0–3 их используют;
// фильтр «ближайший сосед»; кубики шерсти на столе берут цвета из пикселей текстуры; ?tex=off — всё по-старому.
// Скриншоты кладёт в SHOT_DIR (по умолчанию временная папка): tex_field.png, tex_barn.png, tex_table.png.
const { chromium } = require('playwright'); const path = require('path'); const fs = require('fs'); const os = require('os');
const MAN = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', 'assets', 'textures', 'manifest.json'), 'utf8'));
const SHOT = process.env.SHOT_DIR || os.tmpdir();
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-gl=angle'] });
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); let fails = 0;
  const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
  const url = 'file://' + path.resolve(__dirname, '..', 'index3d.html') + '?q=low';
  const start = async q => {
    await p.goto(url); await p.evaluate(() => localStorage.clear()); await p.goto(url + q); await p.waitForTimeout(400);
    await p.keyboard.press('Enter'); await p.waitForTimeout(200); await p.keyboard.press('Enter'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(600);
    await p.evaluate(() => { if (!document.getElementById('modal').classList.contains('hidden')) document.getElementById('modal-ok').click(); __game.setFree(true); const t = document.getElementById('tut'); if (t) t.style.display = 'none'; });
  };
  const view = async (x, z, yaw, pitch, file) => {
    await p.evaluate(([x, z, yaw, pitch]) => { const pl = __game.player; pl.x = x; pl.z = z; pl.yaw = yaw; pl.pitch = pitch; }, [x, z, yaw, pitch]);
    await p.waitForTimeout(700); await p.screenshot({ path: path.join(SHOT, file) });
  };

  await start('');
  ok('в сборке все текстуры манифеста', await p.evaluate(n => TEX.names().length === n, Object.keys(MAN).length), Object.keys(MAN).length + ' шт.');
  await p.waitForFunction(() => TEX.names().every(k => TEX.ok(k)), null, { timeout: 5000 }).catch(() => {});
  const sizes = await p.evaluate(() => Object.fromEntries(TEX.names().map(k => [k, [TEX.img[k].naturalWidth, TEX.img[k].naturalHeight]])));
  const badSize = Object.keys(MAN).filter(k => !sizes[k] || sizes[k][0] !== MAN[k].w || sizes[k][1] !== MAN[k].h);
  ok('все картинки загружены, размер 1:1 как в манифесте', badSize.length === 0, badSize.join(', '));
  let r = await p.evaluate(() => {
    const isImg = (m, k) => !!(m && m.map && m.map.image === TEX.img[k]);
    let ground = null; __game.scene.traverse(o => { if (!ground && o.isMesh && o.geometry && o.geometry.type === 'PlaneGeometry' && o.geometry.parameters.width === 260) ground = o; });
    let paths = 0; __game.scene.traverse(o => { if (o.isMesh && isImg(o.material, 'path')) paths++; });
    const sh = __game.sheep.find(s => s.ready && !s.golden), w = sh.mesh.userData.wool;
    let head = false, legs = 0; sh.mesh.traverse(o => { if (o.isMesh && Array.isArray(o.material) && isImg(o.material[0], 'skin_sheep_head_front') && isImg(o.material[1], 'skin_sheep_head_side')) head = true; if (o.isMesh && isImg(o.material, 'skin_sheep_leg')) legs++; });
    const tools = [0, 1, 2, 3].map(l => { let n = 0; buildToolModel(l).traverse(o => { if (o.isMesh && isImg(o.material, 'skin_tool_tool' + l)) n++; }); return n; });
    let t4 = 0; buildToolModel(4).traverse(o => { if (o.isMesh && o.material.map) t4++; });
    return { ground: isImg(ground && ground.material, 'grass'), gRep: ground && ground.material.map.repeat.x, gMag: ground && ground.material.map.magFilter === THREE.NearestFilter,
      paths, wool: isImg(w.material, 'skin_sheep_wool_normal'), woolMag: w.material.map && w.material.map.magFilter === THREE.NearestFilter && w.material.map.minFilter === THREE.NearestFilter, head, legs, tools, t4 };
  });
  ok('земля — трава из Figma, повтор 65, пиксели без сглаживания', r.ground && r.gRep === 65 && r.gMag, JSON.stringify({ g: r.ground, rep: r.gRep, mag: r.gMag }));
  ok('три дорожки с текстурой path', r.paths === 3, 'дорожек: ' + r.paths);
  ok('овца в поле: шерсть, морда/бока головы, 8 ног и копыт с текстурами', r.wool && r.woolMag && r.head && r.legs === 8, JSON.stringify({ wool: r.wool, mag: r.woolMag, head: r.head, legs: r.legs }));
  ok('инструменты 0–3 с текстурой корпуса, 4 и 5 без', r.tools.every(n => n > 0) && r.t4 === 0, JSON.stringify(r.tools) + ' / ур.4: ' + r.t4);
  // таблички: фон из картинки (цвет пикселя в углу — не прежний тёмно-синий #1d2b53)
  r = await p.evaluate(() => {
    let px = null; __game.scene.traverse(o => { if (!px && o.isMesh && o.material && o.material.map && o.material.map.image instanceof HTMLCanvasElement && o.material.map.image.width === 128) { const g = o.material.map.image.getContext('2d'); px = Array.from(g.getImageData(10, 6, 1, 1).data.slice(0, 3)); } });
    tablePriceTick(); const st = __game.stations.find(s => s.card && s.i >= __game.ST.stations); const cg = st && st.card.userData.c ? Array.from(st.card.userData.c.getContext('2d').getImageData(4, 4, 1, 1).data.slice(0, 3)) : null;
    return { px, cg };
  });
  ok('табличка: фон из sign_bg, а не прежняя заливка', r.px && !(r.px[0] === 29 && r.px[1] === 43 && r.px[2] === 83), JSON.stringify(r.px));
  ok('ценник стола: фон из sign_bg, а не кремовая рамка', !r.cg || !(r.cg[0] === 255 && r.cg[1] === 241 && r.cg[2] === 232), JSON.stringify(r.cg));
  // овца на столе: цвета кубиков — из пикселей текстуры шерсти
  r = await p.evaluate(() => {
    const v = makeVoxSheep(false, 'normal'), d = TEX.pixels('skin_sheep_wool_normal'), set = new Set();
    for (let i = 0; i < d.data.length; i += 4) set.add(d.data[i] + ',' + d.data[i + 1] + ',' + d.data[i + 2]);
    const a = v.inst.instanceColor.array; let hit = 0, uniq = new Set();
    for (let i = 0; i < v.N; i++) { const k = Math.round(a[i * 3] * 255) + ',' + Math.round(a[i * 3 + 1] * 255) + ',' + Math.round(a[i * 3 + 2] * 255); if (set.has(k)) hit++; uniq.add(k); }
    let shorn = false; v.g.traverse(o => { if (o.isMesh && o.material && o.material.map && o.material.map.image === TEX.img.skin_sheep_shorn) shorn = true; });
    return { N: v.N, hit, uniq: uniq.size, shorn };
  });
  ok('овца на столе: каждый кубик — пиксель текстуры шерсти', r.hit === r.N && r.uniq > 5, JSON.stringify(r));
  ok('овца на столе: тело из текстуры shorn', r.shorn);
  // золотая овца в поле получает золотую шерсть
  r = await p.evaluate(() => { const sh = __game.sheep.find(s => s.ready); sh.golden = true; applyLook(sh); const ok1 = sh.mesh.userData.wool.material.map.image === TEX.img.skin_sheep_wool_golden; sh.golden = false; applyLook(sh); return ok1; });
  ok('золотая овца — текстура wool_golden', r);

  // скриншоты: поле с загоном, сарай с табличкой, стол с овцой
  await view(2, -2.2, 0.5, -0.12, 'tex_field.png');
  await view(19, 2, 0, 0.32, 'tex_barn.png');
  await p.evaluate(() => { const g = __game, s = g.sheep.find(x => x.state === 'pen' && x.ready), st = g.stations[0]; s.x = st.x; s.z = st.z + 0.6; g.sendToStation(s, st); });
  await p.waitForFunction(() => !!__game.stations[0].vox, null, { timeout: 15000 }).catch(() => {});
  const st0 = await p.evaluate(() => ({ x: __game.stations[0].x, z: __game.stations[0].z }));
  await view(st0.x - 1.6, st0.z + 1.9, -0.7, -0.45, 'tex_table.png');

  // ?tex=off — всё по-старому
  await start('&tex=off');
  r = await p.evaluate(() => {
    let ground = null; __game.scene.traverse(o => { if (!ground && o.isMesh && o.geometry && o.geometry.type === 'PlaneGeometry' && o.geometry.parameters.width === 260) ground = o; });
    const sh = __game.sheep.find(s => s.ready);
    return { n: TEX.names().length, canvas: ground.material.map.image instanceof HTMLCanvasElement, woolMap: !!sh.mesh.userData.wool.material.map };
  });
  ok('?tex=off: текстуры кодом, как раньше', r.n === 0 && r.canvas && !r.woolMap, JSON.stringify(r));
  ok('без ошибок страницы', errs.length === 0, errs.join(' | '));
  await b.close(); process.exit(fails ? 1 : 0);
})();
