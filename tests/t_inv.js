const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--use-gl=angle'] });
  const p = await (await b.newContext({ viewport: { width: 1190, height: 760 } })).newPage();
  const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  const ok=(n,c,x='')=>console.log((c?'OK   ':'FAIL ')+n+(x?'  '+x:''));
  const url='file://' + require('path').resolve(__dirname, '..', 'index3d.html') + '?q=low';
  await p.goto(url); await p.evaluate(()=>localStorage.clear()); await p.reload(); await p.waitForTimeout(500);
  await p.keyboard.press('Enter'); await p.waitForTimeout(200); await p.fill('#hero-name','Тест'); await p.click('#hero-models .hm[data-m="2"]'); await p.click('#hero-ok'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(600);
  await p.evaluate(()=>{ document.getElementById('modal-ok').click(); __game.setFree(true); S.coins=1e7; }); await p.waitForTimeout(400);
  // --- инвентарь
  await p.keyboard.press('KeyI'); await p.waitForTimeout(400);
  ok('клавиша I открывает инвентарь', await p.evaluate(()=>__game.shopOpen && /ИНВЕНТАРЬ/.test(document.getElementById('shop-title').textContent)));
  ok('показан внешний вид выбранной модели и имя', await p.evaluate(()=>!!document.querySelector('.inv-pic') && /Тест/.test(document.querySelector('.inv-name').textContent) && /Старожил|Бородач|Фермер|Юноша|Пастух/.test(document.querySelector('.inv-model').textContent)), await p.evaluate(()=>document.querySelector('.inv-model').textContent));
  ok('показаны все 6 инструментов', await p.evaluate(()=>document.querySelectorAll('.inv-tools .icard').length)===6);
  ok('сейчас в руках первый (ножницы), остальные закрыты', await p.evaluate(()=>document.querySelector('.icard.eq b').textContent==='Ножницы' && document.querySelectorAll('.icard.lock').length===5));
  await p.screenshot({path:require('os').tmpdir()+'/inv.png'});
  await p.keyboard.press('KeyI'); await p.waitForTimeout(200);
  ok('I закрывает инвентарь', await p.evaluate(()=>!__game.shopOpen));
  // смена инструмента
  await p.evaluate(()=>{ S.q.done.s3=1; S.levels.tool=0; __game.buy('tool'); __game.buy('tool'); __game.buy('tool'); }); await p.waitForTimeout(200);
  const zone=()=>p.evaluate(()=>({w:__game.ST.w, tool:document.getElementById('h-tool').textContent, eq:S.equip}));
  let z=await zone(); ok('купленный инструмент сразу в руках (бритва, ур. 3)', z.eq===null && /ЭЛЕКТРОМАШИНКА/.test(z.tool), JSON.stringify(z));
  await p.evaluate(()=>__game.openPanel('inv')); await p.waitForTimeout(300);
  ok('четыре инструмента доступны', await p.evaluate(()=>document.querySelectorAll('.icard:not(.lock)').length)===4);
  await p.evaluate(()=>document.querySelector('.icard[data-eq="1"]').click()); await p.waitForTimeout(200);
  let z1=await zone(); ok('можно взять другой инструмент (нож): зона меньше, HUD обновился', z1.w < z.w && /НОЖ/.test(z1.tool), JSON.stringify(z1));
  await p.evaluate(()=>document.querySelector('.icard[data-eq="3"]').click()); await p.waitForTimeout(200);
  let z3=await zone(); ok('и обратно на лучший', Math.abs(z3.w-z.w)<1e-9 && z3.eq===null, JSON.stringify(z3));
  await p.evaluate(()=>__game.closePanel(true));
  // --- гардероб
  ok('гардероб и стенд достижений стоят в сарае', await p.evaluate(()=>['wear','ach'].every(k=>{ const r=__game.OBJ[k].root; const v=new (r.position.constructor)(); r.getWorldPosition(v); return v.x>13&&v.x<25&&v.z>-18&&v.z<-6; })));
  await p.evaluate(()=>__game.openPanel('wear')); await p.waitForTimeout(300);
  ok('гардероб заперт до письма Матрёны', await p.evaluate(()=>/ГАРДЕРОБ ЗАПЕРТ/.test(document.getElementById('shop-list').textContent)));
  await p.evaluate(()=>{ __game.closePanel(true); S.tut.wear=2; __game.openPanel('wear'); }); await p.waitForTimeout(300);
  ok('после письма видны 15 вещей в 5 ячейках', await p.evaluate(()=>document.querySelectorAll('.wcard').length===15 && document.querySelectorAll('.wslot').length===5));
  const base = await p.evaluate(()=>({price:__game.ST.price, cap:__game.ST.cap, move:__game.ST.move, speed:__game.ST.speed, cw:__game.ST.comboWin, coins:S.coins}));
  await p.evaluate(()=>document.querySelector('[data-wb="hat1"]').click()); await p.waitForTimeout(200);
  let a = await p.evaluate(()=>({price:__game.ST.price, coins:S.coins, worn:S.wear.hat, own:!!S.wearOwned.hat1}));
  ok('шляпа куплена, надета и поднимает цену шерсти на 3%', a.own && a.worn==='hat1' && Math.abs(a.price/base.price-1.03)<1e-6 && a.coins===base.coins-600, JSON.stringify(a));
  for (const id of ['coat2','boots2','gloves2','charm2']) await p.evaluate(id=>document.querySelector(`[data-wb="${id}"]`).click(), id);
  await p.waitForTimeout(200);
  const all = await p.evaluate(()=>({price:__game.ST.price, cap:__game.ST.cap, move:__game.ST.move, speed:__game.ST.speed, cw:__game.ST.comboWin}));
  ok('баффы складываются: мешок +10%, ходьба +8%, стрижка +6%, серия +12%', Math.abs(all.cap/base.cap-1.10)<0.005 && Math.abs(all.move/base.move-1.08)<1e-6 && Math.abs(all.speed/base.speed-1.06)<1e-6 && Math.abs(all.cw/base.cw-1.12)<1e-6, JSON.stringify([all.cap/base.cap, all.move/base.move, all.speed/base.speed, all.cw/base.cw]));
  await p.evaluate(()=>document.querySelector('[data-wt="hat1"]').click()); await p.waitForTimeout(200);
  ok('«Снять» убирает баф', await p.evaluate((pr)=>Math.abs(__game.ST.price-pr)<1e-9 && S.wear.hat===null, base.price));
  ok('не хватает монет: покупка не проходит', await p.evaluate(()=>{ S.coins=100; const c=S.coins; buyWear('hat3'); return S.coins===c && !S.wearOwned.hat3; }));
  await p.evaluate(()=>{ S.coins=1e7; S.flags.gold=true; document.querySelector('[data-wb="charm3"]') ; buyWear('charm3'); }); await p.waitForTimeout(100);
  ok('«Золотое руно»: шанс золотой овцы +0,3%', await p.evaluate(()=>{ const base=0.02+0.015*lvl('nose'); return Math.abs(__game.ST.golden-(base+0.003))<1e-9; }));
  await p.evaluate(()=>__game.closePanel(true));
  // инвентарь показывает носимое
  await p.evaluate(()=>__game.openPanel('inv')); await p.waitForTimeout(300);
  ok('в инвентаре видны вещи по ячейкам и бафы', await p.evaluate(()=>document.querySelectorAll('.islot').length===5 && /БАФЫ ОТ ВЕЩЕЙ/.test(document.querySelector('.inv-buffs').textContent)));
  await p.evaluate(()=>document.querySelector('.wbtn[data-wt="coat2"]').click()); await p.waitForTimeout(200);
  ok('вещь можно снять прямо в инвентаре', await p.evaluate(()=>S.wear.coat===null));
  await p.evaluate(()=>__game.closePanel(true));
  // --- достижения
  await p.evaluate(()=>__game.openPanel('ach')); await p.waitForTimeout(300);
  ok('стенд достижений: 12 пустых ячеек «Скоро»', await p.evaluate(()=>document.querySelectorAll('.ach').length===12 && /СКОРО/.test(document.getElementById('shop-list').textContent)));
  await p.screenshot({path:require('os').tmpdir()+'/ach.png'});
  await p.evaluate(()=>__game.closePanel(true));
  // сохранение вещей
  await p.evaluate(()=>{ save(); }); await p.reload(); await p.waitForTimeout(400);
  ok('вещи и выбор инструмента сохраняются', await p.evaluate(()=>{ const j=JSON.parse(localStorage.getItem('strigal8bit.v1')); return j.wearOwned.hat1===true && j.wear.boots==='boots2' && 'equip' in j; }));
  console.log('errors',errs); await b.close();
})();
