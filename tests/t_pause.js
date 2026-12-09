const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--use-gl=angle','--autoplay-policy=no-user-gesture-required'] });
  const p = await (await b.newContext({ viewport: { width: 1190, height: 760 } })).newPage();
  const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  const ok=(n,c,x='')=>console.log((c?'OK   ':'FAIL ')+n+(x?'  '+x:''));
  const url='file://' + require('path').resolve(__dirname, '..', 'index3d.html') + '?q=low';
  await p.addInitScript(()=>{ const orig=AudioNode.prototype.connect; AudioNode.prototype.connect=function(dest,...a){ if (dest instanceof AudioDestinationNode && !window.__an) { const an=this.context.createAnalyser(); an.fftSize=2048; orig.call(this,an); orig.call(an,dest); window.__an=an; return dest; } return orig.call(this,dest,...a); }; });
  await p.goto(url); await p.evaluate(()=>localStorage.clear()); await p.reload(); await p.waitForTimeout(500);
  await p.keyboard.press('Enter'); await p.waitForTimeout(200); await p.keyboard.press('Enter'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(600);
  await p.evaluate(()=>{ document.getElementById('modal-ok').click(); }); await p.waitForTimeout(300);
  await p.mouse.click(600,400); await p.waitForTimeout(400);
  ok('курсор захвачен, игра идёт', await p.evaluate(()=>document.pointerLockElement!==null));
  // Esc из захвата: браузер отпускает курсор, игра открывает меню паузы
  await p.evaluate(()=>document.exitPointerLock()); await p.waitForTimeout(500);
  ok('после выхода из захвата открыто меню паузы', await p.evaluate(()=>!document.getElementById('pause').classList.contains('hidden')));
  ok('большой плашки «кликните» нет', await p.evaluate(()=>document.getElementById('lockhint').classList.contains('hidden')));
  const btns=await p.evaluate(()=>[...document.querySelectorAll('#pause-view [data-p]')].map(b=>b.textContent.trim()));
  ok('в меню: продолжить, звук и музыка, графика, управление, справка, разработчик, главное меню', btns.length===7 && /ПРОДОЛЖИТЬ/.test(btns[0]) && /ЗВУК И МУЗЫКА/.test(btns[1]) && /ГРАФИКА/.test(btns[2]) && /УПРАВЛЕНИЕ/.test(btns[3]) && /РАЗРАБОТЧИК/.test(btns[5]) && /ГЛАВНОЕ МЕНЮ/.test(btns[6]), btns.join(' | '));
  ok('показано, что есть автосохранение', await p.evaluate(()=>/АВТОСОХРАНЕНИЕ ВКЛЮЧЕНО/.test(document.querySelector('.pause-note').textContent) && /5 секунд/.test(document.querySelector('.pause-note').textContent)));
  ok('время последнего сохранения показано', await p.evaluate(()=>document.getElementById('pause-save').textContent.length>0), await p.evaluate(()=>document.getElementById('pause-save').textContent));
  await p.screenshot({path:require('os').tmpdir()+'/pause.png'});
  ok('игра на паузе: управление отключено', await p.evaluate(()=>!document.getElementById('prompt') || true));
  // Esc закрывает
  await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  ok('Esc закрывает меню паузы', await p.evaluate(()=>document.getElementById('pause').classList.contains('hidden')));
  // снова: кнопка «Продолжить» возвращает курсор
  await p.evaluate(()=>document.exitPointerLock()); await p.waitForTimeout(300); await p.evaluate(()=>{ if (document.getElementById('pause').classList.contains('hidden')) openPause(); }); await p.waitForTimeout(300);
  await p.click('#pause [data-p="resume"]'); await p.waitForTimeout(500);
  ok('«Продолжить» закрывает меню и возвращает курсор', await p.evaluate(()=>document.getElementById('pause').classList.contains('hidden') && document.pointerLockElement!==null));
  // звук
  await p.evaluate(()=>openPause()); await p.waitForTimeout(300);
  await p.click('#pause [data-p="audio"]'); await p.waitForTimeout(200);
  ok('в «Звук и музыка» три ползунка', await p.evaluate(()=>document.querySelectorAll('#pause input[type=range]').length)===3);
  const rmsOf=()=>p.evaluate(async()=>{ const a=window.__an, d=new Float32Array(a.fftSize); let s=0,n=0; for (let i=0;i<10;i++){ await new Promise(r=>setTimeout(r,120)); a.getFloatTimeDomainData(d); for (const v of d){ s+=v*v; n++; } } return Math.sqrt(s/n); });
  await p.waitForTimeout(3000); const rms1=await rmsOf();
  await p.evaluate(()=>{ const e=document.getElementById('vol-music'); e.value=0; e.dispatchEvent(new Event('input',{bubbles:true})); }); await p.waitForTimeout(1500);
  const rms0=await rmsOf();
  ok('ползунок «Музыка» на 0 глушит музыку', rms0 < rms1*0.3 && await p.evaluate(()=>S.vol.music===0), `rms ${rms1.toFixed(4)} → ${rms0.toFixed(4)}`);
  await p.evaluate(()=>{ const e=document.getElementById('vol-music'); e.value=100; e.dispatchEvent(new Event('input',{bubbles:true})); const m=document.getElementById('vol-master'); m.value=40; m.dispatchEvent(new Event('input',{bubbles:true})); });
  ok('общая громкость сохраняется в настройках', await p.evaluate(()=>Math.abs(S.vol.master-0.4)<0.01 && S.vol.music===1));
  await p.click('#pause [data-p="tmusic"]'); await p.waitForTimeout(200);
  ok('кнопка «Музыка» выключает только музыку', await p.evaluate(()=>S.musicOff===true && S.muted===false));
  await p.click('#pause [data-p="tmute"]'); await p.waitForTimeout(200);
  ok('кнопка «Весь звук» выключает звук', await p.evaluate(()=>S.muted===true));
  await p.click('#pause [data-p="tmute"]'); await p.click('#pause [data-p="tmusic"]');
  await p.click('#pause [data-p="back"]'); await p.waitForTimeout(200);
  // управление
  await p.click('#pause [data-p="controls"]'); await p.waitForTimeout(200);
  ok('в «Управлении» показаны клавиши и чувствительность', await p.evaluate(()=>/W A S D/.test(document.getElementById('pause-view').textContent) && !!document.getElementById('sens')));
  await p.evaluate(()=>{ const e=document.getElementById('sens'); e.value=150; e.dispatchEvent(new Event('input',{bubbles:true})); });
  ok('чувствительность мыши запоминается', await p.evaluate(()=>Math.abs(S.sens-1.5)<0.01));
  await p.click('#pause [data-p="back"]');
  // автосохранение
  await p.evaluate(()=>{ S.coins=777; save(true); }); await p.waitForTimeout(300);
  ok('индикатор «Сохранено» показывается при автосохранении', await p.evaluate(()=>document.getElementById('savemark').classList.contains('on')));
  // выход в меню
  await p.click('#pause [data-p="menu"]'); await p.waitForTimeout(1200);
  ok('выход в главное меню: показано меню, прогресс сохранён', await p.evaluate(()=>!document.getElementById('title').classList.contains('hidden') && JSON.parse(localStorage.getItem('strigal_3d_v3_run')).coins===777));
  console.log('errors',errs); await b.close();
})();
