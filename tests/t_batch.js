const { chromium } = require('playwright');
const fs=require('fs');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--use-gl=angle'] });
  const p = await (await b.newContext({ viewport: { width: 1190, height: 760 } })).newPage();
  const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  const ok=(n,c,x='')=>console.log((c?'OK   ':'FAIL ')+n+(x?'  '+x:''));
  const url='file://' + require('path').resolve(__dirname, '..', 'index3d.html') + '?q=low';
  await p.goto(url); await p.evaluate(()=>localStorage.clear()); await p.reload(); await p.waitForTimeout(500);
  await p.keyboard.press('Enter'); await p.waitForTimeout(200); await p.keyboard.press('Enter'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(500);
  await p.evaluate(()=>{ document.getElementById('modal-ok').click(); __game.setFree(true); S.coins=1e6; }); await p.waitForTimeout(500);
  const card=id=>p.evaluate(id=>{ const el=document.querySelector(`#shop-list [data-id="${id}"]`); return el?{t:el.textContent.trim(),dis:el.disabled}:null; },id);
  // 10. нож цирюльника закрыт до письма
  await p.evaluate(()=>__game.openPanel('bench')); await p.waitForTimeout(300);
  let c=await card('tool'); ok('10 «Инструмент» закрыт до письма Прохора', c&&c.dis&&/ЖДИТЕ/.test(c.t), JSON.stringify(c));
  await p.evaluate(()=>{ __game.closePanel(true); S.q.offered.s3=true; acceptQuest('s3'); __game.openPanel('bench'); }); await p.waitForTimeout(300);
  c=await card('tool'); ok('10 …и открыт после принятия задания «Инструмент получше»', c&&!/ЖДИТЕ/.test(c.t), JSON.stringify(c));
  // 8. закрытие
  ok('8 внизу окна большая кнопка «Закрыть»', await p.evaluate(()=>!!document.getElementById('shop-close2')&&/ЗАКРЫТЬ/.test(document.getElementById('shop-close2').textContent)));
  await p.evaluate(()=>document.getElementById('shop-close2').click()); await p.waitForTimeout(200);
  ok('8 кнопка закрывает окно', await p.evaluate(()=>!__game.shopOpen));
  await p.evaluate(()=>__game.openPanel('bench')); await p.waitForTimeout(200); await p.keyboard.press('Space'); await p.waitForTimeout(200);
  ok('8 пробел закрывает магазин', await p.evaluate(()=>!__game.shopOpen));
  await p.evaluate(()=>__game.openMail()); await p.waitForTimeout(200); await p.keyboard.press('Space'); await p.waitForTimeout(200);
  ok('8 пробел закрывает почту', await p.evaluate(()=>!__game.mailOpen));
  await p.evaluate(()=>{ __game.openMail(); }); await p.waitForTimeout(200); await p.evaluate(()=>document.getElementById('mail-close2').click()); await p.waitForTimeout(200);
  ok('8 большая кнопка закрывает почту', await p.evaluate(()=>!__game.mailOpen));
  // 9. попап почты
  await p.evaluate(()=>{ S.sheared=3; }); await p.waitForTimeout(1500);
  ok('9 при новом письме показан попап «Проверьте почту»', await p.evaluate(()=>!document.getElementById('mailpop').classList.contains('hidden') && /Новое письмо/.test(document.getElementById('mailpop-t').textContent)), await p.evaluate(()=>document.getElementById('mailpop-t').textContent));
  await p.evaluate(()=>__game.openMail()); await p.waitForTimeout(200);
  ok('9 попап исчезает, когда открыли почту', await p.evaluate(()=>document.getElementById('mailpop').classList.contains('hidden')));
  await p.evaluate(()=>__game.closeMail());
  // 7. фиксированная награда
  const rw=await p.evaluate(()=>{ const out=[]; for (const inc of [0,50]) { salesLog.length=0; if (inc) { salesLog.push({t:gclock-100,c:inc*100},{t:gclock-10,c:inc*100}); } const c0=S.coins; delete S.q.cd.b1; S.q.offered={b1:true}; acceptQuest('b1'); const a=S.q.active.b1; a.p=a.need[0]; tickQuests(0.01); out.push(Math.round(S.coins-c0)); } return out; });
  ok('7 награда не зависит от дохода', rw[0]===160 && rw[1]===160, JSON.stringify(rw));
  // 5. прицел
  ok('5 прицел только точка (кольца нет)', await p.evaluate(()=>{ const r=document.getElementById('ring'); const cs=getComputedStyle(r), af=getComputedStyle(r,'::after'); return cs.width==='0px' && af.width==='4px'; }));
  // 11. блеяние
  await p.evaluate(()=>{ window.__bl=0; const o=Sound.bleat; Sound.bleat=function(){ window.__bl++; return o.apply(this,arguments); }; });
  const shearOne = fs.readFileSync('/tmp/claude-0/shear_line.txt','utf8');
  console.log('bleat function exists:', await p.evaluate(()=>typeof Sound.bleat));
  await p.evaluate(()=>{ const g=__game; const s=g.sheep.find(x=>x.state==='pen'&&x.ready); const st=g.stations.find(t=>!t.sheep&&!t.incoming); g.sendToStation(s,st); });
  for (let i=0;i<60;i++) { await p.waitForTimeout(300); if (await p.evaluate(()=>!!stations[0].vox)) break; }
  await p.evaluate(()=>{ const st=stations.find(t=>t.vox); finishSheep(st); });
  ok('11 при уходе овцы звучит блеяние', await p.evaluate(()=>window.__bl===1));
  console.log('errors',errs); await b.close();
})();
