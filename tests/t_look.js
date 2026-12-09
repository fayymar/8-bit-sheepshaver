// Визуальные пресеты (пост-обработка): по умолчанию «СОЛНЕЧНЫЙ ЛУГ», цикл в паузе, запоминание в META, ?look=, выключение на низком качестве, классика, оба стиля мира
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-gl=angle'] });
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0;
  const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
  const file = 'file://' + path.resolve(__dirname, '..', 'index3d.html');
  const start = async (q, clear) => {
    await p.goto(file + q); if (clear) { await p.evaluate(() => localStorage.clear()); await p.reload(); } await p.waitForTimeout(500);
    await p.keyboard.press('Enter'); await p.waitForTimeout(200); await p.keyboard.press('Enter'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(700);
    await p.evaluate(() => { if (!document.getElementById('modal').classList.contains('hidden')) document.getElementById('modal-ok').click(); __game.setFree(true); }); await p.waitForTimeout(300);
  };
  const st = () => p.evaluate(() => ({ name: POST.name, active: POST.active, body: document.body.classList.contains('post') }));

  await start('?q=mid', true);
  let s = await st();
  ok('по умолчанию «СОЛНЕЧНЫЙ ЛУГ» и пост-обработка включена', s.name === 'meadow' && s.active && s.body, JSON.stringify(s));
  await p.evaluate(() => openPause()); await p.waitForTimeout(300);
  const btn = '#pause [data-ps="look"]';
  ok('в паузе кнопка «ВИЗУАЛ: СОЛНЕЧНЫЙ ЛУГ»', await p.evaluate(s => /ВИЗУАЛ: СОЛНЕЧНЫЙ ЛУГ/.test(document.querySelector(s).textContent), btn));
  const seq = [];
  for (let i = 0; i < 5; i++) { await p.click(btn); await p.waitForTimeout(200); seq.push((await st()).name); }
  ok('цикл golden → story → crisp → classic → meadow', seq.join() === 'golden,story,crisp,classic,meadow', seq.join());
  await p.click(btn); await p.waitForTimeout(200);
  ok('выбор записан в META', await p.evaluate(() => JSON.parse(localStorage.getItem('strigal_3d_v3_meta')).look === 'golden'));
  await p.evaluate(() => closePause(false)); await p.waitForTimeout(500);

  await start('?q=mid', false);
  ok('после перезагрузки остаётся «ЗОЛОТОЙ ЧАС»', (await st()).name === 'golden');

  // классика — обычный рендер
  await p.evaluate(() => { POST.set('classic'); }); await p.waitForTimeout(200);
  s = await st();
  ok('«КЛАССИКА» отключает пост-обработку', !s.active && !s.body, JSON.stringify(s));

  // низкое качество — пост-обработка не работает
  await start('?q=low', false);
  s = await st();
  ok('на низком качестве пост-обработка выключена', !s.active && !s.body, JSON.stringify(s));
  await p.evaluate(() => openPause()); await p.waitForTimeout(300);
  ok('на низком качестве кнопка подписана «ВЫКЛ. НА НИЗКОМ»', await p.evaluate(s => /ВЫКЛ\. НА НИЗКОМ/.test(document.querySelector(s).textContent), btn));
  await p.evaluate(() => closePause(false));

  // ?look= и кубический мир / low poly
  await start('?q=mid&look=story', false);
  ok('параметр ?look=story', (await st()).name === 'story' && (await st()).active);
  for (const style of ['blocks', 'lowpoly']) {
    await p.evaluate(want => { if ((LPX.on ? 'lowpoly' : 'blocks') !== want) { openPause(); document.querySelector('#pause [data-ps="style"]').click(); closePause(false); } }, style);
    await p.waitForTimeout(600);
    const shot = (await p.locator('#c').screenshot()).toString('base64');
    const px = await p.evaluate(async b64 => { const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode(); const g = document.createElement('canvas'); g.width = 64; g.height = 36; const x = g.getContext('2d'); x.drawImage(im, 0, 0, 64, 36); const d = x.getImageData(0, 0, 64, 36).data; let sum = 0; for (let i = 0; i < d.length; i += 4) sum += d[i] + d[i + 1] + d[i + 2]; return sum / (d.length / 4) / 3; }, shot);
    ok(`стиль ${style}: с пресетом кадр не чёрный и не белый`, px > 30 && px < 240, px.toFixed(0));
  }
  ok('нет ошибок страницы', errs.length === 0, errs.slice(0, 3).join(' | '));
  console.log(fails ? `FAILED ${fails}` : 'ALL OK');
  await b.close(); process.exit(fails ? 1 : 0);
})();
