// Сохранения: резервная копия при порче основного, отказ записи не роняет игру, сброс стирает и резерв
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--use-gl=angle'] });
  const p = await (await b.newContext({ viewport: { width: 1190, height: 760 } })).newPage();
  const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  const ok=(n,c,x='')=>console.log((c?'OK   ':'FAIL ')+n+(x?'  '+x:''));
  const url='file://' + require('path').resolve(__dirname, '..', 'index3d.html') + '?q=low';
  const K='strigal_3d_v3_run';
  await p.goto(url); await p.evaluate(()=>localStorage.clear()); await p.reload(); await p.waitForTimeout(500);
  await p.keyboard.press('Enter'); await p.waitForTimeout(200); await p.keyboard.press('Enter'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(500);
  await p.evaluate(()=>{ document.getElementById('modal-ok').click(); __game.setFree(true); S.coins=777; S.sheared=5; save(); }); await p.waitForTimeout(300);
  // 1. резерв создаётся при следующей записи
  await p.evaluate(()=>{ S.coins=900; save(); });
  ok('резервная копия записана (не чаще раза в минуту: хранит более раннее состояние)', await p.evaluate(k=>{ const j=JSON.parse(localStorage.getItem(k+'.bak')||'null'); return !!j && j.schemaVersion===3; }, K));
  await p.evaluate(k=>localStorage.setItem(k+'.bak', JSON.stringify(Object.assign(JSON.parse(localStorage.getItem(k)),{coins:777}))), K);
  // 2. основное повреждено → читается резерв
  await p.evaluate(k=>{ window.removeEventListener('beforeunload', save); localStorage.setItem(k,'{"schemaVersion":3,"coi'); }, K);
  ok('при порче основного сохранения «Загрузить» берёт резерв', await p.evaluate(()=>{ const j=__game.peekSave(); return !!j && j.coins===777; }));
  // 3. отказ записи (квота): без исключений, с сообщением
  const r = await p.evaluate(()=>{ const o=Storage.prototype.setItem; Storage.prototype.setItem=function(){ throw new DOMException('quota','QuotaExceededError'); }; let thrown=false; try { save(); } catch(e){ thrown=true; } Storage.prototype.setItem=o; return { thrown, toast: (document.getElementById('toast')||{}).textContent||'' }; });
  ok('ошибка записи не бросает исключение', !r.thrown);
  ok('игрок видит сообщение о неудачном сохранении', /НЕ УДАЛОСЬ СОХРАНИТЬ/.test(r.toast), r.toast);
  // 4. сброс стирает и резерв
  await p.evaluate(k=>{ localStorage.setItem(k,'{"schemaVersion":3,"coins":5,"sheared":1,"levels":{}}'); localStorage.setItem(k+'.bak','{"schemaVersion":3,"coins":9,"sheared":1,"levels":{}}'); }, K);
  p.once('dialog',d=>d.accept()); await p.evaluate(()=>document.getElementById('reset').click()); await p.waitForTimeout(1200);
  ok('сброс прогресса стирает и основное, и резервное', await p.evaluate(k=>localStorage.getItem(k)===null && localStorage.getItem(k+'.bak')===null, K));
  // 5. сохранение более новой схемы не загружается
  await p.evaluate(k=>localStorage.setItem(k,JSON.stringify({schemaVersion:4,coins:5,sheared:1,levels:{}})), K); await p.reload(); await p.waitForTimeout(500);
  ok('сохранение новой схемы (v4) отклоняется', await p.evaluate(()=>__game.peekSave()===null));
  console.log('errors',errs); await b.close();
})();
