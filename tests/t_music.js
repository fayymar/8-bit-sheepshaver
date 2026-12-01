const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--use-gl=angle','--autoplay-policy=no-user-gesture-required'] });
  const p = await (await b.newContext({ viewport: { width: 1190, height: 760 } })).newPage();
  const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  const ok=(n,c,x='')=>console.log((c?'OK   ':'FAIL ')+n+(x?'  '+x:''));
  const url='file://' + require('path').resolve(__dirname, '..', 'index3d.html') + '?q=low';
  await p.addInitScript(()=>{                      // подслушиваем выход: анализатор перед destination
    const orig=AudioNode.prototype.connect;
    AudioNode.prototype.connect=function(dest,...a){ if (dest instanceof AudioDestinationNode && !window.__an) { const an=this.context.createAnalyser(); an.fftSize=2048; orig.call(this,an); orig.call(an,dest); window.__an=an; window.__ctx=this.context; return dest; } return orig.call(this,dest,...a); };
  });
  await p.goto(url); await p.evaluate(()=>localStorage.clear()); await p.reload(); await p.waitForTimeout(500);
  await p.keyboard.press('Enter'); await p.waitForTimeout(200); await p.keyboard.press('Enter'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(600);
  await p.evaluate(()=>{ document.getElementById('modal-ok').click(); __game.setFree(true); });
  ok('звук запущен', await p.evaluate(()=>!!window.__an && window.__ctx.state==='running'), await p.evaluate(()=>window.__ctx&&window.__ctx.state));
  const stats=[]; for (let i=0;i<50;i++) { await p.waitForTimeout(500); stats.push(await p.evaluate(()=>{ const a=window.__an, d=new Float32Array(a.fftSize); a.getFloatTimeDomainData(d); let pk=0,sum=0; for (const v of d){ pk=Math.max(pk,Math.abs(v)); sum+=v*v; } return {pk, rms:Math.sqrt(sum/d.length), t:window.__ctx.currentTime}; })); }
  const pk=Math.max(...stats.map(s=>s.pk)), rms=stats.map(s=>s.rms), avg=rms.reduce((a,b)=>a+b,0)/rms.length;
  console.log('ctx time', stats[stats.length-1].t.toFixed(1),'s | пик',pk.toFixed(3),'| средний RMS',avg.toFixed(4),'| тихих замеров',rms.filter(r=>r<0.002).length+'/'+rms.length);
  ok('музыка слышна (RMS заметно выше тишины)', avg>0.004);
  ok('нет перегруза (пик < 0,8)', pk<0.8, pk.toFixed(3));
  ok('музыка не слишком громкая (средний RMS < 0,12)', avg<0.12);
  // N: музыка вкл/выкл
  await p.keyboard.press('KeyN'); await p.waitForTimeout(2500);
  const off=await p.evaluate(()=>{ const a=window.__an, d=new Float32Array(a.fftSize); a.getFloatTimeDomainData(d); let s=0; for (const v of d) s+=v*v; return {rms:Math.sqrt(s/d.length), musicOff:S.musicOff, on:Sound.musicOn}; });
  ok('N выключает музыку', off.musicOff===true && off.on===false && off.rms<0.003, JSON.stringify(off));
  await p.keyboard.press('KeyN'); await p.waitForTimeout(2500);
  ok('N включает музыку обратно', await p.evaluate(()=>Sound.musicOn===true && S.musicOff===false));
  ok('ошибок нет', errs.length===0, errs.length+' шт: '+(errs[0]||''));
  await b.close();
})();
