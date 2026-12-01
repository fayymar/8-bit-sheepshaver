const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--use-gl=angle','--autoplay-policy=no-user-gesture-required'] });
  const p = await (await b.newContext({ viewport: { width: 1190, height: 760 } })).newPage();
  const ok=(n,c,x='')=>console.log((c?'OK   ':'FAIL ')+n+(x?'  '+x:''));
  const url='file://' + require('path').resolve(__dirname, '..', 'index3d.html') + '?q=low';
  await p.addInitScript(()=>{ const orig=AudioNode.prototype.connect; AudioNode.prototype.connect=function(dest,...a){ if (dest instanceof AudioDestinationNode && !window.__an) { const an=this.context.createAnalyser(); an.fftSize=4096; orig.call(this,an); orig.call(an,dest); window.__an=an; return dest; } return orig.call(this,dest,...a); }; });
  await p.goto(url); await p.evaluate(()=>localStorage.clear()); await p.reload(); await p.waitForTimeout(500);
  await p.keyboard.press('Enter'); await p.waitForTimeout(200); await p.keyboard.press('Enter'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(800);
  await p.evaluate(()=>{ document.getElementById('modal-ok').click(); Sound.setMusic(false); }); await p.waitForTimeout(2500);
  const peak=(name)=>p.evaluate(async (name)=>{ let pk=0; const a=window.__an, d=new Float32Array(a.fftSize); Sound[name](); for (let i=0;i<14;i++){ await new Promise(r=>setTimeout(r,50)); a.getFloatTimeDomainData(d); for (const v of d) pk=Math.max(pk,Math.abs(v)); } return pk; }, name);
  const coin=await peak('coin'); await p.waitForTimeout(600); const bleat=await peak('bleat'); await p.waitForTimeout(800); const done=await peak('done');
  console.log('пики: монета',coin.toFixed(3),'| блеяние',bleat.toFixed(3),'| «готово»',done.toFixed(3));
  ok('блеяние слышно (пик > 0,1)', bleat>0.1);
  ok('блеяние не тише обычных эффектов', bleat>=coin*0.9, `${bleat.toFixed(3)} vs ${coin.toFixed(3)}`);
  ok('блеяние не оглушает (пик < 0,5)', bleat<0.5);
  await b.close();
})();
