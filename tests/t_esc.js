const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--use-gl=angle','--autoplay-policy=no-user-gesture-required'] });
  const p = await (await b.newContext({ viewport: { width: 1190, height: 760 } })).newPage();
  const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  const ok=(n,c,x='')=>console.log((c?'OK   ':'FAIL ')+n+(x?'  '+x:''));
  const url='file://' + require('path').resolve(__dirname, '..', 'index3d.html') + '?q=low';
  await p.goto(url); await p.evaluate(()=>localStorage.clear()); await p.reload(); await p.waitForTimeout(500);
  await p.keyboard.press('Enter'); await p.waitForTimeout(200); await p.keyboard.press('Enter'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(600);
  await p.evaluate(()=>{ document.getElementById('modal-ok').click(); }); await p.waitForTimeout(300);
  await p.evaluate(()=>{ S.tut.start=2; });
  await p.mouse.click(600,400); await p.waitForTimeout(400);
  // открываем панель, закрываем Esc
  await p.evaluate(()=>{ window.__lockReq=0; const o=HTMLCanvasElement.prototype.requestPointerLock; HTMLCanvasElement.prototype.requestPointerLock=function(){ window.__lockReq++; return o.apply(this,arguments); }; });
  await p.evaluate(()=>{ document.exitPointerLock(); }); await p.waitForTimeout(300);
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);   // закрыть паузу (Esc)
  await p.evaluate(()=>openPanel('shears')); await p.waitForTimeout(300);
  ok('панель открыта', await p.evaluate(()=>shopOpen));
  await p.keyboard.press('Escape'); await p.waitForTimeout(900);
  ok('Esc закрывает панель', await p.evaluate(()=>!shopOpen));
  ok('Esc в панели НЕ открывает паузу', await p.evaluate(()=>!pauseOpen && document.getElementById('pause').classList.contains('hidden')));
  ok('active() сразу true (можно ходить без клика)', await p.evaluate(()=>active()));
  const z0=await p.evaluate(()=>player.z), x0=await p.evaluate(()=>player.x);
  await p.keyboard.down('KeyW'); await p.waitForTimeout(700); await p.keyboard.up('KeyW');
  const moved=await p.evaluate(([x,z])=>Math.hypot(player.x-x,player.z-z),[x0,z0]);
  ok('WASD двигает персонажа сразу после Esc', moved>0.3, moved.toFixed(2));
  // почта
  await p.keyboard.press('KeyL'); await p.waitForTimeout(300);
  ok('почта открыта', await p.evaluate(()=>mailOpen));
  await p.keyboard.press('Escape'); await p.waitForTimeout(900);
  ok('Esc закрывает почту, пауза не открыта', await p.evaluate(()=>!mailOpen && !pauseOpen));
  // клик возвращает мышь
  await p.mouse.click(600,400); await p.waitForTimeout(400);
  ok('клик возвращает захват курсора', await p.evaluate(()=>document.pointerLockElement!==null));
  // Esc из игры → пауза
  await p.evaluate(()=>document.exitPointerLock()); await p.waitForTimeout(500);
  ok('выход из захвата в игре открывает паузу', await p.evaluate(()=>pauseOpen));
  // дёрганье: огромный скачок movementX игнорируется / ограничивается
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  await p.mouse.click(600,400); await p.waitForTimeout(500);
  const yaw0=await p.evaluate(()=>player.yaw);
  await p.evaluate(()=>{ window.dispatchEvent(new MouseEvent('mousemove',{movementX:5000,movementY:0})); });
  const dy=await p.evaluate((y)=>Math.abs(player.yaw-y),yaw0);
  ok('скачок мыши ограничен', dy < 140*0.01+0.001 || dy < 1.5, dy.toFixed(3));
  ok('нет ошибок JS', errs.length===0, errs.join('|'));
  await b.close();
})();
