const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--use-gl=angle'] });
  const p = await (await b.newContext({ viewport: { width: 1190, height: 760 } })).newPage();
  const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  const ok=(n,c,x='')=>console.log((c?'OK   ':'FAIL ')+n+(x?'  '+x:''));
  const url='file://' + require('path').resolve(__dirname, '..', 'index3d.html') + '?q=low';
  await p.goto(url); await p.evaluate(()=>localStorage.clear()); await p.reload(); await p.waitForTimeout(500);
  await p.keyboard.press('Enter'); await p.waitForTimeout(200); await p.keyboard.press('Enter'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(500);
  await p.evaluate(()=>{ document.getElementById('modal-ok').click(); __game.setFree(true); }); await p.waitForTimeout(300);
  // 027 золото
  ok('027 новая игра: шанс золота 0', await p.evaluate(()=>{ calcStats(); return __game.ST.golden===0; }));
  ok('027 нюх на золото уже куплен, но золота нет (пока нет бритвы)', await p.evaluate(()=>{ S.levels.sniff=2; S.levels.dog=1; calcStats(); const r=__game.ST.golden; S.levels.sniff=0; S.levels.dog=0; calcStats(); return r===0; }));
  ok('027 с бритвой (инструмент 2) и письмом «Золотая овца» шанс золота 2%', await p.evaluate(()=>{ S.levels.tool=2; checkLetters(); calcStats(); const r=__game.ST.golden===0.02; S.levels.tool=0; S.letters=S.letters.filter(x=>x!=='gold'); S.flags.goldFirst=true; sheep.forEach(s=>{ s.golden=false; applyLook(s); }); calcStats(); return r; }));
  // 028 сложность
  const r28 = await p.evaluate(()=>{
    const out=[]; S.q.offered.b1=true; acceptQuest('b1'); let a=S.q.active.b1; const n1=a.need[0], t1=a.tm[0];
    a.p=n1; tickQuests(0.01); out.push(n1,t1,!!S.q.done.b1);
    delete S.q.cd.b1; S.q.offered.b1=true; acceptQuest('b1'); a=S.q.active.b1; out.push(a.need[0],a.tm[0]);
    // провал: сложность не падает и не растёт
    failQuest('b1'); delete S.q.cd.b1; S.q.offered.b1=true; acceptQuest('b1'); out.push(S.q.active.b1.need[0]); return out; });
  ok('028 второй повтор тяжелее по числу овец', r28[3]>r28[0], `n: ${r28[0]} → ${r28[3]}`);
  ok('028 у побочных заданий нет таймера', r28[1]===0 && r28[4]===0, `t: ${r28[1]} → ${r28[4]}`);
  ok('028 после провала цель не падает', r28[5]>=r28[3], `n: ${r28[5]}`);
  ok('031 «погладь пёсика» не повторяется', await p.evaluate(()=>{ S.levels.dog=1; S.q.offered.b3=true; acceptQuest('b3'); const a=S.q.active.b3; a.p=a.need[0]; tickQuests(0.01); delete S.q.cd.b3; return !!S.q.done.b3 && !qAvailable(QMAP.b3); }));
  // 032 пёс
  await p.evaluate(()=>{ S.coins=1e4; S.levels.dog=1; calcStats(); __game.player.x=5; __game.player.z=-3; });
  await p.evaluate(()=>{ window.__frames=0; }); await p.waitForTimeout(300);
  const dd=()=>p.evaluate(()=>{ const g=__game; return Math.hypot(g.player.x-dog.x,g.player.z-dog.z); }).catch(()=>-1);
  console.log('dist after start', await p.evaluate(()=>Math.hypot(__game.player.x-(window.dog?dog.x:0),__game.player.z-(window.dog?dog.z:0))).catch(()=>'n/a'));
  await p.evaluate(()=>{ const g=__game; g.player.x=15; g.player.z=-3; }); for (let i=0;i<40;i++) { await p.waitForTimeout(400); if (await p.evaluate(()=>Math.hypot(__game.player.x-dog.x,__game.player.z-dog.z))<3.3) break; } await p.waitForTimeout(600);
  const d1=await p.evaluate(()=>Math.hypot(__game.player.x-dog.x,__game.player.z-dog.z)); ok('032 пёс догнал после рывка игрока, держится в 1,2–3,3 м', d1>1.0&&d1<3.4, 'd='+d1.toFixed(2));
  for (let i=0;i<30 && await p.evaluate(()=>dog.chase); i++) await p.waitForTimeout(300);
  const pos0=await p.evaluate(()=>[dog.x,dog.z]); await p.evaluate(()=>{ __game.player.yaw+=Math.PI; }); await p.waitForTimeout(800);
  const pos1=await p.evaluate(()=>[dog.x,dog.z]); ok('032 поворот на 180° не заставляет пса перебегать за спину', Math.hypot(pos1[0]-pos0[0],pos1[1]-pos0[1])<0.6, 'сдвиг '+Math.hypot(pos1[0]-pos0[0],pos1[1]-pos0[1]).toFixed(2));
  await p.evaluate(()=>{ dog.x=__game.player.x+0.3; dog.z=__game.player.z; });
  // игровое время под swiftshader идёт медленнее настенного: ждём отхода пса опросом (до 6 с), а не фиксированной паузой
  await p.waitForFunction(()=>Math.hypot(__game.player.x-dog.x,__game.player.z-dog.z)>=0.95, null, { timeout: 6000 }).catch(()=>{});
  ok('032 пёс не лезет под ноги (≥1 м)', (await p.evaluate(()=>Math.hypot(__game.player.x-dog.x,__game.player.z-dog.z)))>=0.95);
  await p.evaluate(()=>{ dog.x=__game.player.x+2.8; dog.z=__game.player.z; }); await p.waitForTimeout(2500);
  const d2=await p.evaluate(()=>Math.hypot(__game.player.x-dog.x,__game.player.z-dog.z)); ok('032 игрок стоит: пёс подходит ближе для поглаживания (≤1,7 м)', d2<=1.75, 'd='+d2.toFixed(2));
  // 033 Esc
  await p.evaluate(()=>{ HTMLCanvasElement.prototype.requestPointerLock=function(){ window.__rl=(window.__rl||0)+1; }; __game.setFree(false); __game.openPanel('bench'); });
  await p.waitForTimeout(200); await p.keyboard.press('Escape'); await p.waitForTimeout(500);
  const hs=await p.evaluate(()=>({soft:!document.getElementById('softhint').classList.contains('hidden'), big:!document.getElementById('lockhint').classList.contains('hidden')}));
  ok('033 после Esc большая плашка не показана, есть маленькая подсказка', hs.soft && !hs.big, JSON.stringify(hs));
  await p.screenshot({path:'ui_esc.png'});
  await p.mouse.click(600,400); await p.waitForTimeout(200);
  ok('033 клик по сцене запрашивает захват и не стрижёт', await p.evaluate(()=>window.__rl>=1 && !__game.mouse.down));
  console.log('errors',errs); await b.close();
})();
