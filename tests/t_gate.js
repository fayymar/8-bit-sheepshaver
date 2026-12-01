const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--use-gl=angle'] });
  const p = await (await b.newContext({ viewport: { width: 1190, height: 760 } })).newPage();
  const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  const ok=(n,c,x='')=>console.log((c?'OK   ':'FAIL ')+n+(x?'  '+x:''));
  const url='file://' + require('path').resolve(__dirname, '..', 'index3d.html') + '?q=low';
  const card=(id)=>p.evaluate(id=>{ const el=document.querySelector(`#shop-list [data-id="${id}"]`); return el?{t:el.textContent.trim(), dis:el.disabled}:null; },id);
  await p.goto(url); await p.evaluate(()=>localStorage.clear()); await p.reload(); await p.waitForTimeout(500);
  await p.keyboard.press('Enter'); await p.waitForTimeout(200); await p.keyboard.press('Enter'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(500);
  await p.evaluate(()=>{ document.getElementById('modal-ok').click(); __game.setFree(true); S.coins=1e7; __game.openPanel('bench'); }); await p.waitForTimeout(400);
  let c=await card('rhythm'); ok('030 Ритм закрыт до письма', c&&c.dis&&/ЖДИТЕ/.test(c.t), JSON.stringify(c));
  await p.screenshot({path:'ui_gate_locked.png'});
  await p.evaluate(()=>{ __game.closePanel(true); S.sheared=8; }); await p.waitForTimeout(1600);
  ok('030 письмо про серию пришло', await p.evaluate(()=>S.tut.rhythm===1));
  await p.evaluate(()=>{ __game.openPanel('bench'); }); await p.waitForTimeout(300);
  ok('030 доставленное, но непрочитанное письмо ещё не открывает механику', (await card('rhythm')).dis===true);
  await p.evaluate(()=>{ __game.closePanel(true); __game.openMail(); }); await p.waitForTimeout(300);
  await p.evaluate(()=>document.querySelector('.mtab[data-tab="tips"]').click()); await p.waitForTimeout(200);
  const mailTxt=await p.evaluate(()=>document.getElementById('mail-body').innerText);
  ok('030 письмо видно в ящике', /ПИСЬМО: Про серию/.test(mailTxt));
  await p.evaluate(()=>document.querySelector('.mtab[data-tab="tips"]').click()); await p.waitForTimeout(200); await p.evaluate(()=>document.querySelector('[data-t="rhythm"]').click()); await p.waitForTimeout(1500);
  await p.screenshot({path:'ui_gate_letter.png'});
  ok('030 после прочтения Ритм открыт', await p.evaluate(()=>{ __game.closeMail(); __game.openPanel('bench'); return true; }) && (await (async()=>{ await p.waitForTimeout(300); const c=await card('rhythm'); return c&&!c.dis; })()));
  await p.evaluate(()=>{ __game.closePanel(true); const b=lvl('rhythm'); __game.buy('rhythm'); window.__r=lvl('rhythm')-b; });
  ok('030 купить можно', await p.evaluate(()=>window.__r===1));
  // закрыто: покупка через код не проходит
  ok('030 buy() по закрытому улучшению не срабатывает', await p.evaluate(()=>{ const b=lvl('jump'); __game.buy('jump'); return lvl('jump')===b; }));
  // золото, помощник
  await p.evaluate(()=>{ S.levels.tool=2; __game.openPanel('kennel'); S.levels.dog=1; }); await p.waitForTimeout(300);
  await p.evaluate(()=>{ __game.closePanel(true); __game.openPanel('kennel'); }); await p.waitForTimeout(300);
  c=await card('nose'); ok('030 Нюх на золото закрыт до задания о золоте', c&&/ЖДИТЕ/.test(c.t));
  await p.evaluate(()=>{ S.flags.gold=true; __game.closePanel(true); __game.openPanel('kennel'); }); await p.waitForTimeout(300);
  c=await card('nose'); ok('030 …и открыт после', c&&!/ЖДИТЕ/.test(c.t));
  await p.evaluate(()=>{ __game.closePanel(true); __game.openPanel('board'); }); await p.waitForTimeout(300);
  c=await card('helper'); ok('030 Подмастерье закрыт до письма Матрёны (задание s7)', c&&/ЖДИТЕ/.test(c.t));
  await p.evaluate(()=>{ S.q.active.s7={stage:0,p:0,t:0,need:[1],tm:[0]}; __game.closePanel(true); __game.openPanel('board'); }); await p.waitForTimeout(300);
  c=await card('helper'); ok('030 …и открыт после принятия s7', c&&!/ЖДИТЕ/.test(c.t));
  // письмо про пса условно
  await p.evaluate(()=>{ __game.closePanel(true); S.levels.dog=0; S.sheared=100; }); await p.waitForTimeout(1500);
  ok('030 «Учим пса» не приходит без собаки', await p.evaluate(()=>!S.tut.dog2));
  await p.evaluate(()=>{ S.levels.dog=1; }); await p.waitForTimeout(1500);
  ok('030 …и приходит, когда пёс есть', await p.evaluate(()=>S.tut.dog2===1));
  // купленное раньше остаётся открытым
  await p.evaluate(()=>{ S.levels.jump=1; __game.openPanel('bag'); }); await p.waitForTimeout(300);
  c=await card('jump'); ok('030 уже купленное улучшение не блокируется', c&&!/ЖДИТЕ/.test(c.t));
  // легаси
  await p.evaluate(()=>{ localStorage.setItem('strigal8bit.v1', JSON.stringify({coins:5000,sheared:300,levels:{tool:1}})); });
  await p.evaluate(()=>{ window.removeEventListener('beforeunload', save); }); 
  await p.goto(url); await p.waitForTimeout(500);
  await p.keyboard.press('Enter'); await p.waitForTimeout(500);
  await p.evaluate(()=>{ try{document.getElementById('modal-ok').click();}catch(e){} __game.setFree(true); __game.openPanel('bag'); }); await p.waitForTimeout(400);
  ok('030 старое сохранение без заданий: все письма прочитаны, всё открыто', await p.evaluate(()=>TUTORS.every(t=>S.tut[t.id]===2)));
  console.log('errors',errs); await b.close();
})();
