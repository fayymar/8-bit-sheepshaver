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
  // 6. новее ревизии (rev > SAVE_REV): меню объясняет, загрузка недоступна, резерв старой ревизии не подставляется
  await p.evaluate(k=>{ localStorage.setItem(k,JSON.stringify({schemaVersion:3,rev:99,coins:5,sheared:1,levels:{}})); localStorage.setItem(k+'.bak',JSON.stringify({schemaVersion:3,coins:9,sheared:1,levels:{}})); }, K);
  await p.reload(); await p.waitForTimeout(500); await p.evaluate(()=>menuRender());
  const nv = await p.evaluate(()=>({ peek: __game.peekSave(), dis: document.getElementById('m-load').disabled, txt: document.getElementById('m-save').textContent }));
  ok('сохранение более новой ревизии не загружается и не подменяется резервом', nv.peek===null && nv.dis);
  ok('меню объясняет, что сохранение из новой версии', /НОВОЙ ВЕРСИИ/.test(nv.txt), nv.txt);
  // «Новая игра» спрашивает подтверждение и откладывает сохранение, а не стирает
  await p.evaluate(()=>menuNew());
  ok('«Новая игра» при сохранении новой версии просит подтверждения', await p.evaluate(()=>!document.getElementById('m-confirm').classList.contains('hidden') && /НЕ СОТРЁТСЯ/.test(document.getElementById('m-confirm-note').textContent)));
  await p.evaluate(()=>begin('new')); await p.waitForTimeout(300);
  ok('сохранение новой версии отложено в .newer', await p.evaluate(k=>{ const j=JSON.parse(localStorage.getItem(k+'.newer')||'null'); return !!j && j.rev===99 && j.coins===5; }, K));
  // 7. корпус старых сохранений: ревизия 1 проходит цепочку миграций
  const fx = require('fs').readFileSync(require('path').join(__dirname,'fixtures','save-v3-rev1.json'),'utf8');
  await p.evaluate(()=>window.removeEventListener('beforeunload', save));
  await p.evaluate(([k,f])=>{ localStorage.clear(); localStorage.setItem(k,f); }, [K,fx]);
  await p.reload(); await p.waitForTimeout(500); await p.evaluate(()=>menuRender());
  await p.evaluate(()=>document.getElementById('m-load').click()); await p.waitForTimeout(800);
  const m = await p.evaluate(()=>({ rev:S.rev, coins:S.coins, lv:S.levels, wear:'wearOwned' in S, fashion:!!(S.ach&&S.ach.fashion), started:document.body.classList.contains('playing') }));
  ok('фикстура rev 1 загружается в игру', m.started, JSON.stringify(m));
  ok('после миграции ревизия = 2', m.rev===2);
  ok('возврат монет: одежда 8400 + прыжок 3180 + нюх 28624', m.coins===1000+8400+3180+28624, String(m.coins));
  ok('нюх ограничен 3 уровнями, прыжок и одежда удалены', m.lv.sniff===3 && !('jump' in m.lv) && !m.wear && !m.fashion);
  await p.evaluate(()=>save());
  ok('записанное сохранение помечено rev 2 и повторно не мигрирует', await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).rev===2, K));
  console.log('errors',errs); await b.close();
})();
