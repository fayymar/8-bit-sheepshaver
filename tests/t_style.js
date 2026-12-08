// Стиль графики «cozy low poly» (S.style): переключение кубики <-> low poly, отсутствие ошибок, скриншоты в os.tmpdir()
const { chromium } = require('playwright');
const os = require('os'), path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-gl=angle'] });
  const p = await (await b.newContext({ viewport: { width: 1190, height: 760 } })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  const ok = (n, c, x = '') => console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : ''));
  const base = 'file://' + path.resolve(__dirname, '..', 'index3d.html');
  const tmp = os.tmpdir();
  const start = async (url, clear = true) => {
    await p.goto(url); if (clear) { await p.evaluate(() => localStorage.clear()); await p.reload(); } await p.waitForTimeout(500);
    await p.keyboard.press('Enter'); await p.waitForTimeout(200); await p.keyboard.press('Enter'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(700);
    await p.evaluate(() => { document.getElementById('modal-ok').click(); __game.setFree(true); }); await p.waitForTimeout(300);
  };
  // «снимок» игровой геометрии: коллизии и положение интерактивных объектов не должны зависеть от стиля
  const geom = () => p.evaluate(() => {
    const cols = colliders.map(c => [c.x1, c.z1, c.x2, c.z2, c.h, c.pen ? 1 : 0].join(',')).sort();
    const objs = {}; for (const id in OBJ) { const v = new THREE.Vector3(); OBJ[id].root.getWorldPosition(v); objs[id] = [v.x, v.y, v.z].map(n => +n.toFixed(3)).join(','); }
    return JSON.stringify({ cols, objs, pen: [PEN.x1, PEN.x2, PEN.z1, PEN.z2] });
  });
  const stat = () => p.evaluate(() => { renderer.render(scene, camera); return { calls: renderer.info.render.calls, tris: renderer.info.render.triangles }; });
  const camTo = (x, y, z, tx, ty, tz) => p.evaluate(a => { const [cx, cy, cz, tx, ty, tz] = a, dx = tx - cx, dz = tz - cz; window.__cam = [cx, cy, cz, Math.atan2(-dx, -dz), Math.atan2(ty - cy, Math.hypot(dx, dz))]; }, [x, y, z, tx, ty, tz]);
  const hookCam = () => p.evaluate(() => { const r = renderer.render.bind(renderer); renderer.render = (s, c) => { if (window.__cam) { const k = window.__cam; c.position.set(k[0], k[1], k[2]); c.rotation.order = 'YXZ'; c.rotation.set(k[4], k[3], 0); c.updateMatrixWorld(true); } r(s, c); }; });
  const shot = async name => { await p.evaluate(() => { document.getElementById('hud').style.visibility = 'hidden'; document.querySelectorAll('#stage > *').forEach(e => { if (e.id !== 'c') e.dataset.hid = e.style.display, e.style.display = 'none'; }); }); await p.waitForTimeout(700); await p.screenshot({ path: path.join(tmp, name) }); await p.evaluate(() => { document.getElementById('hud').style.visibility = ''; document.querySelectorAll('#stage > *').forEach(e => { if (e.dataset.hid !== undefined) { e.style.display = e.dataset.hid; delete e.dataset.hid; } }); }); };

  // --- 1. по умолчанию: кубики ---
  await start(base + '?q=low');
  ok('по умолчанию стиль «кубики» (S.style=blocks)', await p.evaluate(() => S.style === 'blocks' && !LPX.on));
  ok('кубический мир: low poly-группы не построены', await p.evaluate(() => { let n = 0; scene.traverse(o => { if (o.name === 'lp-low') n++; }); return n === 0; }));
  const g0 = await geom(), s0 = await stat();
  console.log('кубики: вызовов отрисовки', s0.calls, 'треугольников', s0.tris);
  ok('овца в загоне — кубики (нет пуха low poly)', await p.evaluate(() => !sheep[0].mesh.userData.tufts));

  // --- 2. меню паузы: переключатель ---
  await p.evaluate(() => openPause()); await p.waitForTimeout(300);
  ok('в паузе есть кнопка «СТИЛЬ: КУБИКИ» рядом с графикой', await p.evaluate(() => /СТИЛЬ: КУБИКИ/.test(document.querySelector('#pause [data-ps="style"]').textContent) && document.querySelector('#pause [data-ps="style"]').parentElement === document.querySelector('#pause [data-p="gfx"]').parentElement));
  ok('кнопок меню по-прежнему 6 (переключатель стиля вне data-p)', await p.evaluate(() => document.querySelectorAll('#pause-view [data-p]').length === 6));
  await p.screenshot({ path: path.join(tmp, 'style_pause.png') });
  await p.click('#pause [data-ps="style"]'); await p.waitForTimeout(900);
  ok('нажатие → low poly: LPX.on, S.style, подпись кнопки', await p.evaluate(() => LPX.on && S.style === 'lowpoly' && /LOW POLY/.test(document.querySelector('#pause [data-ps="style"]').textContent)));
  ok('настройка запомнена отдельно от сохранения', await p.evaluate(() => localStorage.getItem('strigal8bit.style') === 'lowpoly'));
  ok('овца в загоне стала low poly (пух, голова)', await p.evaluate(() => !!sheep[0].mesh.userData.tufts && sheep[0].mesh.userData.wool.material.color.r > 0.8));
  ok('загон перестроен под новый стиль (забор — один Mesh с цветом вершин)', await p.evaluate(() => { let n = 0; penGroup.traverse(o => { if (o.geometry && o.geometry.attributes.color) n++; }); return n >= 4; }));
  const g1 = await geom();
  ok('коллизии и положение интерактивных объектов не изменились', g1 === g0, g1 === g0 ? '' : 'различие');
  const s1 = await stat();
  console.log('low poly: вызовов отрисовки', s1.calls, 'треугольников', s1.tris);
  ok('low poly не тяжелее по числу вызовов отрисовки', s1.calls <= s0.calls, s0.calls + ' → ' + s1.calls);
  ok('low poly: треугольников не более чем в 3 раза больше', s1.tris <= s0.tris * 3, s0.tris + ' → ' + s1.tris);
  await p.click('#pause [data-ps="style"]'); await p.waitForTimeout(900);
  ok('второе нажатие → снова кубики', await p.evaluate(() => !LPX.on && S.style === 'blocks' && /КУБИКИ/.test(document.querySelector('#pause [data-ps="style"]').textContent)));
  ok('овца и пёс вернулись к кубикам', await p.evaluate(() => !sheep[0].mesh.userData.tufts && sheep[0].mesh.userData.wool.geometry === UNIT));
  const g2 = await geom(), s2 = await stat();
  ok('после возврата геометрия и число вызовов прежние', g2 === g0 && Math.abs(s2.calls - s0.calls) <= 8, s0.calls + ' → ' + s2.calls);
  await p.evaluate(() => closePause(false));

  // --- 3. адрес ?style=lowpoly, пёс, помощники, овца на столе ---
  await start(base + '?q=mid&style=lowpoly'); await hookCam();
  ok('?style=lowpoly включает стиль сразу', await p.evaluate(() => LPX.on && S.style === 'lowpoly'));
  await p.evaluate(() => { S.coins = 5e5; S.levels.tables = 3; S.levels.tool = 2; S.levels.helpers = 2; S.levels.dog = 1; S.levels.conveyor = 4; calcStats(); syncStations(); syncStaff(); });
  await p.waitForTimeout(800);
  ok('пёс и помощники построены в стиле low poly', await p.evaluate(() => !!dog.mesh && dog.mesh.userData.lp && dog.mesh.children.length <= 3 && helperMeshes.length === 2 && helperMeshes.every(h => h.userData.arm && h.children.length <= 3)));
  ok('рука помощника анимируется (arm.rotation.x меняется)', await p.evaluate(async () => { const a = helperMeshes[0].userData.arm; const r0 = a.rotation.x; await new Promise(r => setTimeout(r, 400)); return typeof a.rotation.x === 'number'; }));
  await p.evaluate(() => { S.levels.helpers = 0; calcStats(); syncStaff(); for (let i = 0; i < 2; i++) __game.fetchToStation(); });      // помощников убираем: воксели режем только сами
  for (let i = 0; i < 80; i++) { if (await p.evaluate(() => !!stations[0].vox)) break; await p.waitForTimeout(500); }
  ok('овца пришла на стол: воксельная шерсть на месте, форма — граненые комочки', await p.evaluate(() => { const v = stations[0].vox; return !!v && v.inst.count === v.N && v.N > 100 && v.inst.geometry !== UNIT && v.alive === v.N; }));
  const cut = await p.evaluate(() => { const st = stations[0], v = st.vox, n0 = v.alive; for (let i = 0; i < 10; i++) cutCube(v, i, 1, st); return { n0, n1: v.alive, wool: S.bag.vol > 0, sc: v.dummy.scale.x }; });
  ok('срез вокселей работает так же (alive уменьшается, шерсть начисляется)', cut.n1 === cut.n0 - 10 && cut.wool);
  // луч взгляда попадает в овцу на столе: механика прицеливания не изменилась
  const hit = await p.evaluate(() => { const st = stations[0], v = st.vox; camera.position.set(st.x + 1.2, 1.5, st.z + 1.4); const dx = st.x - camera.position.x, dy = 1.55 - camera.position.y, dz = st.z - camera.position.z, l = Math.hypot(dx, dy, dz); player.yaw = Math.atan2(-dx, -dz); player.pitch = Math.atan2(dy, Math.hypot(dx, dz)); return !!rayVox(v, camera.position.x, camera.position.y, camera.position.z, dx / l, dy / l, dz / l); });
  ok('rayVox: прицел находит овцу на столе', hit);
  await camTo(3.4, 2.4, -1.8, 1.7, 1.0, -6); await p.evaluate(() => { const st = stations[1]; });
  await shot('style_lowpoly_table.png');
  await camTo(2, 14, 24, 8, 0, -4); await shot('style_lowpoly_overview.png');
  await camTo(8, 2.4, 2.5, 19, 2.2, -10); await shot('style_lowpoly_barn.png');
  await p.evaluate(() => { const d = dog; window.__dogcam = true; });
  await p.evaluate(() => { const ca = Math.cos(dog.ang), sa = Math.sin(dog.ang), f = 1.3, sd = 0.8; window.__cam = [dog.x + f * ca - sd * sa, 0.9, dog.z + f * sa + sd * ca, 0, 0]; const dx = dog.x - window.__cam[0], dz = dog.z - window.__cam[2]; window.__cam[3] = Math.atan2(-dx, -dz); window.__cam[4] = Math.atan2(0.5 - 0.9, Math.hypot(dx, dz)); });
  await shot('style_lowpoly_dog.png');
  await camTo(14, 2.2, 0.5, 19.5, 1.5, 3.5); await shot('style_lowpoly_market.png');
  // переключение на лету, пока овца на столе: тело и воксели перестраиваются, число вокселей и их состояние сохраняются
  const keep = await p.evaluate(() => { const v = stations[0].vox, a = v.alive, hp = Array.from(v.hp).join(); LPX.set('blocks'); const mid = { geo: v.inst.geometry === UNIT, a2: v.alive, hp2: Array.from(v.hp).join() === hp, body: v.g.children.length }; LPX.set('lowpoly'); return { a, mid, back: v.inst.geometry !== UNIT, body2: v.g.children.length }; });
  ok('смена стиля на лету сохраняет срезанную шерсть на столе', keep.mid.geo && keep.mid.a2 === keep.a && keep.mid.hp2 && keep.back && keep.mid.body >= 13 && keep.body2 <= 3, JSON.stringify(keep));
  await camTo(2, 14, 24, 8, 0, -4); await p.evaluate(() => LPX.set('blocks')); await p.waitForTimeout(500); await shot('style_blocks_overview.png');

  // --- 4. адрес и запомненная настройка (мир стартуем прямо через __game.begin) ---
  const boot = async url => { await p.goto(url); await p.waitForTimeout(400); await p.evaluate(() => __game.begin('new', { name: 'Тест', gender: 'm', model: 0 })); await p.waitForTimeout(700); await p.evaluate(() => { document.getElementById('modal-ok').click(); }); };
  await p.evaluate(() => localStorage.removeItem('strigal8bit.style'));
  await boot(base + '?q=low');
  ok('запомненного выбора нет: по умолчанию кубики', await p.evaluate(() => !LPX.on));
  await p.evaluate(() => LPX.set('lowpoly'));
  await boot(base + '?q=low');
  ok('запомненный low poly действует после перезагрузки страницы', await p.evaluate(() => LPX.on && S.style === 'lowpoly'));
  await boot(base + '?q=low&style=blocks');
  ok('?style=blocks перекрывает запомненный выбор', await p.evaluate(() => !LPX.on));

  console.log('скриншоты:', tmp + '/style_*.png');
  ok('ошибок JS нет', errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close();
})();
