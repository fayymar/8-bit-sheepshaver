const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--use-gl=angle'] });
  const p = await (await b.newContext({ viewport: { width: 1190, height: 760 } })).newPage();
  const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  const ok=(n,c,x='')=>console.log((c?'OK   ':'FAIL ')+n+(x?'  '+x:''));
  const url='file://' + require('path').resolve(__dirname, '..', 'index3d.html') + '?q=low';
  await p.goto(url); await p.evaluate(()=>localStorage.clear()); await p.reload(); await p.waitForTimeout(500);
  await p.keyboard.press('Enter'); await p.waitForTimeout(200); await p.fill('#hero-name','Ася'); await p.click('#hero-gender [data-g="f"]'); await p.click('#hero-ok'); await p.waitForTimeout(500);
  ok('после экрана персонажа показан комикс', await p.evaluate(()=>Comic.open && !document.getElementById('comic').classList.contains('hidden')));
  ok('игра ещё не началась', await p.evaluate(()=>document.body.classList.contains('playing')===false));
  ok('в комиксе 6 кадров', await p.evaluate(()=>Comic.scenes)===6);
  await p.waitForTimeout(2500);
  const cap=await p.evaluate(()=>document.getElementById('comic-cap').textContent);
  ok('подпись обращается по имени и в женской форме', /Дорогая Ася!/.test(cap), cap.slice(0,40));
  // первый Пробел дописывает текст, не листая
  await p.evaluate(()=>{ Comic.next(); });
  // листаем пробелом до конца: 5 переходов
  let dots='';
  for (let i=0;i<5;i++) { await p.waitForTimeout(150); await p.keyboard.press('Space'); await p.waitForTimeout(60); await p.keyboard.press('Space'); await p.waitForTimeout(60); }
  dots=await p.evaluate(()=>document.getElementById('comic-dots').textContent);
  console.log('dots', dots);
  ok('рисуется canvas без ошибок', errs.length===0);
  // пройти до конца
  for (let i=0;i<20 && await p.evaluate(()=>Comic.open); i++) { await p.keyboard.press('Space'); await p.waitForTimeout(150); }
  await p.waitForTimeout(700);
  ok('после последнего кадра игра началась', await p.evaluate(()=>document.body.classList.contains('playing') && S.hero && S.hero.name==='Ася' && S.hero.gender==='f'));
  // пропуск кнопкой и Esc
  await p.reload(); await p.waitForTimeout(500); await p.evaluate(()=>{ localStorage.clear(); }); await p.reload(); await p.waitForTimeout(500);
  await p.keyboard.press('Enter'); await p.waitForTimeout(200); await p.click('#hero-ok'); await p.waitForTimeout(400);
  await p.click('#comic-skip'); await p.waitForTimeout(700);
  ok('кнопка «Пропустить» запускает игру', await p.evaluate(()=>document.body.classList.contains('playing') && !Comic.open));
  console.log('errors',errs); await b.close();
})();
