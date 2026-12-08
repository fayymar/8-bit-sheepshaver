// Регрессия: геометрия воксельной овцы со стола освобождается при окончании стрижки (раньше копилась по 1 шт. на овцу)
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--use-gl=angle'] });
  const p = await (await b.newContext({ viewport: { width: 1190, height: 760 } })).newPage();
  const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  const ok=(n,c,x='')=>console.log((c?'OK   ':'FAIL ')+n+(x?'  '+x:''));
  const url='file://' + require('path').resolve(__dirname, '..', 'index3d.html') + '?q=low';
  await p.goto(url); await p.evaluate(()=>localStorage.clear()); await p.reload(); await p.waitForTimeout(500);
  await p.keyboard.press('Enter'); await p.waitForTimeout(200); await p.keyboard.press('Enter'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(500);
  await p.evaluate(()=>{ document.getElementById('modal-ok').click(); __game.setFree(true); }); await p.waitForTimeout(400);
  for (const style of ['blocks','lowpoly']) {
    const r = await p.evaluate((style)=>{
      if (window.LPX && LPX.apply) { S.style = style; try { LPX.apply(); } catch (e) {} }
      const disposed=[]; const geos=[];
      for (let i=0;i<5;i++) {
        const v=makeVoxSheep(false); const own=[]; v.g.traverse(o=>{ if (o.geometry && o.geometry.userData && o.geometry.userData.own) { own.push(o.geometry); o.geometry.addEventListener('dispose',()=>disposed.push(1)); } });
        geos.push(own.length); scene.add(v.g);
        finishSheep({ sheep: sheep[i], vox: v, x:0, z:0 });
      }
      return { owned: geos, disposed: disposed.length, inScene: scene.children.some(c=>c.userData&&c.userData.vox) };
    }, style);
    ok(`${style}: у каждой воксельной овцы есть собственная геометрия`, r.owned.every(n=>n>=1), JSON.stringify(r.owned));
    ok(`${style}: все собственные геометрии освобождены в finishSheep`, r.disposed===r.owned.reduce((a,b)=>a+b,0), 'disposed='+r.disposed);
  }
  console.log('errors',errs); await b.close();
})();
