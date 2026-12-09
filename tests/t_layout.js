// Раскладка верхних панелей: при любом «Размере интерфейса» обучение, план, письмо, тост и награды не перекрываются
// и не выходят за сцену; при 100% на обычном экране всё стоит на своих местах (без сдвигов).
const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-gl=angle'] });
  const ok = (n, c, x = '') => console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : ''));
  const errs = [];
  for (const [w, h, ui] of [[1920, 1080, 1], [1280, 720, 1], [1280, 720, 2], [1024, 600, 2], [1366, 768, 1.5]]) {
    const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage(); p.on('pageerror', e => errs.push(e.message));
    await p.goto('file://' + path.resolve(__dirname, '..', 'index3d.html') + '?q=low');
    await p.evaluate(ui => { localStorage.clear(); localStorage.setItem('strigal_3d_v3_meta', JSON.stringify({ endings: {}, ui })); }, ui); await p.reload(); await p.waitForTimeout(500);
    await p.keyboard.press('Enter'); await p.waitForTimeout(200); await p.keyboard.press('Enter'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(600);
    await p.evaluate(() => { if (!document.getElementById('modal').classList.contains('hidden')) document.getElementById('modal-ok').click(); __game.setFree(true);
      toast('ЗОЛОТАЯ ОВЦА В ЗАГОНЕ! ТОЛЬКО РУЧНАЯ СТРИЖКА — ДЕРЖИТЕ ЛКМ, ПОДМАСТЕРЬЯ К НЕЙ НЕ ПОДХОДЯТ'); });
    await p.waitForTimeout(400);
    const m = await p.evaluate(() => {
      const st = document.getElementById('stage').getBoundingClientRect(), R = [];
      for (const id of ['tut', 'qtrack', 'plan', 'mailpop', 'reward', 'toast']) { const e = document.getElementById(id); const r = e.getBoundingClientRect();
        if (r.width && r.height && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden') R.push({ id, l: r.left, t: r.top, r: r.right, b: r.bottom, moved: !!e.style.top }); }
      const ov = []; for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) { const a = R[i], c = R[j]; if (a.l < c.r - 0.5 && c.l < a.r - 0.5 && a.t < c.b - 0.5 && c.t < a.b - 0.5) ov.push(a.id + '×' + c.id); }
      let lim = st.bottom; for (const id of ['hotbar', 'prompt', 'softhint']) { const e = document.getElementById(id), r = e.getBoundingClientRect(); if (e.textContent.trim() && r.width && r.height && getComputedStyle(e).display !== 'none') lim = Math.min(lim, r.top); }
      const out = R.filter(a => a.l < st.left - 1 || a.r > st.right + 1 || a.b > lim + 1).map(a => a.id);
      return { ov, out, moved: R.filter(a => a.moved).map(a => a.id), ids: R.map(a => a.id) };
    });
    const tag = `${w}x${h} UI ${ui * 100}%`;
    ok(`${tag}: верхние панели не перекрываются`, !m.ov.length, m.ov.join(', ') + ' [' + m.ids.join(',') + ']');
    ok(`${tag}: панели не выходят за сцену и не заходят на хотбар`, !m.out.length, m.out.join(', '));
    if (ui === 1 && w >= 1280) ok(`${tag}: панели на своих местах (сдвигается только тост)`, !m.moved.filter(i => i !== 'toast').length, m.moved.join(', '));
    // тост погас — письмо возвращается
    await p.evaluate(() => { toastUntil = 0; stackTop(); });
    ok(`${tag}: после тоста напоминание о почте снова видно`, await p.evaluate(() => !document.getElementById('mailpop').classList.contains('yield')));
    const z = await p.evaluate(() => uiZ);
    if (w === 1024) ok(`${tag}: на маленькой сцене масштаб снижен до помещающегося`, z < 2 && z >= 1, String(z));
    else ok(`${tag}: выбранный масштаб действует без снижения`, z === ui, String(z));
    await p.close();
  }
  console.log('errors', errs); await b.close();
})();
