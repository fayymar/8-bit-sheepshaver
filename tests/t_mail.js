const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--use-gl=angle'] });
  const p = await (await b.newContext({ viewport: { width: 1190, height: 760 } })).newPage();
  const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  const ok=(n,c,x='')=>console.log((c?'OK   ':'FAIL ')+n+(x?'  '+x:''));
  const url='file://' + require('path').resolve(__dirname, '..', 'index3d.html') + '?q=low';
  await p.goto(url); await p.evaluate(()=>localStorage.clear()); await p.reload(); await p.waitForTimeout(500);
  await p.keyboard.press('Enter'); await p.waitForTimeout(200); await p.keyboard.press('Enter'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(500);
  await p.evaluate(()=>{ document.getElementById('modal-ok').click(); __game.setFree(true); }); await p.waitForTimeout(1500);
  const dots=()=>p.evaluate(()=>[...document.querySelectorAll('.mtab')].map(t=>t.dataset.tab+':'+(t.querySelector('.dot')?1:0)+(t.classList.contains('sel')?'*':'')).join(' '));
  await p.evaluate(()=>{ S.tut.start=2; });   // стартовое письмо-подсказка здесь не проверяем
  await p.evaluate(()=>__game.openMail()); await p.waitForTimeout(300);
  ok('3 вкладки', await p.evaluate(()=>document.querySelectorAll('.mtab').length===3), await dots());
  ok('красная точка только у «Задания и итоги» (пришло s1)', (await dots())==='tasks:1* letters:0 tips:0');
  await p.screenshot({path:'/tmp/claude-0/ui_mail_tabs.png'});
  // письмо деревни и письмо-подсказка
  await p.evaluate(()=>{ __game.closeMail(); S.sheared=8; }); await p.waitForTimeout(1500);
  await p.evaluate(()=>__game.openMail()); await p.waitForTimeout(300);
  ok('точки у «Письма» и «Подсказки»', /letters:1/.test(await dots()) && /tips:1/.test(await dots()), await dots());
  await p.click('.mtab[data-tab="tips"]'); await p.waitForTimeout(200);
  ok('вкладка «Подсказки» показывает письмо-подсказку', await p.evaluate(()=>/ПИСЬМО: Про серию/.test(document.getElementById('mail-body').innerText)));
  await p.evaluate(()=>document.querySelector('[data-t="rhythm"]').click()); await p.waitForTimeout(400);
  await p.evaluate(()=>document.getElementById('mail-back').click()); await p.waitForTimeout(200);
  ok('после прочтения точка у «Подсказки» погасла, вкладка осталась', /tips:0\*/.test(await dots()), await dots());
  await p.click('.mtab[data-tab="letters"]'); await p.waitForTimeout(200);
  ok('вкладка «Письма»: письма деревни, без заданий', await p.evaluate(()=>/Староста Ермолай/.test(document.getElementById('mail-body').innerText) && !document.querySelector('#mail-body [data-q]') && !document.querySelector('#mail-body [data-d]')));
  // итог задания
  await p.evaluate(()=>{ __game.closeMail(); S.q.offered.s1=true; acceptQuest('s1'); const a=S.q.active.s1; a.p=a.need[0]; tickQuests(0.01); }); await p.waitForTimeout(300);
  await p.evaluate(()=>__game.openMail()); await p.waitForTimeout(300);
  await p.click('.mtab[data-tab="tasks"]'); await p.waitForTimeout(200);
  ok('новый итог даёт точку у «Задания и итоги»', /tasks:1/.test(await dots()), await dots());
  ok('на вкладке есть раздел «ИТОГИ»', await p.evaluate(()=>/ИТОГИ/.test(document.getElementById('mail-body').innerText)));
  await p.evaluate(()=>document.querySelector('[data-d]').click()); await p.waitForTimeout(300);
  await p.evaluate(()=>document.getElementById('mail-back').click()); await p.waitForTimeout(200);
  ok('прочитанный итог гасит точку', /tasks:0/.test(await dots()), await dots());
  // продавец в найме
  await p.evaluate(()=>{ __game.closeMail(); __game.openPanel('board'); }); await p.waitForTimeout(300);
  ok('Продавец на доске найма', await p.evaluate(()=>!!document.querySelector('#shop-list [data-id="seller"]')));
  await p.evaluate(()=>{ __game.closePanel(true); __game.openPanel('market'); }); await p.waitForTimeout(300);
  ok('на рынке продавца больше нет', await p.evaluate(()=>!document.querySelector('#shop-list [data-id="seller"]')));
  await p.evaluate(()=>{ __game.closePanel(true); });
  // темп заданий
  const r=await p.evaluate(()=>{
    S.q.done={}; S.q.offered={}; S.q.active={}; S.q.cd={}; S.sheared=60; const out={};
    S.q.since=30; checkQuests(); out.tooSoon=Object.keys(S.q.offered).length;               // сразу после предложения ничего не приходит
    S.q.since=130; checkQuests(); out.afterStoryGap=Object.keys(S.q.offered);               // сюжетное через 2 минуты
    S.q.offered={}; S.q.done={s1:1,s2:1,s3:1,s4:1,s5:1,s6:1,s7:1,s8:1,s9:1,s10:1,s11:1}; S.q.since=300; checkQuests(); out.sideEarly=Object.keys(S.q.offered);
    S.q.since=1000; checkQuests(); out.sideLate=Object.keys(S.q.offered);
    S.q.offered={b1:true}; acceptQuest('b1'); out.timer=S.q.active.b1.tm[0];
    S.q.offered={b1:true,b2:true}; S.q.since=5000; delete S.q.active.b1; S.q.offered={b1:true,b2:true}; checkQuests(); out.capped=Object.keys(S.q.offered).length;
    return out; });
  ok('после предложения следующее не приходит сразу', r.tooSoon===0, JSON.stringify(r));
  ok('сюжетное приходит через ≥2 мин', r.afterStoryGap.length===1);
  ok('побочное не приходит раньше 15 минут', r.sideEarly.length===0 || !r.sideEarly.some(x=>/^b/.test(x)), JSON.stringify(r.sideEarly));
  ok('побочное приходит после паузы', r.sideLate.some(x=>/^b/.test(x)), JSON.stringify(r.sideLate));
  ok('у побочных заданий нет таймера', r.timer===0, 'tm='+r.timer);
  ok('в ожидании не больше двух побочных', r.capped<=2, 'ждут: '+r.capped);
  console.log('errors',errs); await b.close();
})();
