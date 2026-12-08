// v3: план 100 000 т, дверь №7, финальная комната и пять концовок
const { chromium } = require('playwright');
const URL = 'file://' + __dirname + '/../index3d.html?q=low';
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('ok  ', m); };
async function fresh(b) {
  const pg = await b.newPage({ viewport: { width: 1000, height: 640 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message)); pg.errs = errs;
  await pg.goto(URL); await pg.waitForTimeout(500);
  await pg.evaluate(() => { localStorage.clear(); });
  await pg.reload(); await pg.waitForTimeout(500);
  await pg.evaluate(() => { __game.begin('new', { name: 'Тест', gender: 'm', model: 0 }); __game.setFree(true); document.getElementById('modal-ok').click(); });
  await pg.waitForTimeout(300); return pg;
}
const click = (pg, text) => pg.evaluate(t => { const b = [...document.querySelectorAll('#fin-btns button')].find(x => x.textContent.includes(t)); if (!b) return false; b.click(); return true; }, text);
(async () => {
  const b = await chromium.launch();
  let pg = await fresh(b);
  // дверь закрыта до плана
  let r = await pg.evaluate(() => { const g = __game; g.S.delivered = 99999 * 1e6; g.S.bag = { vol: 36, grams: 1.5e12 - 1.5e12 + 2e6, mu: 36 }; return g.S.flags.doorOpen === undefined; });
  ok(r, 'дверь №7 закрыта при 99 999 т');
  r = await pg.evaluate(() => { __game.acceptWool(true); return [__game.S.flags.doorOpen, __game.S.delivered >= 1e11]; });
  ok(r[0] && r[1], 'при пересечении 100 000 т дверь открывается');
  const lt = await pg.evaluate(() => __game.S.letters.slice());
  ok(lt.includes('m_99000') && lt.includes('m_100000'), 'письма по массе пришли пачкой: ' + lt.join(','));
  // вход и выход
  await pg.evaluate(() => __game.enterFinal()); await pg.waitForTimeout(200);
  ok(await pg.evaluate(() => __game.inFinal && __game.player.x > 95), 'игрок внутри комнаты');
  const coins0 = await pg.evaluate(() => __game.S.coins);
  await pg.waitForTimeout(600); ok(await pg.evaluate(c => __game.S.coins === c, coins0), 'экономика стоит в комнате');
  await pg.evaluate(() => __game.exitFinal()); ok(await pg.evaluate(() => !__game.inFinal), 'выход на ферму работает');
  // секрет без оригинала недоступен
  await pg.evaluate(() => { __game.enterFinal(); __game.finInteract('f_machine'); });
  ok(!(await click(pg, 'ИЗГОТОВИТЬ')), 'без исправленной заявки пара недоступна');
  // секретный путь: ящик, терминал, машина
  await pg.evaluate(() => document.getElementById('fin').classList.add('hidden'));
  await pg.evaluate(() => { __game.finInteract('f_desk'); }); ok(await click(pg, 'ОТКРЫТЬ ЯЩИК'), 'ящик открывается');
  ok(await pg.evaluate(() => /Тест/.test(document.getElementById('fin-body').textContent) && __game.S.flags.finOriginal), 'в заявке имя героя, флаг originalOrderRead');
  await click(pg, 'ПОЛОЖИТЬ'); await pg.evaluate(() => __game.finInteract('f_term'));
  ok(await click(pg, 'СВЕРИТЬ'), 'в терминале появилась сверка'); await click(pg, 'ИСПРАВИТЬ');
  ok(await pg.evaluate(() => __game.S.flags.finCorrected), 'заявка исправлена');
  await pg.evaluate(() => __game.finInteract('f_machine'));
  ok(await click(pg, 'ИЗГОТОВИТЬ'), 'кнопка изготовления пары');
  await click(pg, 'ОТМЕНА'); ok(await pg.evaluate(() => __game.S.phase !== 'ended'), 'отмена подтверждения ничего не фиксирует');
  await pg.evaluate(() => __game.finInteract('f_machine')); await click(pg, 'ИЗГОТОВИТЬ'); await click(pg, 'ПРОДОЛЖИТЬ');
  await pg.waitForTimeout(300);
  const st = await pg.evaluate(() => ({ ph: __game.S.phase, en: __game.S.ending, meta: Object.keys(__game.META.endings), comic: !document.getElementById('comic').classList.contains('hidden'), save: !!__game.peekSave() }));
  ok(st.ph === 'ended' && st.en === 'secret' && st.meta.join() === 'secret' && st.comic && !st.save, 'секретная концовка записана, эпилог идёт, сохранение закрыто: ' + JSON.stringify(st));
  ok(pg.errs.length === 0, 'нет ошибок: ' + pg.errs.join('|'));
  await pg.close();
  // остальные четыре концовки по одному действию
  for (const [id, steps] of [['neutral', ['f_term', 'ПОЛУЧИТЬ ВОЗНАГРАЖДЕНИЕ']], ['negative', ['f_term', 'НАЧАТЬ ПРОИЗВОДСТВО']], ['stay', ['f_switch', 'ОТКЛЮЧИТЬ И ОСТАТЬСЯ']], ['positive', ['f_term', 'ПРОСМОТРЕТЬ', 'ОСТАНОВИТЬ ОШИБОЧНЫЙ']]]) {
    const p2 = await fresh(b); await p2.evaluate(() => { const g = __game; g.S.delivered = 1e11; g.S.flags.doorOpen = true; g.enterFinal(); });
    await p2.evaluate(o => __game.finInteract(o), steps[0]); for (const t of steps.slice(1)) await click(p2, t);
    await click(p2, 'ПРОДОЛЖИТЬ'); await p2.waitForTimeout(200);
    const e = await p2.evaluate(() => [__game.S.ending, Object.keys(__game.META.endings).join()]);
    ok(e[0] === id && e[1] === id, 'концовка ' + id + ' фиксируется ровно одна: ' + e.join('/'));
    ok(p2.errs.length === 0, id + ': без ошибок ' + p2.errs.join('|')); await p2.close();
  }
  // положительная концовка недоступна без чтения отчёта? отчёт содержит действие сразу после просмотра: проверено выше
  await b.close(); console.log(fails ? 'FAILED ' + fails : 'ALL OK'); process.exit(fails ? 1 : 0);
})();
