const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--use-gl=angle','--autoplay-policy=no-user-gesture-required'] });
  const tmp=require('os').tmpdir();
  const ok=(n,c,x='')=>console.log((c?'OK   ':'FAIL ')+n+(x?'  '+x:''));
  const url='file://' + require('path').resolve(__dirname, '..', 'index3d.html') + '?q=low';
  for (const [w,h] of [[1190,760],[2560,1300]]) {
    const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage();
    const errs=[]; p.on('pageerror',e=>errs.push(e.message));
    await p.goto(url); await p.evaluate(()=>localStorage.clear()); await p.reload(); await p.waitForTimeout(500);
    await p.screenshot({path:`${tmp}/ui_${w}_title.png`});
    await p.keyboard.press('Enter'); await p.waitForTimeout(200); await p.screenshot({path:`${tmp}/ui_${w}_comic.png`}); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
    await p.waitForTimeout(900); await p.screenshot({path:`${tmp}/ui_${w}_hero.png`});
    await p.keyboard.press('Escape'); await p.waitForTimeout(600);
    await p.screenshot({path:`${tmp}/ui_${w}_modal.png`});
    await p.evaluate(()=>{ document.getElementById('modal-ok').click(); }); await p.waitForTimeout(300);
    await p.evaluate(()=>{ S.tut.start=2; S.coins=5000; });
    await p.screenshot({path:`${tmp}/ui_${w}_game.png`});
    await p.evaluate(()=>openMail()); await p.waitForTimeout(500); await p.screenshot({path:`${tmp}/ui_${w}_mail.png`});
    await p.evaluate(()=>closeMail()); await p.evaluate(()=>openPanel('bench')); await p.waitForTimeout(300); await p.screenshot({path:`${tmp}/ui_${w}_shop.png`});
    await p.evaluate(()=>closePanel()); await p.evaluate(()=>openPanel('inv')); await p.waitForTimeout(300); await p.screenshot({path:`${tmp}/ui_${w}_inv.png`});
    await p.evaluate(()=>closePanel()); await p.evaluate(()=>openPause()); await p.waitForTimeout(300); await p.screenshot({path:`${tmp}/ui_${w}_pause.png`});
    const m=await p.evaluate(()=>{ const r=document.getElementById('stage').getBoundingClientRect(), h=document.getElementById('hud').getBoundingClientRect(); const bx=document.getElementById('pause-box').getBoundingClientRect(); return {sw:r.width,sh:r.height,hudw:h.width,hh:h.height,bx:bx.width, fs:getComputedStyle(document.querySelector('.pause-note')).fontSize, scroll:[document.documentElement.scrollWidth,document.documentElement.scrollHeight]}; });
    console.log(w,h,JSON.stringify(m));
    ok('нет ошибок JS '+w, errs.length===0, errs.join('|'));
    await p.close();
  }
  await b.close();
})();
