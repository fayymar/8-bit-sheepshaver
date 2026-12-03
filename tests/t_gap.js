const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--use-gl=angle'] });
  const p = await (await b.newContext({ viewport: { width: 1190, height: 760 } })).newPage();
  const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  const ok=(n,c,x='')=>console.log((c?'OK   ':'FAIL ')+n+(x?'  '+x:''));
  await p.goto('file://' + require('path').resolve(__dirname, '..', 'index3d.html') + '?q=low'); await p.evaluate(()=>localStorage.clear()); await p.reload(); await p.waitForTimeout(500);
  await p.keyboard.press('Enter'); await p.waitForTimeout(200); await p.keyboard.press('Enter'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(600);
  await p.evaluate(()=>{ document.getElementById('modal-ok').click(); }); await p.waitForTimeout(300);
  const r = await p.evaluate(()=>{
    S.tut.start=2; S.q.offered={}; S.q.active={}; S.q.done={s1:1,s2:1}; S.sheared=20; S.q.since=40; S.q.free=0;
    for (let i=0;i<10;i++) tickQuests(1); const early=Object.keys(S.q.offered);
    for (let i=0;i<15;i++) tickQuests(1); const late=Object.keys(S.q.offered);
    // пока есть активное сюжетное, ждём полные две минуты
    S.q.offered={}; S.q.done={s1:1,s2:1,s3:1}; S.q.active={s4:{stage:0,p:0,t:0,need:8,tm:0}}; S.q.since=0; S.q.free=0;
    for (let i=0;i<60;i++) tickQuests(1); const busy=Object.keys(S.q.offered);
    return {early,late,busy};
  });
  ok('через 10 с после выполнения следующее сюжетное ещё не пришло', r.early.length===0, JSON.stringify(r.early));
  ok('через ~25 с без цели приходит следующее сюжетное', r.late.length===1 && r.late[0]==='s3', JSON.stringify(r.late));
  ok('при активном сюжетном задании пауза прежняя (2 мин)', r.busy.length===0, JSON.stringify(r.busy));
  ok('нет ошибок JS', errs.length===0, errs.join('|'));
  await b.close();
})();
