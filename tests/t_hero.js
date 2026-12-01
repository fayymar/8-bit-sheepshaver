const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--use-gl=angle'] });
  const p = await (await b.newContext({ viewport: { width: 1190, height: 760 } })).newPage();
  const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  const ok=(n,c,x='')=>console.log((c?'OK   ':'FAIL ')+n+(x?'  '+x:''));
  const url='file://' + require('path').resolve(__dirname, '..', 'index3d.html') + '?q=low';
  await p.goto(url); await p.evaluate(()=>localStorage.clear()); await p.reload(); await p.waitForTimeout(500);
  // новая игра -> экран персонажа
  await p.keyboard.press('Enter'); await p.waitForTimeout(400);
  ok('«Новая игра» открывает экран персонажа', await p.evaluate(()=>!document.getElementById('hero').classList.contains('hidden')));
  ok('игра ещё не началась', await p.evaluate(()=>document.getElementById('title').classList.contains('hidden')===false));
  // ввод имени: буквы W, S и пробел не должны перехватываться меню
  await p.keyboard.type('Ася Ветрова'); await p.waitForTimeout(100);
  ok('имя вводится целиком (в т.ч. пробел)', await p.evaluate(()=>document.getElementById('hero-name').value)==='Ася Ветрова');
  await p.keyboard.type(' ws'); await p.waitForTimeout(100);
  ok('буквы W и S попадают в поле', / ws$/.test(await p.evaluate(()=>document.getElementById('hero-name').value)));
  await p.fill('#hero-name','Ася'); await p.click('#hero-gender [data-g="f"]'); await p.waitForTimeout(100);
  ok('кнопки пола называются «Мужской» и «Женский»', await p.evaluate(()=>[...document.querySelectorAll('#hero-gender .mbtn')].map(b=>b.textContent).join('/'))==='МУЖСКОЙ/ЖЕНСКИЙ');
  ok('на выбор пять моделей', await p.evaluate(()=>document.querySelectorAll('#hero-models .hm').length)===5);
  await p.click('#hero-models .hm[data-m="3"]'); await p.waitForTimeout(100);
  ok('выбрана 4-я модель женского пола («Студентка»)', await p.evaluate(()=>/СТУДЕНТКА/.test(document.getElementById('hero-mname').textContent) && document.querySelector('#hero-models .hm[data-m="3"]').classList.contains('sel')));
  await p.click('#hero-gender [data-g="m"]'); await p.waitForTimeout(100);
  ok('у мужского пола тоже пять моделей, выбор сохраняется по индексу', await p.evaluate(()=>document.querySelectorAll('#hero-models .hm').length===5 && /ЮНОША/.test(document.getElementById('hero-mname').textContent)));
  await p.click('#hero-gender [data-g="f"]'); await p.waitForTimeout(100);
  ok('выбран пол «Она»', await p.evaluate(()=>document.querySelector('#hero-gender [data-g="f"]').classList.contains('sel')));
  await p.screenshot({path:require('os').tmpdir()+'/hero.png'});
  await p.click('#hero-ok'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(700);
  ok('игра началась с героем и моделью', await p.evaluate(()=>S.hero && S.hero.name==='Ася' && S.hero.gender==='f' && S.hero.model===3), await p.evaluate(()=>JSON.stringify(S.hero)));
  await p.evaluate(()=>{ document.getElementById('modal-ok').click(); __game.setFree(true); });
  // подстановка в письма
  const t = await p.evaluate(()=>[tx('{Дорогой|Дорогая} {имя}!'), tx('{Внучек|Внучка}, привет'), tx('без подстановок {n}')]);
  ok('подстановка {имя} и формы по полу', t[0]==='Дорогая Ася!' && t[1]==='Внучка, привет' && t[2]==='без подстановок {n}', JSON.stringify(t));
  await p.evaluate(()=>{ S.sheared=3; }); await p.waitForTimeout(1500);
  await p.evaluate(()=>__game.openMail()); await p.waitForTimeout(200);
  await p.click('.mtab[data-tab="letters"]'); await p.waitForTimeout(200);
  await p.evaluate(()=>document.querySelector('[data-l]').click()); await p.waitForTimeout(1800);
  ok('в первом письме деревни имя героя и женская форма', await p.evaluate(()=>/Дорогая Ася!/.test(document.getElementById('paper-txt').textContent)), await p.evaluate(()=>document.getElementById('paper-txt').textContent.slice(0,40)));
  await p.evaluate(()=>__game.closeMail());
  // пол «Он»: другая форма
  await p.evaluate(()=>{ S.hero={name:'Фёдор',gender:'m'}; });
  ok('мужской вариант', await p.evaluate(()=>tx('{Дорогой|Дорогая} {имя}!'))==='Дорогой Фёдор!');
  // собака: после покупки запрос имени
  await p.evaluate(()=>{ S.coins=1e6; S.q.done.s3=1; S.tut.dog=2; __game.openPanel('kennel'); }); await p.waitForTimeout(300);
  await p.evaluate(()=>document.querySelector('#shop-list [data-id="dog"]').click()); await p.waitForTimeout(500);
  ok('после покупки щенка открыт ввод имени', await p.evaluate(()=>!document.getElementById('namebox').classList.contains('hidden')));
  await p.keyboard.type('Шарик'); await p.keyboard.press('Enter'); await p.waitForTimeout(400);
  ok('имя собаки сохранено', await p.evaluate(()=>S.dogName)==='Шарик');
  ok('имя в панели вместо «ПЁС»', await p.evaluate(()=>{ updateHUD(1); return document.getElementById('h-dogname').textContent==='ШАРИК'; }));
  ok('игра снова активна после ввода', await p.evaluate(()=>!document.getElementById('namebox').classList.contains('hidden')===false));
  // переименование
  await p.evaluate(()=>{ __game.openPanel('kennel'); }); await p.waitForTimeout(300);
  ok('в будке есть карточка «Переименовать»', await p.evaluate(()=>!!document.querySelector('[data-rename]')));
  await p.evaluate(()=>document.querySelector('[data-rename]').click()); await p.waitForTimeout(300);
  await p.keyboard.press('Control+A'); await p.keyboard.type('Дружок'); await p.click('#namebox-ok'); await p.waitForTimeout(300);
  ok('переименовано', await p.evaluate(()=>S.dogName)==='Дружок');
  await p.evaluate(()=>{ __game.openPanel('kennel'); }); await p.waitForTimeout(200);
  await p.evaluate(()=>document.querySelector('[data-rename]').click()); await p.waitForTimeout(300);
  await p.keyboard.type('XXX'); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  ok('Esc отменяет переименование', await p.evaluate(()=>S.dogName)==='Дружок');
  // сохранение и загрузка
  await p.evaluate(()=>{ save(); });
  console.log('errors',errs); await b.close();
})();
