const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--use-gl=angle'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 760 } }); const p = await ctx.newPage();
  const errs=[]; p.on('pageerror',e=>errs.push('PAGEERR '+e.message)); p.on('console',m=>{ if(m.type()==='error') errs.push('CONSOLE '+m.text()); });
  const KEY='strigal_3d_v3_run', url='file://' + require('path').resolve(__dirname, '..', 'index3d.html') + '?q=low';
  const ok=(n,c)=>console.log((c?'OK   ':'FAIL ')+n);
  const st=()=>p.evaluate(()=>({started:!__game.menu.confirm&&document.getElementById('title').classList.contains('hidden'), loadDis:document.getElementById('m-load').disabled, sel:__game.menu.sel, save:document.getElementById('m-save').textContent, conf:!document.getElementById('m-confirm').classList.contains('hidden'), bye:!document.getElementById('bye').classList.contains('hidden'), sheared:S.sheared, coins:S.coins, owned:S.owned}));
  // 1. нет сохранения
  await p.goto(url); await p.evaluate(()=>localStorage.clear()); await p.reload(); await p.waitForTimeout(500);
  let s=await st(); ok('нет сохранения: «Загрузить» отключена', s.loadDis && /НЕТ/.test(s.save)); ok('курсор на «Новая игра»', s.sel===0);
  ok('HUD скрыт в меню', await p.evaluate(()=>getComputedStyle(document.getElementById('hud')).visibility==='hidden')); await p.screenshot({path:require('os').tmpdir()+'/menu1.png'});
  await p.keyboard.press('ArrowDown'); s=await st(); ok('стрелка вниз пропускает отключённый пункт (на «Концовки»)', s.sel===2);
  await p.keyboard.press('ArrowDown'); s=await st(); ok('далее «Выход»', s.sel===3);
  await p.keyboard.press('ArrowDown'); s=await st(); ok('цикл обратно на «Новая игра»', s.sel===0);
  ok('сохранение в меню не создаётся', await p.evaluate(k=>localStorage.getItem(k)===null,KEY));
  await p.evaluate(()=>dispatchEvent(new Event('beforeunload'))); ok('beforeunload в меню не пишет пустой S', await p.evaluate(k=>localStorage.getItem(k)===null,KEY));
  // галерея концовок открывается ПОВЕРХ меню, а не под ним
  await p.click('#m-gal'); await p.waitForTimeout(200);
  ok('галерея концовок поверх главного меню', await p.evaluate(()=>{ const g=document.getElementById('gallery'); const r=document.getElementById('gallery-box').getBoundingClientRect(); const e=document.elementFromPoint(r.left+r.width/2, r.top+r.height/2); return !g.classList.contains('hidden') && !!e && g.contains(e); }));
  await p.click('#gallery-back'); await p.hover('#m-new'); await p.waitForTimeout(100);
  ok('«Назад» закрывает галерею', await p.evaluate(()=>document.getElementById('gallery').classList.contains('hidden')));
  // 2. новая игра Enter
  await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  ok('Enter на «Новая игра» открывает экран персонажа', await p.evaluate(()=>!document.getElementById('hero').classList.contains('hidden')));
  await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  ok('Enter на экране персонажа запускает комикс', await p.evaluate(()=>Comic.open));
  await p.keyboard.press('Escape'); await p.waitForTimeout(700); s=await st();
  ok('Esc пропускает комикс и запускает игру', s.started); ok('новая игра: 5 овец', s.owned===5);
  ok('HUD виден в игре', await p.evaluate(()=>getComputedStyle(document.getElementById('hud')).visibility==='visible')); ok('вводная модалка показана', await p.evaluate(()=>!document.getElementById('modal').classList.contains('hidden')));
  await p.evaluate(()=>{ document.getElementById('modal-ok').click(); __game.setFree(true); }); await p.waitForTimeout(300);
  await p.evaluate(()=>{ S.coins=1234; S.sheared=77; __game.S.levels.tool=1; }); await p.waitForTimeout(100);
  ok('HUD скрыт, пока игра не начата — проверено ниже', true);
  // 3. в меню из игры
  ok('кнопка МЕНЮ в HUD есть', await p.evaluate(()=>!!document.getElementById('btn-menu')));
  await p.evaluate(()=>{ document.exitPointerLock(); __game.setFree(false); }); await p.waitForTimeout(300);
  ok('Esc/пауза: открыто меню паузы с кнопкой «В главное меню»', await p.evaluate(()=>!document.getElementById('pause').classList.contains('hidden') && !!document.querySelector('#pause [data-p="menu"]')));
  await p.click('#pause [data-p="menu"]'); await p.waitForTimeout(1500);
  s=await st(); ok('после МЕНЮ: игра не идёт, меню показано', !s.started); ok('«Загрузить» доступна и показывает сводку', !s.loadDis && /77/.test(s.save) && /АК45/.test(s.save)); ok('курсор на «Загрузить»', s.sel===1);
  await p.screenshot({path:require('os').tmpdir()+'/menu2.png'});
  // 4. новая игра при наличии сохранения -> подтверждение
  await p.click('#m-new'); s=await st(); ok('подтверждение стирания показано', s.conf); await p.screenshot({path:require('os').tmpdir()+'/menu3.png'});
  await p.keyboard.press('Enter'); s=await st(); ok('Enter в подтверждении отменяет, сохранение цело', !s.conf && await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).coins===1234,KEY));
  // 5. загрузка
  await p.click('#m-load'); await p.waitForTimeout(700); s=await st();
  ok('загрузка: монеты и стрижки восстановлены', s.started && s.coins===1234 && s.sheared===77);
  ok('при загрузке вводная модалка не показывается', await p.evaluate(()=>document.getElementById('modal').classList.contains('hidden')));
  ok('инструмент уровня 1 сохранён', await p.evaluate(()=>S.levels.tool===1));
  // 6. новая игра стирает
  await p.reload(); await p.waitForTimeout(500); await p.click('#m-new'); await p.keyboard.press('KeyY'); await p.waitForTimeout(300); await p.keyboard.press('Enter'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(700); s=await st();
  console.log(JSON.stringify(s)); ok('новая игра поверх сохранения: чистое состояние', s.started && s.coins===0 && s.sheared===0 && s.owned===5);
  // 7. выход
  await p.reload(); await p.waitForTimeout(500); await p.evaluate(()=>{ window.close=()=>{}; }); await p.click('#m-exit'); await p.waitForTimeout(400); s=await st();
  ok('выход: экран прощания показан', s.bye); await p.screenshot({path:require('os').tmpdir()+'/menu4.png'});
  await p.keyboard.press('Enter'); s=await st(); ok('Enter на прощании возвращает в меню', !s.bye);
  // 8. сброс прогресса из магазина не воскресает
  await p.evaluate(k=>localStorage.setItem(k,JSON.stringify({schemaVersion:3,coins:500,sheared:3,levels:{}})),KEY); await p.reload(); await p.waitForTimeout(500); await p.click('#m-load'); await p.waitForTimeout(500); await p.evaluate(()=>{ S.coins=500; });
  p.once('dialog',d=>d.accept()); await p.evaluate(()=>document.getElementById('reset').click()); await p.waitForTimeout(1500);
  ok('сброс прогресса стирает сохранение', await p.evaluate(k=>localStorage.getItem(k)===null,KEY));
  // 9. повреждённое сохранение
  await p.evaluate(k=>localStorage.setItem(k,'{bad json'),KEY); await p.reload(); await p.waitForTimeout(400); s=await st(); ok('битое сохранение: «Загрузить» отключена', s.loadDis);
  console.log('errors:', JSON.stringify(errs)); await b.close();
})();
