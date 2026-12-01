const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--use-gl=angle'] });
  const p = await (await b.newContext({ viewport: { width: 1190, height: 760 } })).newPage();
  const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  const ok=(n,c,x='')=>console.log((c?'OK   ':'FAIL ')+n+(x?'  '+x:''));
  const url='file://' + require('path').resolve(__dirname, '..', 'index3d.html') + '?q=low';
  await p.goto(url); await p.evaluate(()=>localStorage.clear()); await p.reload(); await p.waitForTimeout(500);
  await p.keyboard.press('Enter'); await p.waitForTimeout(200); await p.keyboard.press('Enter'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(500);
  await p.evaluate(()=>{ document.getElementById('modal-ok').click(); __game.setFree(true); S.coins=0; }); await p.waitForTimeout(600);
  ok('счётчик выкупа в углу', await p.evaluate(()=>/0 \/ 25/.test(document.getElementById('debt-t').textContent)), await p.evaluate(()=>document.getElementById('debt-t').textContent));
  ok('банкомат есть в сарае', await p.evaluate(()=>{ const r=__game.OBJ.atm.root; const v=new (r.position.constructor)(); r.getWorldPosition(v); return v.x>13&&v.x<25&&v.z>-18&&v.z<-6; }));
  // шаги суммы
  const steps = await p.evaluate(()=>{ const f=[atmStepOf(50),atmStepOf(950),atmStepOf(1000),atmStepOf(9900),atmStepOf(10000),atmStepOf(99000),atmStepOf(100000),atmStepOf(999000),atmStepOf(1000000),atmStepOf(10000000)]; return f; });
  ok('шаги 50 / 100 / 1000 / 10 000 / 100 000 / 1 млн', JSON.stringify(steps)==='[50,50,100,100,1000,1000,10000,10000,100000,1000000]', JSON.stringify(steps));
  await p.evaluate(()=>{ S.coins=123456; __game.openPanel('atm'); }); await p.waitForTimeout(400);
  const amt=()=>p.evaluate(()=>atmAmt);
  ok('сумма по умолчанию 50', (await amt())===50);
  // подъём до 1000 шагом 50, дальше 100
  await p.evaluate(()=>{ for(let i=0;i<19;i++) atmAct('up'); }); ok('50 → 1000 за 19 нажатий', (await amt())===1000, ''+await amt());
  await p.evaluate(()=>atmAct('up')); ok('1000 → 1100 (шаг 100)', (await amt())===1100);
  await p.evaluate(()=>{ atmAmt=1000; atmAct('dn'); }); ok('1000 вниз → 950 (шаг 50)', (await amt())===950);
  await p.evaluate(()=>{ atmAmt=10000; atmAct('up'); }); ok('10 000 → 11 000 (шаг 1000)', (await amt())===11000);
  await p.evaluate(()=>{ atmAmt=10000; atmAct('dn'); }); ok('10 000 вниз → 9 900', (await amt())===9900);
  await p.evaluate(()=>atmAct('max')); ok('МАКС при 123 456 монет = 120 000 (шаг 10 000 выше 100 000)', (await amt())===120000, ''+await amt());
  await p.evaluate(()=>{ atmAmt=100; atmAct('x10'); }); ok('×10', (await amt())===1000, ''+await amt());
  await p.evaluate(()=>atmAct('d10')); ok('÷10', (await amt())===100, ''+await amt());
  await p.evaluate(()=>atmAct('min')); ok('МИН', (await amt())===50);
  // внесение
  const c0=123456;
  await p.evaluate(()=>{ atmAmt=1000; atmAct('pay'); });
  ok('внесение списывает монеты и растёт счётчик', await p.evaluate(()=>S.coins===122456 && S.paid===1000));
  ok('нельзя внести больше, чем есть', await p.evaluate(()=>{ const c=S.coins, pd=S.paid; atmPay(S.coins+50); return S.coins===c && S.paid===pd; }));
  ok('«Погасить полностью» недоступно без денег', await p.evaluate(()=>{ renderPanel(); const b=document.querySelector('[data-atm="full"]'); return b.disabled; }));
  // макс не превышает остаток
  await p.evaluate(()=>{ S.paid=24999900; S.coins=1e9; atmAct('max'); });
  ok('МАКС не больше остатка долга (100)', (await amt())===100, ''+await amt());
  // полное погашение
  await p.evaluate(()=>{ S.paid=10000000; S.coins=16e6; renderPanel(); });
  ok('полное погашение доступно при достаточных деньгах', await p.evaluate(()=>!document.querySelector('[data-atm="full"]').disabled));
  await p.evaluate(()=>document.querySelector('[data-atm="full"]').click()); await p.waitForTimeout(500);
  ok('после полного погашения долг 0, финал показан', await p.evaluate(()=>S.paid===25000000 && S.flags.bought===true && !document.getElementById('modal').classList.contains('hidden') && /ФЕРМА ВАША/.test(document.getElementById('modal-title').textContent)), await p.evaluate(()=>S.paid+' '+S.coins));
  ok('монеты списаны ровно на остаток', await p.evaluate(()=>Math.round(S.coins)===1000000));
  ok('счётчик показывает «ФЕРМА ВАША!»', await p.evaluate(()=>{ updateHUD(1); return /ФЕРМА ВАША/.test(document.getElementById('debt-t').textContent); }));
  console.log('errors',errs); await b.close();
})();
