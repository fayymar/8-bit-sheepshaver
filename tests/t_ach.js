const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--use-gl=angle'] });
  const p = await (await b.newContext({ viewport: { width: 1190, height: 760 } })).newPage();
  const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  const ok=(n,c,x='')=>console.log((c?'OK   ':'FAIL ')+n+(x?'  '+x:''));
  const url='file://' + require('path').resolve(__dirname, '..', 'index3d.html') + '?q=low';
  await p.goto(url); await p.evaluate(()=>localStorage.clear()); await p.reload(); await p.waitForTimeout(500);
  await p.keyboard.press('Enter'); await p.waitForTimeout(200); await p.keyboard.press('Enter'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(600);
  await p.evaluate(()=>{ document.getElementById('modal-ok').click(); __game.setFree(true); }); await p.waitForTimeout(400);
  const got=()=>p.evaluate(()=>Object.keys(S.ach).sort().join(','));
  ok('в списке 18 достижений (13 + 5 концовок)', await p.evaluate(()=>ACHIEVEMENTS.length)===18);
  ok('в начале игры ничего не получено', (await got())==='');
  await p.evaluate(()=>__game.openPanel('ach')); await p.waitForTimeout(300);
  ok('на стенде 18 карточек с названиями и условиями', await p.evaluate(()=>document.querySelectorAll(".ach").length===18 && /Первая стрижка/.test(document.getElementById('shop-list').textContent) && /не получено/.test(document.querySelector('.ach i').textContent)));
  ok('достижения за концовки скрыты: 5 карточек «???», названий и условий концовок не видно', await p.evaluate(()=>{ const t=document.getElementById('shop-list').textContent; return document.querySelectorAll('.ach.secret').length===5 && !/Достаточно|Рабочий день окончен|последний|Я дома|Оно того стоило|носки|ошибочный|цикл|участок/i.test(t) && /Скрытое достижение/.test(t); }));
  await p.evaluate(()=>{ __game.META.endings.secret = true; __game.closePanel(); __game.openPanel('ach'); }); await p.waitForTimeout(200);
  ok('после концовки её достижение открывается, остальные скрыты', await p.evaluate(()=>/Оно того стоило/.test(document.getElementById('shop-list').textContent) && document.querySelectorAll('.ach.secret').length===4));
  await p.evaluate(()=>{ delete __game.META.endings.secret; });
  await p.screenshot({path:require('os').tmpdir()+'/ach2.png'});
  await p.evaluate(()=>__game.closePanel(true));
  // события
  await p.evaluate(()=>{ S.sheared=1; }); await p.waitForTimeout(400);
  ok('«Первая стрижка» по первой овце + всплывающая карточка', (await got())==='first' && await p.evaluate(()=>!!document.querySelector('#reward .ach-pop')));
  // настоящие стрижки через finishSheep: 5 чистых подряд, золотая
  const r = await p.evaluate(()=>{
    const fake=(i,gold,clean)=>({ sheep: Object.assign(sheep[i], { golden: gold }), vox:{ g:new THREE.Group(), inst:{dispose(){}}, manual: clean?999:60, alive:0, N:100, kindMult:1 }, x:0, z:0 });
    for (let i=0;i<4;i++) finishSheep(fake(i,false,true)); const afterFour = !!S.ach.clean;
    finishSheep(fake(4,false,false)); const broken = S.stat.cleanRun===0;                   // нечистая стрижка обрывает серию
    for (let i=0;i<5;i++) finishSheep(fake(i%5,false,true));
    const cleanOk = !!S.ach.clean;
    finishSheep(fake(0,true,false)); checkAch();
    return { afterFour, broken, cleanOk, golden: !!S.ach.golden, best: S.stat.cleanBest };
  });
  ok('четыре чистых подряд ещё не «Чистюля»', r.afterFour===false);
  ok('нечистая стрижка обрывает серию', r.broken);
  ok('пять чистых подряд дают «Чистюлю»', r.cleanOk, 'лучшая серия '+r.best);
  ok('золотая овца даёт «Золотое руно»', r.golden);
  await p.evaluate(()=>{ statMax('comboMax', 1.5); checkAch(); }); ok('серия ×1,5 ещё не «В ритме»', !(await p.evaluate(()=>!!S.ach.rhythm)));
  await p.evaluate(()=>{ statMax('comboMax', 2.0); checkAch(); }); ok('серия ×2 даёт «В ритме»', await p.evaluate(()=>!!S.ach.rhythm));
  // пёс
  await p.evaluate(()=>{ S.levels.dog=1; calcStats(); for (let i=0;i<24;i++) { dog.x=__game.player.x+1; dog.z=__game.player.z; petDog(); } checkAch(); });
  ok('24 поглаживания: ещё нет', !(await p.evaluate(()=>!!S.ach.friend)));
  await p.evaluate(()=>{ dog.x=__game.player.x+1; dog.z=__game.player.z; petDog(); checkAch(); }); ok('25-е поглаживание даёт «Лучшего друга»', await p.evaluate(()=>!!S.ach.friend));
  // поставка, одежда, овцы, деньги, автоферма, план
  await p.evaluate(()=>{ S.stat.deliveries=1; checkAch(); }); ok('первая сдача на АК45 даёт «Первую поставку»', await p.evaluate(()=>!!S.ach.delivery));
  await p.evaluate(()=>{ S.sheared=99; checkAch(); }); ok('99 овец — ещё не «Сотня»', !(await p.evaluate(()=>!!S.ach.hundred)));
  await p.evaluate(()=>{ S.sheared=100; checkAch(); }); ok('100 овец — «Сотня»', await p.evaluate(()=>!!S.ach.hundred));
  await p.evaluate(()=>{ S.coins=999999; checkAch(); }); ok('999 999 монет — ещё не «Миллионер»', !(await p.evaluate(()=>!!S.ach.million)));
  await p.evaluate(()=>{ S.coins=1000000; checkAch(); }); ok('1 000 000 монет — «Миллионер»', await p.evaluate(()=>!!S.ach.million));
  await p.evaluate(()=>{ S.levels.auto=1; checkAch(); }); ok('АВТОФЕРМА — «Автоферма»', await p.evaluate(()=>!!S.ach.autofarm));
  await p.evaluate(()=>{ S.delivered=99999e6; checkAch(); }); ok('99 999 т — ещё не «План выполнен»', !(await p.evaluate(()=>!!S.ach.plan)));
  await p.evaluate(()=>{ S.delivered=1e11; checkAch(); }); ok('100 000 т — «План выполнен»', await p.evaluate(()=>!!S.ach.plan));
  await p.evaluate(()=>{ S.stat.gold=9; checkAch(); }); ok('9 золотых — ещё не «Золотоискатель»', !(await p.evaluate(()=>!!S.ach.gold10)));
  await p.evaluate(()=>{ S.stat.gold=10; checkAch(); }); ok('10 золотых — «Золотоискатель»', await p.evaluate(()=>!!S.ach.gold10 && !S.ach.gold50));
  await p.evaluate(()=>{ S.stat.gold=50; checkAch(); }); ok('50 золотых — «Золотая лихорадка»', await p.evaluate(()=>!!S.ach.gold50 && !S.ach.gold100));
  await p.evaluate(()=>{ S.stat.gold=100; checkAch(); }); ok('100 золотых — «Золотые руки»', await p.evaluate(()=>!!S.ach.gold100));
  ok('получены все 13 обычных (концовки отдельно)', (await p.evaluate(()=>Object.keys(S.ach).length))===13);
  await p.evaluate(()=>__game.openPanel('ach')); await p.waitForTimeout(300);
  ok('на стенде 13 отмеченных «ПОЛУЧЕНО»', await p.evaluate(()=>document.querySelectorAll('.ach.got').length===13 && document.querySelectorAll('.ach.got i')[0].textContent==='ПОЛУЧЕНО'));
  await p.screenshot({path:require('os').tmpdir()+'/ach3.png'});
  await p.evaluate(()=>{ save(); });
  ok('достижения сохраняются', await p.evaluate(()=>Object.keys(JSON.parse(localStorage.getItem('strigal_3d_v3_run')).ach).length)===13);
  console.log('errors',errs); await b.close();
})();
