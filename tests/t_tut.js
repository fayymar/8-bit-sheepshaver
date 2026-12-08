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
  const tut=()=>p.evaluate(()=>({vis:!document.getElementById('tut').classList.contains('hidden'), step:S.tutorial&&S.tutorial.step, done:S.tutorial&&S.tutorial.done, txt:document.getElementById('tut').innerText}));
  let t=await tut(); ok('обучение показано на первом шаге', t.vis && t.step===0, t.txt.replace(/\n/g,' | ').slice(0,80));
  await p.screenshot({path:require('os').tmpdir()+'/tut.png'});
  // стартовое письмо
  ok('стартовое письмо про продажу пришло сразу', await p.evaluate(()=>S.tut.start===1));
  await p.evaluate(()=>__game.openMail()); await p.waitForTimeout(200);
  await p.click('.mtab[data-tab="tips"]'); await p.waitForTimeout(200);
  await p.evaluate(()=>document.querySelector('[data-t="start"]').click()); await p.waitForTimeout(100);
  await p.evaluate(()=>document.getElementById('paper-txt').click()); await p.waitForTimeout(100);
  const letter=await p.evaluate(()=>document.getElementById('paper-txt').textContent);
  ok('в письме объяснены стрижка, мешок, АК45, магазин, почта и справка', /СТРИЖКА/.test(letter) && /АК45/.test(letter) && /МАГАЗИН/.test(letter) && /МЕШОК/.test(letter) && /Почта/.test(letter) && /H/.test(letter));
  ok('письмо обращается по имени', /Здравствуйте, Фёдор!/.test(letter), letter.slice(0,30));
  await p.evaluate(()=>__game.closeMail());
  // шаги
  await p.evaluate(()=>{ tutLook=2; }); await p.waitForTimeout(400); t=await tut(); ok('осмотр засчитан', t.step===1, ''+t.step);
  await p.evaluate(()=>{ tutWalk=10; }); await p.waitForTimeout(400); t=await tut(); ok('ходьба засчитана', t.step===2, ''+t.step);
  await p.evaluate(()=>{ S.sheared=1; S.wool=5; }); await p.waitForTimeout(400); t=await tut(); ok('овца: взять, поставить, стричь и закончить засчитаны вместе', t.step===6, ''+t.step);
  await p.evaluate(()=>{ S.coins=10; S.tutorial.sold=true; S.tutorial.shop=true; }); await p.waitForTimeout(400); t=await tut(); ok('приёмка на АК45 и магазин засчитаны (почта уже открывалась при чтении письма)', t.step>=7, ''+t.step);
  await p.evaluate(()=>__game.openMail()); await p.waitForTimeout(300); await p.evaluate(()=>__game.closeMail()); await p.waitForTimeout(400);
  t=await tut(); ok('почта засчитана, обучение пройдено и скрыто', t.done===true && !t.vis);
  // справка H
  await p.keyboard.press('KeyH'); await p.waitForTimeout(300);
  ok('H открывает справку', await p.evaluate(()=>!document.getElementById('modal').classList.contains('hidden') && /СПРАВКА/.test(document.getElementById('modal-title').textContent) && /УПРАВЛЕНИЕ/.test(document.getElementById('modal-body').innerText)));
  await p.screenshot({path:require('os').tmpdir()+'/help.png'});
  await p.evaluate(()=>document.getElementById('help-tut').click()); await p.waitForTimeout(400);
  t=await tut(); ok('«Повторить обучение» запускает его заново', t.vis && t.step===0 && t.done===false);
  ok('справка закрылась', await p.evaluate(()=>document.getElementById('modal').classList.contains('hidden')));
  await p.keyboard.press('KeyT'); await p.waitForTimeout(300);
  t=await tut(); ok('T пропускает обучение', t.done===true && !t.vis);
  // старое сохранение: обучения нет
  await p.evaluate(()=>{ localStorage.setItem('strigal_3d_v3_run', JSON.stringify({schemaVersion:3,coins:500,sheared:30,levels:{tool:1}})); });
  await p.evaluate(()=>{ window.removeEventListener('beforeunload', save); });
  await p.goto(url); await p.waitForTimeout(500); await p.keyboard.press('Enter'); await p.waitForTimeout(700);
  ok('в старом сохранении обучения нет', await p.evaluate(()=>S.tutorial===null && document.getElementById('tut').classList.contains('hidden')));
  console.log('errors',errs); await b.close();
})();
