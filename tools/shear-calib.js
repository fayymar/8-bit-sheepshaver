// Бот-стригаль: меряет время ручной стрижки одной овцы для каждого инструмента (ширина/лезвия/стол на 0).
// Запуск (после python3 src/build3d.py):  node tools/shear-calib.js [greedy|lathe] [скорости_прицела=0.8]
//  greedy — «ищет клочки»: прицел едет со скоростью vAim м/с к ближайшей несрезанной клетке на видимой стороне;
//           клетку, которую не берёт луч (за кожей), пропускает за 0,1 с; когда спереди шерсти нет — после реакции 0,25 с
//           крутит овцу колёсиком (≈4,5·rot рад/с).
//  lathe  — «токарный» приём: держит X (овца крутится 2,2·rot рад/с), прицел ходит вверх-вниз по фронту.
// Вывод: время по 3 повторам (w — ожидание/поворот, c — кадры, где что-то срезалось, s — пропуски). Цель: ECON.upg.tool.value.
const { chromium } = require('playwright');
const mode = process.argv[2] === 'lathe' ? 'lathe' : 'greedy';
const vAims = (process.argv[3] || '0.8').split(',').map(Number);
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--use-gl=angle'] });
  const p = await (await b.newContext({ viewport: { width: 960, height: 600 } })).newPage();
  const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  await p.goto('file://' + require('path').resolve(__dirname, '../index3d.html') + '?q=low'); await p.evaluate(()=>localStorage.clear()); await p.reload(); await p.waitForTimeout(500);
  await p.keyboard.press('Enter'); await p.waitForTimeout(200); await p.keyboard.press('Enter'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(500);
  await p.evaluate(()=>{ document.getElementById('modal-ok').click(); __game.setFree(true); });
  const out = await p.evaluate(([vAims, mode])=>{
    const res = {};
    const st = stations[0];
    for (const vAim of vAims) for (let L = 0; L <= 5; L++) {
      const times = [];
      for (let rep = 0; rep < 3; rep++) {
        S.levels = { tool: L, bag: 6 }; S.equip = null; calcStats();
        if (st.vox) { scene.remove(st.vox.g); st.vox = null; }
        const v = makeVoxSheep(false); v.g.position.set(st.x, TABLE_TOP, st.z); v.g.rotation.y = rep * 0.7; scene.add(v.g); st.vox = v; st.sheep = sheep[0];
        const eye = new THREE.Vector3(st.x, 1.62, st.z + 1.45), C0 = new THREE.Vector3(st.x, TABLE_TOP + v.cy, st.z);
        player.x = eye.x; player.z = eye.z; player.y = 0;
        let lastHp=1e9, tw=0,tc=0,ts=0; const aim = C0.clone(); let tgt = -1, wait = 0, t = 0, onT = 0; const skip = new Set(); const E = eye.clone().sub(C0).normalize(); const dt = 1 / 60, wp = new THREE.Vector3();
        mouse.down = true;
        while (v.alive > v.N * ST.finishThr && t < 400) {
          S.bag.vol = 0;
          if (mode === 'lathe') {
          // «токарный» приём: держим X (овца крутится), прицел ходит вверх-вниз по фронту и чуть вбок
          v.g.rotation.y += 2.2 * ST.tabRot * dt; tw += dt;
          const H = v.a.y * 0.95, ph = (t * vAim) % (4 * H), yy = ph < 2 * H ? -H + ph : 3 * H - ph;
          aim.set(C0.x + Math.sin(t * 0.9) * Math.max(v.a.x, v.a.z) * 0.6, C0.y + yy, C0.z);
          } else {
          v.g.updateMatrixWorld(true);
          const facing = i => { if (skip.has(i)) return false; wp.copy(v.pts[i]); v.g.localToWorld(wp); const n = wp.clone().sub(C0); n.x /= v.a.x; n.y /= v.a.y; n.z /= v.a.z; n.normalize(); return n.dot(E) > 0.35; };
          if (tgt < 0 || v.hp[tgt] <= 0 || !facing(tgt)) {
            let best = -1, bd = 1e9;
            for (let i = 0; i < v.N; i++) { if (v.hp[i] <= 0 || !facing(i)) continue; wp.copy(v.pts[i]); v.g.localToWorld(wp); const d = wp.distanceTo(aim); if (d < bd) { bd = d; best = i; } }
            tgt = best; onT = 0; lastHp = 1e9;
          }
          if (tgt >= 0 && aim.distanceTo((wp.copy(v.pts[tgt]), v.g.localToWorld(wp))) < 0.01) { onT += dt; if (onT > 0.1 && v.hp[tgt] >= lastHp - 1e-9) { skip.add(tgt); tgt = -1; ts+=0.1; continue; } lastHp = v.hp[tgt]; }
          if (tgt < 0) { wait += dt; tw+=dt; if (wait > 0.25) { v.g.rotation.y += 4.5 * ST.tabRot * dt; skip.clear(); } }
          else {
            wait = 0; wp.copy(v.pts[tgt]); v.g.localToWorld(wp);
            const d = wp.clone().sub(aim), len = d.length(), stepL = vAim * dt; if (len > stepL) aim.addScaledVector(d, stepL / len); else aim.copy(wp);
          }
          }
          const dir = aim.clone().sub(eye).normalize();
          player.yaw = Math.atan2(-dir.x, -dir.z); player.pitch = Math.asin(dir.y);
          camera.position.copy(eye); camera.rotation.set(player.pitch, player.yaw, 0); camera.updateMatrixWorld(true);
          let h0=0; for(let i=0;i<v.N;i++) h0+=Math.max(0,v.hp[i]); manualShear(dt); let h1=0; for(let i=0;i<v.N;i++) h1+=Math.max(0,v.hp[i]); if(h1<h0-1e-9) tc+=dt; t += dt;
        }
        mouse.down = false; times.push(+t.toFixed(1)+'(w'+tw.toFixed(0)+' c'+tc.toFixed(0)+' s'+ts.toFixed(0)+')');
        scene.remove(v.g); st.vox = null; st.sheep = null;
      }
      res[`v${vAim}_tool${L}`] = times;
    }
    return res;
  }, [vAims, mode]);
  for (const k in out) console.log(mode, k, out[k].join('  '));
  console.log('errors', errs.slice(0,3)); await b.close();
})();
