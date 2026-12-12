import os, re
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
src=open(os.path.join(ROOT,'index.html')).read()
css=re.search(r'<style>\n(.*?)</style>',src,re.S).group(1)
scripts=re.findall(r'<script>\n(.*?)</script>',src,re.S)
audio=scripts[1]
assert "    done()  {" in audio
audio=audio.replace("toggle() { muted = !muted; if (master) master.gain.value = muted ? 0 : 0.5; return muted; },","toggle() { muted = !muted; applyVol(); return muted; },",1)
audio=audio.replace("setMuted(m) { muted = m; if (master) master.gain.value = muted ? 0 : 0.5; },","setMuted(m) { muted = m; applyVol(); },",1)
audio=audio.replace("timer = setInterval(schedule, 80);","applyVol(); timer = setInterval(schedule, 80);",1)
eng=open(os.path.join(HERE,'music_engine.js')).read()
ma=audio.index("  // ---- музыка:"); mb=audio.index("  const api = {")
audio=audio[:ma]+eng+audio[mb:]
audio=audio.replace("    init,\n","    init,\n    get musicOn() { return musicOn; },\n    setVolumes(m, mu, sf) { vMaster = m; vMusic = mu; vSfx = sf; applyVol(); },\n    setMusic(on) { musicOn = on; applyVol(); },\n    toggleMusic() { api.setMusic(!musicOn); return musicOn; },\n",1)
audio=audio.replace("    done()  {","""    bleat() {                                  // «мээээ»: носовой «м»-вдох, затем дрожащее «э» (тремоло ~28 Гц), плавающая форманта, чуть хрипоты
      if (!ac) return; const t = ac.currentTime, f0 = 300 + Math.random() * 60, dur = 0.85 + Math.random() * 0.2;
      const o = ac.createOscillator(), vib = ac.createOscillator(), vg = ac.createGain(), trem = ac.createOscillator(), tg = ac.createGain(), amp = ac.createGain(), out = ac.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f0 * 0.86, t); o.frequency.linearRampToValueAtTime(f0 * 1.04, t + 0.16); o.frequency.linearRampToValueAtTime(f0 * 0.9, t + dur);
      vib.frequency.value = 6.5; vg.gain.value = f0 * 0.025; vib.connect(vg); vg.connect(o.frequency);          // медленное дрожание высоты
      trem.frequency.value = 26 + Math.random() * 6; tg.gain.value = 0.32; amp.gain.value = 0.68; trem.connect(tg); tg.connect(amp.gain);   // «рубленая» громкость: главная примета блеяния
      const nas = ac.createBiquadFilter(), f1 = ac.createBiquadFilter(), f2 = ac.createBiquadFilter(), lp = ac.createBiquadFilter();
      nas.type = 'bandpass'; nas.frequency.value = 280; nas.Q.value = 3;                       // носовой «м»: низкий пик, быстро закрывается
      f1.type = 'bandpass'; f1.Q.value = 5; f1.frequency.setValueAtTime(420, t); f1.frequency.linearRampToValueAtTime(690, t + 0.2); f1.frequency.linearRampToValueAtTime(600, t + dur);
      f2.type = 'bandpass'; f2.Q.value = 6; f2.frequency.setValueAtTime(1000, t); f2.frequency.linearRampToValueAtTime(1500, t + 0.25); f2.frequency.linearRampToValueAtTime(1350, t + dur);
      lp.type = 'lowpass'; lp.frequency.value = 3000;
      const nG = ac.createGain(), vG = ac.createGain(); nG.gain.setValueAtTime(1, t); nG.gain.linearRampToValueAtTime(0.0001, t + 0.18); vG.gain.setValueAtTime(0.25, t); vG.gain.linearRampToValueAtTime(1, t + 0.15);
      o.connect(amp); amp.connect(nas); nas.connect(nG); nG.connect(lp); amp.connect(f1); amp.connect(f2); f1.connect(vG); f2.connect(vG); vG.connect(lp);
      const nz = ac.createBufferSource(), nb = ac.createBuffer(1, Math.ceil(ac.sampleRate * dur), ac.sampleRate), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
      nz.buffer = nb; const nf = ac.createBiquadFilter(), ng = ac.createGain(); nf.type = 'bandpass'; nf.frequency.value = 1200; nf.Q.value = 1.2; ng.gain.value = 0.16; nz.connect(nf); nf.connect(ng); ng.connect(amp);   // хрипотца
      lp.connect(out);
      out.gain.setValueAtTime(0.0001, t); out.gain.linearRampToValueAtTime(1.5, t + 0.07); out.gain.setValueAtTime(1.35, t + dur * 0.6); out.gain.exponentialRampToValueAtTime(0.001, t + dur); out.connect(sfxGain);
      o.start(t); vib.start(t); trem.start(t); nz.start(t); [o, vib, trem, nz].forEach(n => n.stop(t + dur + 0.05));
    },    jump()  { tone(300, 0.14, 'square', 0.22, 0, 420); noise(0.03, 0.12, 0, 1500); },
    ding()  { [1319, 1760, 2093].forEach((f, i) => tone(f, 0.22, 'triangle', 0.35, i * 0.12)); },
    done()  {""",1)
body='''
<div id="app">
  <div id="hud">
    <div class="st"><small>МОНЕТЫ</small><b id="h-coins">0</b></div>
    <div class="st"><small>МЕШОК</small><b id="h-bag">0 / 60 ед.</b></div>
    <div class="st"><small>ОВЦЫ</small><b id="h-leash">0/1</b></div>
    <div class="st"><small>СТАДО</small><b id="h-flock">5/10</b></div>
    <div class="st"><small>ГОТОВО</small><b id="h-ready">0</b></div>
    <div class="st"><small>СТРИГ.</small><b id="h-sheared">0</b></div>
    <div class="st"><small>ИНСТР</small><b id="h-tool"></b></div>
    <div class="st" id="h-happy-wrap" style="display:none"><small id="h-dogname">ПЁС</small><div id="h-happy-bar"><div id="h-happy"></div></div></div>
    <div class="st" id="h-auto" style="display:none">АВТОФЕРМА</div>
    <div class="st" id="h-dev" style="display:none" title="Включены множители меню разработчика">DEV</div>
    <div class="sp"></div>
    <div class="st"><small>КОМБО</small><b id="h-combo">×1.0</b></div>
    <button id="btn-letters">ПОЧТА</button>
    <button id="btn-sound">ЗВУК: ВКЛ</button>
    <button id="btn-menu">МЕНЮ</button>
  </div>
  <div id="stage">
    <canvas id="c"></canvas>
    <div id="fl"></div><div id="ring"></div><div id="combo"><span>×1.0</span><div id="combo-wrap"><div id="combo-bar"></div></div></div><div id="prompt"></div>
    <div id="plan"><small id="plan-l">ПРОИЗВОДСТВЕННЫЙ ПЛАН</small><b id="plan-t"></b><div id="plan-bar"><div></div></div></div>
    <div id="tut" class="hidden"></div>
    <div id="toast"></div>
    <div id="hotbar"></div>
    <div id="mailpop" class="hidden"><b>ПРОВЕРЬТЕ ПОЧТУ</b> [L]<span id="mailpop-t"></span></div>
    <div id="reward"></div>
    <div id="qtrack" style="display:none"></div>

    <div id="shop" class="overlay hidden">
      <div id="shop-head"><img id="shop-icon" class="ic big"><div><h3 id="shop-title"></h3><div id="shop-sub"></div></div><span class="coins">МОНЕТЫ: <span id="shop-coins">0</span></span></div>
      <div id="shop-tabs" style="display:none"></div>
      <div id="shop-list"></div>
      <div id="shop-foot"><span>ИГРА ИДЁТ, ПОКА ВЫ ВЫБИРАЕТЕ</span><button id="shop-close2" class="bigclose">ЗАКРЫТЬ [ESC / ПРОБЕЛ]</button><button id="reset">СБРОС ПРОГРЕССА</button></div>
    </div>

    <div id="mail" class="overlay hidden"><div id="mail-box">
      <div id="mail-head"><h3 id="mail-title">ПОЧТОВЫЙ ЯЩИК</h3></div>
      <div id="mail-body"></div>
      <button id="mail-close2" class="bigclose">ЗАКРЫТЬ [ESC / ПРОБЕЛ]</button>
    </div></div>

    <div id="fin" class="overlay hidden"><div id="fin-box"><h3 id="fin-t"></h3><div id="fin-body"></div><div id="fin-btns"></div></div></div>
    <div id="credits" class="overlay hidden" style="z-index:50"><div id="credits-in"></div><button id="credits-skip" class="mbtn">ПРОПУСТИТЬ [ESC]</button></div>
    <div id="gallery" class="overlay hidden" style="z-index:40"><div id="gallery-box"><h2>КОНЦОВКИ</h2><div id="gallery-list"></div><button id="gallery-back" class="mbtn">НАЗАД</button></div></div>
    <div id="modal" class="overlay hidden"><div><h3 id="modal-title"></h3><div id="modal-body"></div><button id="modal-ok">ОК</button></div></div>

    <div id="title" class="overlay">
      <h1>СТРИГАЛЬ</h1>
      <h2>3D-ФЕРМА ШЕРСТИ ОТ ПЕРВОГО ЛИЦА</h2>
      <div id="menu">
        <button class="mbtn" id="m-new">НОВАЯ ИГРА</button>
        <button class="mbtn" id="m-load">ЗАГРУЗИТЬ ИГРУ<small id="m-save"></small></button>
        <button class="mbtn" id="m-gal">КОНЦОВКИ</button>
        <button class="mbtn" id="m-exit">ВЫХОД</button>
      </div>
      <div id="m-confirm" class="hidden">
        <p>НАЧАТЬ ЗАНОВО?<br><small id="m-confirm-note">ТЕКУЩЕЕ СОХРАНЕНИЕ БУДЕТ СТЁРТО</small></p>
        <button class="mbtn danger" id="m-yes">ДА, СТЕРЕТЬ И НАЧАТЬ [Y]</button>
        <button class="mbtn" id="m-no">ОТМЕНА [ENTER]</button>
      </div>
      <div class="keys">Управление и механики объясняет обучение прямо в игре.<br>В любой момент нажмите <b>H</b>, чтобы открыть справку.</div>
      <div id="menu-hint">↑ ↓ ВЫБОР · ENTER ПОДТВЕРДИТЬ</div>
    </div>
    <div id="comic" class="overlay hidden"><div id="comic-box">
      <canvas id="comic-c" width="512" height="288"></canvas>
      <div id="comic-cap"></div>
      <div id="comic-bar"><span id="comic-dots"></span><button id="comic-skip" class="mbtn">ПРОПУСТИТЬ [ESC]</button><button id="comic-next" class="mbtn">ДАЛЬШЕ [ПРОБЕЛ]</button></div>
    </div></div>
    <div id="hero" class="overlay hidden"><div id="hero-box">
      <h2>СОЗДАНИЕ ПЕРСОНАЖА</h2>
      <img id="hero-pic" class="ic big" alt="">
      <label class="hero-l">ИМЯ<input id="hero-name" maxlength="14" autocomplete="off" spellcheck="false" placeholder="Как вас зовут?"></label>
      <div id="hero-gender"><button class="mbtn sel" data-g="m">МУЖСКОЙ</button><button class="mbtn" data-g="f">ЖЕНСКИЙ</button></div>
      <div id="hero-models"></div><div id="hero-mname"></div>
      <div class="hero-btns"><button class="mbtn" id="hero-back">НАЗАД</button><button class="mbtn" id="hero-ok">НАЧАТЬ ИГРУ</button></div>
    </div></div>
    <div id="namebox" class="overlay hidden"><div id="namebox-box">
      <h3 id="namebox-t"></h3>
      <input id="namebox-in" maxlength="12" autocomplete="off" spellcheck="false">
      <div class="hero-btns"><button class="mbtn" id="namebox-no">ОТМЕНА</button><button class="mbtn" id="namebox-ok">ГОТОВО</button></div>
    </div></div>
    <div id="bye" class="overlay hidden"><div>
      <h3>ДО ВСТРЕЧИ НА ФЕРМЕ!</h3>
      <p>Прогресс сохранён в этом браузере.<br>Браузер не даёт игре закрыть вкладку сам, закройте её вручную.</p>
      <button class="mbtn" id="bye-back">В МЕНЮ</button>
    </div></div>
    <div id="pause" class="overlay hidden"><div id="pause-box"><h2 id="pause-t">ПАУЗА</h2><div id="pause-view"></div></div></div>
    <div id="savemark">СОХРАНЕНО</div>
    <div id="softhint" class="hidden">КЛИК — ПРОДОЛЖИТЬ</div>
    <div id="lockhint" class="overlay hidden"><div>КЛИКНИТЕ, ЧТОБЫ УПРАВЛЯТЬ МЫШЬЮ<br><button id="lock-go">ПРОДОЛЖИТЬ ИГРУ</button></div></div>
  </div>
</div>
'''
extra='''
:root { --red:#c4483f; }
/* «Размер интерфейса» (пауза): масштаб текста и окон поверх сцены; сама 3D-сцена не меняется. --ui ставит applyUI() */
/* тост переносится по словам и не выходит за сцену при любом размере интерфейса */
#toast { white-space:normal; text-align:center; width:max-content; max-width:calc(100% - 16px); box-sizing:border-box; }
/* угловые панели не шире половины сцены: при крупном интерфейсе обучение и план стоят рядом, а не друг на друге */
#tut, #qtrack, #plan { box-sizing:border-box; max-width:calc(50% - 12px); }
#mailpop.yield { visibility:hidden; }
#hud, #plan, #tut, #toast, #mailpop, #reward, #qtrack, #prompt, #combo, #savemark, #hotbar, #softhint, .overlay { zoom:var(--ui, 1); }
/* панель инструментов 1..N внизу экрана (вместо инвентаря) */
body.post #stage canvas#c { filter:none; }   /* цвет делает пресет (post3d.js), CSS-фильтр не нужен */
#hotbar { position:absolute; bottom:8px; left:50%; transform:translateX(-50%); display:flex; gap:4px; z-index:2; }
body:not(.playing) #hotbar { visibility:hidden; }
.hslot { position:relative; min-width:44px; height:44px; padding:4px 6px 3px; background:rgba(29,43,83,.82); border:2px solid #3b4573; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:2px; cursor:pointer; color:var(--lgrey); font:inherit; }
.hslot img { width:22px; height:22px; image-rendering:pixelated; }
.hslot i { position:absolute; top:2px; left:4px; font-size:7px; font-style:normal; color:var(--lgrey); }
.hslot span { display:none; font-size:6px; white-space:nowrap; color:var(--yellow); }
.hslot.on { border-color:var(--yellow); background:rgba(29,43,83,.96); box-shadow:0 0 0 2px #000; }
.hslot.on i { color:var(--yellow); } .hslot.on span { display:block; }
#hud, #stage { flex-shrink:0; }
#stage canvas#c { cursor:none; image-rendering:auto; filter:saturate(1.14) contrast(1.06) brightness(1.03); }
#stage::after { content:""; position:absolute; inset:0; pointer-events:none; z-index:1; background:radial-gradient(ellipse at 50% 55%, rgba(0,0,0,0) 60%, rgba(18,10,40,.32) 100%); }
#ring { position:absolute; left:50%; top:50%; width:0; height:0; pointer-events:none; }
#ring::after { content:""; position:absolute; left:50%; top:50%; width:4px; height:4px; margin:-2px 0 0 -2px; background:var(--yellow); box-shadow:0 0 0 1px #000; }
#ring.on::after { background:var(--lime); } #ring.down::after { background:var(--red); }
#prompt { position:absolute; bottom:60px; left:50%; transform:translateX(-50%); background:rgba(29,43,83,.9); padding:7px 12px; white-space:nowrap; pointer-events:none; display:none; font-size:10px; }
#combo { position:absolute; left:50%; top:60%; transform:translateX(-50%); color:var(--orange); font-size:20px; text-shadow:3px 3px 0 var(--night); display:none; text-align:center; pointer-events:none; }
#combo-wrap { width:70px; height:5px; background:#000; margin:4px auto 0; } #combo-bar { height:100%; background:var(--orange); }
#fl { position:absolute; inset:0; overflow:hidden; pointer-events:none; }
.fl { position:absolute; transform:translate(-50%,-50%); font-size:13px; text-shadow:2px 2px 0 var(--night); white-space:nowrap; animation:flt 1.3s ease-out forwards; }
@keyframes flt { 0%{opacity:0;margin-top:0} 10%{opacity:1} 100%{opacity:0;margin-top:-46px} }
#lockhint { z-index:4; background:rgba(11,13,23,.55); cursor:pointer; }
#lockhint div { background:var(--night); border:3px solid var(--yellow); padding:12px 18px; color:var(--yellow); }
#title .keys { max-width:88%; font-size:8px; line-height:2.1; margin-top:2px; }
#title { cursor:default; gap:12px; }
#title h1 { font-size:40px; }
#menu, #m-confirm { display:flex; flex-direction:column; gap:10px; align-items:stretch; width:300px; }
#m-confirm p { margin:0 0 4px; color:var(--yellow); font-size:12px; line-height:1.8; } #m-confirm small { color:var(--lgrey); font-size:8px; }
.mbtn { font:inherit; font-size:13px; color:var(--white); background:#222a4d; border:3px solid #3b4573; padding:11px 14px; cursor:pointer; text-align:center; box-shadow:0 4px 0 #0b0d17; }
.mbtn small { display:block; margin-top:6px; font-size:8px; color:var(--lgrey); }
.mbtn.sel, .mbtn:hover:not(:disabled) { background:var(--yellow); color:var(--night); border-color:#fff1e8; } .mbtn.sel small, .mbtn:hover:not(:disabled) small { color:#5f574f; }
.mbtn:active:not(:disabled) { transform:translateY(3px); box-shadow:0 1px 0 #0b0d17; }
.mbtn:disabled { color:#5f574f; border-color:#2a3157; cursor:not-allowed; } .mbtn:disabled small { color:#5f574f; }
.mbtn.danger { background:var(--red); border-color:#fff1e8; } .mbtn.danger:hover { background:#ff6a77; color:#fff; }
#menu-hint { color:var(--lgrey); font-size:8px; }
body:not(.playing) #hud { visibility:hidden; }
#bye { z-index:6; } #bye > div { background:var(--night); border:4px solid var(--yellow); padding:22px 28px; text-align:center; display:flex; flex-direction:column; gap:14px; align-items:center; }
#bye h3 { margin:0; color:var(--yellow); font-size:16px; } #bye p { margin:0; line-height:2; font-size:10px; color:var(--lgrey); }
#softhint { position:absolute; bottom:96px; left:50%; transform:translateX(-50%); background:rgba(29,43,83,.85); color:var(--lime); padding:5px 10px; font-size:9px; pointer-events:none; z-index:3; animation:blink 1.2s steps(2) infinite; }
.bigclose { font:inherit; font-size:12px; background:var(--red); color:#fff; border:0; border-bottom:4px solid #7e2553; padding:12px 28px; cursor:pointer; letter-spacing:1px; } .bigclose:hover { background:#ff4668; }
#shop-foot { justify-content:space-between; align-items:center; gap:14px; }
#mailpop { position:absolute; top:46px; left:50%; transform:translateX(-50%); background:var(--pink); color:var(--night); border:3px solid #fff1e8; box-shadow:0 0 0 2px #000; padding:8px 14px; font-size:10px; text-align:center; pointer-events:none; z-index:3; animation:mailpop .35s ease-out, blink 1s steps(2) infinite; }
#mailpop span { display:block; margin-top:4px; font-size:8px; color:#5f2a43; }
@keyframes mailpop { 0%{transform:translateX(-50%) scale(.7);opacity:0} 100%{transform:translateX(-50%) scale(1);opacity:1} }
#plan { position:absolute; right:8px; top:8px; background:rgba(29,43,83,.88); border-right:3px solid var(--lime); padding:6px 10px; font-size:8px; line-height:1.6; text-align:right; pointer-events:none; min-width:150px; }
#plan small { display:block; color:var(--lgrey); } #plan b { color:var(--yellow); font-weight:normal; font-size:10px; }
#plan-bar { height:5px; background:#000; margin-top:4px; } #plan-bar div { height:100%; background:var(--lime); }
#plan.done { border-right-color:var(--yellow); } #plan.done b { color:var(--lime); }
.atm { grid-column:1/-1; display:flex; flex-direction:column; gap:12px; align-items:stretch; max-width:760px; margin:0 auto; width:100%; }
.atm-prog { position:relative; height:22px; background:#000; border:2px solid #3b4573; } .atm-prog div { height:100%; background:var(--lime); }
.atm-prog span { position:absolute; inset:0; text-align:center; line-height:22px; font-size:10px; color:var(--white); text-shadow:1px 1px 0 #000; }
.atm-grid { display:grid; grid-template-columns:repeat(4,1fr); gap:8px; } .atm-grid > div { background:#222a4d; border:2px solid #3b4573; padding:8px; text-align:center; }
.atm-grid small { display:block; color:var(--lgrey); font-size:8px; margin-bottom:5px; } .atm-grid b { color:var(--yellow); font-weight:normal; font-size:11px; }
.atm-sum { text-align:center; color:var(--lgrey); font-size:9px; margin-top:4px; }
.atm-amt-row { display:flex; gap:6px; align-items:stretch; justify-content:center; }
.atm-amt { min-width:220px; text-align:center; background:#000; color:var(--lime); border:3px solid var(--lime); font-size:20px; padding:10px 14px; letter-spacing:1px; }
.atm-b { font:inherit; font-size:11px; background:#222a4d; color:var(--white); border:2px solid #3b4573; padding:8px 12px; cursor:pointer; min-width:48px; } .atm-b:hover { background:#2c3560; }
.atm-step { text-align:center; color:var(--lgrey); font-size:8px; }
.atm-btns { display:flex; gap:10px; } .atm-btns .buy { flex:1; font-size:11px; padding:12px; } .atm-btns .full { background:var(--plum); }
.atm-done { text-align:center; color:var(--lime); font-size:12px; padding:20px; }
#hero, #namebox { z-index:6; }
#comic { z-index:8; background:#0b0d17; }
#comic-box { width:min(90%,900px); display:flex; flex-direction:column; gap:12px; }
#comic-c { width:100%; aspect-ratio:16/9; image-rendering:auto; border:4px solid var(--yellow); background:#000; box-shadow:0 0 0 3px #000; }
#comic-c.flash { animation:cflash .5s ease-out; } @keyframes cflash { 0%{ filter:brightness(2.2); } 100%{ filter:none; } }
#comic-cap { min-height:62px; background:var(--night); border:3px solid #3b4573; padding:12px 16px; font-size:11px; line-height:1.9; color:var(--white); }
#comic-bar { display:flex; gap:10px; align-items:center; } #comic-dots { flex:1; color:var(--yellow); font-size:10px; letter-spacing:2px; } #comic-bar .mbtn { font-size:9px; padding:9px 12px; }
#hero-box, #namebox-box { background:var(--night); border:4px solid var(--yellow); padding:20px 28px; display:flex; flex-direction:column; gap:14px; align-items:center; min-width:400px; max-width:92%; max-height:96%; overflow-y:auto; }
#hero-box h2, #namebox-box h3 { margin:0; color:var(--yellow); font-size:14px; }
#hero-pic { width:96px; height:128px; image-rendering:pixelated; align-self:center !important; padding:3px; }
.hero-l { display:flex; flex-direction:column; gap:6px; color:var(--lgrey); font-size:9px; text-align:center; width:100%; }
#hero-name, #namebox-in { font:inherit; font-size:16px; text-align:center; background:#000; color:var(--lime); border:3px solid var(--lime); padding:10px; outline:none; width:100%; box-sizing:border-box; }
#hero-name::placeholder { color:#3b4573; }
#hero-models { display:flex; gap:8px; width:100%; justify-content:center; }
.hm { background:#222a4d; border:3px solid #3b4573; padding:6px; cursor:pointer; display:flex; flex-direction:column; align-items:center; gap:4px; font:inherit; color:var(--lgrey); font-size:7px; } .hm img { width:48px; height:64px; image-rendering:pixelated; } .hm:hover { border-color:var(--lgrey); } .hm.sel { border-color:var(--yellow); background:#2c3560; color:var(--yellow); }
#hero-mname { color:var(--yellow); font-size:10px; text-align:center; }
#hero-gender { display:flex; gap:10px; width:100%; } #hero-gender .mbtn { flex:1; }
.hero-hint { color:var(--lgrey); font-size:8px; text-align:center; }
.hero-btns { display:flex; gap:10px; width:100%; } .hero-btns .mbtn { flex:1; font-size:11px; }
.kcard { grid-column:1/-1; display:flex; align-items:center; gap:10px; background:#222a4d; border:2px solid var(--pink); padding:8px 12px; font-size:9px; } .kcard b { color:var(--yellow); font-weight:normal; font-size:12px; flex:1; }
.kcard button { font:inherit; font-size:9px; background:var(--plum); color:#fff; border:0; padding:8px 10px; cursor:pointer; }
#tut { position:absolute; left:8px; top:8px; width:250px; background:rgba(29,43,83,.92); border-left:4px solid var(--lime); padding:8px 10px; font-size:8px; line-height:1.7; pointer-events:none; z-index:2; }
#tut h4 { margin:0 0 6px; color:var(--lime); font-size:9px; } #tut .ts { color:var(--lgrey); } #tut .ts.ok { color:#5f574f; text-decoration:line-through; } #tut .ts.cur { color:var(--yellow); font-size:9px; line-height:1.8; margin:4px 0; animation:blink 1.1s steps(2) infinite; }
#tut .th { margin-top:6px; color:var(--lgrey); font-size:7px; }
body.tut-on #qtrack { top:190px; }
.help h4 { color:var(--yellow); font-size:10px; margin:12px 0 4px; } .help table { width:100%; border-collapse:collapse; font-size:9px; } .help td { padding:3px 6px; border-bottom:1px solid #2a3157; vertical-align:top; } .help td:first-child { color:var(--yellow); white-space:nowrap; width:34%; }
.help p { margin:4px 0; font-size:9px; line-height:1.8; text-align:left; }
#modal-body.helpwrap { max-height:62vh; overflow:auto; text-align:left; }
#pause { z-index:7; background:rgba(11,13,23,.82); }
#pause-box { background:var(--night); border:4px solid var(--yellow); box-shadow:0 0 0 3px #000; padding:20px 30px; width:min(520px,92%); display:flex; flex-direction:column; gap:12px; max-height:92%; overflow:auto; }
#pause-box h2 { margin:0; text-align:center; color:var(--yellow); font-size:16px; letter-spacing:2px; }
#pause-view { display:flex; flex-direction:column; gap:10px; } #pause-view .mbtn { font-size:11px; padding:12px; }
.pause-note { margin-top:6px; padding:10px; background:#12183a; border-left:4px solid var(--lime); color:var(--lgrey); font-size:8px; line-height:1.9; } .pause-note b { color:var(--lime); font-weight:normal; }
.vol { display:grid; grid-template-columns:1fr 54px; gap:4px 10px; align-items:center; font-size:9px; color:var(--white); } .vol label { grid-column:1/-1; color:var(--lgrey); }
.vol input[type=range] { width:100%; accent-color:var(--lime); height:22px; cursor:pointer; } .vol output { text-align:right; color:var(--yellow); }
.ptog { display:flex; gap:10px; } .ptog .mbtn { flex:1; }
/* меню разработчика */
#pause-view .devm { text-align:left; } #pause-view .devm small { display:block; margin-top:5px; font-size:7px; color:var(--lgrey); }
#pause-view .devm.on { border-color:var(--orange); color:var(--orange); }
#pause-view .devm:hover, #pause-view .devm.sel, #pause-view .devm:hover small { color:var(--night); }
.dev-err { color:var(--red, #ff004d); font-size:9px; text-align:center; }
#h-dev { color:var(--orange); animation:blink 1.4s steps(2) infinite; }
#dev-pass { flex:1; font:inherit; font-size:11px; padding:8px; background:#12183a; color:var(--white); border:2px solid var(--lgrey); }
.ptab { width:100%; border-collapse:collapse; font-size:9px; } .ptab td { padding:4px 6px; border-bottom:1px solid #2a3157; vertical-align:top; } .ptab td:first-child { color:var(--yellow); white-space:nowrap; width:36%; }
#savemark { position:absolute; left:10px; bottom:10px; color:var(--lime); font-size:8px; background:rgba(29,43,83,.8); padding:4px 8px; opacity:0; pointer-events:none; transition:opacity .4s; z-index:2; } #savemark.on { opacity:1; }

.inv { grid-column:1/-1; display:grid; grid-template-columns:230px 1fr; gap:16px; align-items:start; }
.inv-left { background:#222a4d; border:2px solid #3b4573; padding:12px; display:flex; flex-direction:column; gap:8px; align-items:center; text-align:center; }
.inv-pic { width:120px; height:160px; image-rendering:pixelated; background:#12183a; border:3px solid var(--yellow); padding:4px; } .inv-name { color:var(--yellow); font-size:12px; } .inv-model { color:var(--lgrey); font-size:8px; }
.inv-left .ptab { text-align:left; } .inv-buffs { font-size:8px; line-height:1.8; color:var(--lime); text-align:left; }
.inv-right h4 { color:var(--yellow); font-size:9px; margin:0 0 8px; } .inv-right h4:not(:first-child) { margin-top:14px; }
.inv-tools { display:grid; grid-template-columns:repeat(3,1fr); gap:8px; }
.icard { font:inherit; text-align:left; background:#222a4d; color:var(--white); border:2px solid #3b4573; padding:8px; cursor:pointer; display:flex; flex-direction:column; gap:3px; font-size:8px; } .icard .ic { align-self:flex-start; } .icard b { font-size:9px; font-weight:normal; color:var(--yellow); } .icard small { color:var(--lgrey); font-size:7px; line-height:1.5; } .icard span { margin-top:3px; color:var(--lime); }
.icard:hover:not(.lock) { background:#2c3560; } .icard.eq { border-color:var(--lime); background:#17402d; } .icard.lock { opacity:.45; cursor:default; } .icard.lock span { color:var(--lgrey); }
.islot { display:flex; align-items:center; gap:10px; background:#222a4d; border:2px solid #3b4573; padding:6px 10px; margin-bottom:6px; font-size:8px; } .islot b { width:78px; font-weight:normal; color:var(--lgrey); } .iw { display:flex; flex-wrap:wrap; gap:6px; flex:1; } .iw i { color:#5f574f; }
.wbtn { font:inherit; font-size:8px; background:#12183a; color:var(--white); border:2px solid #3b4573; padding:5px 8px; cursor:pointer; } .wbtn:hover { background:#2c3560; } .wbtn.on { border-color:var(--lime); color:var(--lime); }
.wear { grid-column:1/-1; display:flex; flex-direction:column; gap:12px; } .wslot h4 { margin:0 0 6px; color:var(--yellow); font-size:9px; display:flex; align-items:center; gap:8px; } .wslot .ic { width:26px; height:26px; }
.wrow { display:grid; grid-template-columns:repeat(3,1fr); gap:8px; } .wcard { background:#222a4d; border:2px solid #3b4573; padding:8px; display:flex; flex-direction:column; gap:4px; font-size:8px; } .wcard b { font-weight:normal; color:var(--white); font-size:9px; } .wcard small { color:var(--lgrey); font-size:7px; line-height:1.5; flex:1; } .wcard.own { border-color:#3c8a5a; } .wcard.on { border-color:var(--lime); background:#17402d; }
.ach-grid { display:grid; grid-template-columns:repeat(4,1fr); gap:8px; } .ach { background:#222a4d; border:2px dashed #3b4573; padding:10px; display:flex; flex-direction:column; gap:4px; align-items:center; text-align:center; font-size:8px; color:var(--lgrey); opacity:.7; } .ach .ic { opacity:.35; filter:grayscale(1); } .ach b { font-weight:normal; color:#9a96b0; font-size:11px; } .ach.got { opacity:1; border-style:solid; border-color:var(--yellow); } .ach.got .ic { opacity:1; filter:none; } .ach.got b { color:var(--yellow); } .ach b { font-size:9px; } .ach i { font-style:normal; font-size:7px; color:#5f574f; } .ach.got i { color:var(--lime); }
.rw.ach-pop { border-color:var(--yellow); box-shadow:0 0 0 3px #000, 0 0 26px rgba(255,236,39,.5); } .rw.ach-pop .rt { color:var(--yellow); }
#lock-go { display:block; margin:14px auto 0; font:inherit; font-size:12px; background:var(--lime); color:var(--night); border:0; border-bottom:4px solid #007a2c; padding:11px 22px; cursor:pointer; } #lock-go:hover { background:#5dff8a; }
#reward { position:absolute; top:11%; left:50%; transform:translateX(-50%); display:flex; flex-direction:column; gap:8px; align-items:center; pointer-events:none; z-index:3; }
.rw { min-width:320px; max-width:520px; background:var(--night); border:4px solid var(--lime); box-shadow:0 0 0 3px #000, 0 0 24px rgba(0,228,54,.45); padding:12px 20px; text-align:center; animation:rwpop .35s ease-out, rwout .5s 6.3s forwards; }
.rw .rt { color:var(--lime); font-size:10px; letter-spacing:1px; } .rw .rq { color:var(--white); font-size:12px; margin:6px 0 10px; line-height:1.6; }
.rw .rl { display:flex; align-items:center; justify-content:center; gap:10px; color:var(--yellow); font-size:16px; margin-top:6px; } .rw .rl img { width:28px; height:28px; image-rendering:pixelated; }
@keyframes rwpop { 0%{transform:scale(.6);opacity:0} 70%{transform:scale(1.06)} 100%{transform:scale(1);opacity:1} }
@keyframes rwout { to { opacity:0; transform:translateY(-14px) } }
.qt .qrw { color:var(--lime); }
#hud .st.gain b { color:var(--lime); animation:gainp .35s steps(2) 4; }
@keyframes gainp { 50% { color:#fff; } }
#hud #btn-menu { background:#5f574f; box-shadow:0 3px 0 #1d2b53; }
#hud #btn-letters { background:var(--pink); box-shadow:0 3px 0 var(--plum); }
#hud #btn-letters.blink { animation:blink .6s steps(2) infinite; }
.ic { width:44px; height:44px; image-rendering:pixelated; image-rendering:crisp-edges; background:#12183a; border:2px solid #3b4573; padding:3px; flex:none; align-self:flex-start; }
.ic.big { width:52px; height:52px; border-color:var(--yellow); }
#shop-head > div { flex:1; } #shop-sub { color:var(--lgrey); font-size:8px; margin-top:6px; }
#fin-box { background:#161d3a; border:3px solid var(--yellow); padding:18px 22px; max-width:640px; width:90%; display:flex; flex-direction:column; gap:12px; }
#fin-box h3 { margin:0; color:var(--yellow); font-size:12px; } #fin-body { font-size:9px; line-height:1.9; color:var(--white); }
.fin-pre { margin:0; padding:10px 12px; background:#000; color:var(--lime); border:2px solid #3b4573; font:inherit; font-size:8px; line-height:2; white-space:pre-wrap; }
#fin-btns { display:flex; flex-direction:column; gap:6px; } #fin-btns .mbtn { font-size:8px; padding:9px 10px; text-align:left; }
#credits { background:#000; align-items:center; justify-content:center; overflow:hidden; } #credits-in { text-align:center; color:var(--white); font-size:11px; line-height:2.6; animation:crawl 20s linear forwards; }
#credits-skip { position:absolute; right:14px; bottom:14px; font-size:8px; }
@keyframes crawl { from { transform:translateY(60vh) } to { transform:translateY(-70vh) } }
#gallery-box { background:#161d3a; border:3px solid var(--yellow); padding:16px 20px; max-width:620px; width:92%; display:flex; flex-direction:column; gap:10px; } #gallery-box h2 { margin:0; color:var(--yellow); font-size:13px; text-align:center; }
.gl { display:grid; grid-template-columns:1fr auto; gap:4px 10px; align-items:center; background:#222a4d; border:2px solid #3b4573; padding:8px 10px; font-size:9px; } .gl.got { border-color:var(--lime); } .gl b { color:var(--yellow); font-weight:normal; } .gl small { grid-column:1; color:var(--lgrey); font-size:8px; line-height:1.6; } .gl button { grid-column:2; grid-row:1/3; font-size:8px; padding:8px 10px; }
#shop-tabs { display:flex; flex-wrap:wrap; gap:4px; padding:6px 10px; background:#161d3a; border-bottom:2px solid #3b4573; }
.stab { position:relative; font:inherit; font-size:8px; padding:7px 9px; background:#222a4d; color:var(--lgrey); border:2px solid #3b4573; cursor:pointer; }
.stab:hover { background:#2c3560; } .stab.sel { background:var(--white); color:var(--night); border-color:var(--yellow); }
.stab .dot { position:absolute; top:-6px; right:-6px; width:11px; height:11px; border-radius:50%; background:var(--lime); border:2px solid var(--night); }
#shop-list { grid-template-columns:repeat(auto-fill,minmax(330px,1fr)); }
.item { flex-direction:row; gap:10px; align-items:stretch; }
.item .body { display:flex; flex-direction:column; gap:5px; flex:1; min-width:0; }
.item.can .ic { border-color:var(--lime); }
.rowb { display:flex; gap:6px; } .rowb .buy { flex:1; }
#qtrack { position:absolute; left:8px; top:8px; width:230px; display:flex; flex-direction:column; gap:4px; pointer-events:none; }
.qt { background:rgba(29,43,83,.88); border-left:3px solid var(--yellow); padding:5px 8px; font-size:8px; line-height:1.6; }
.qt.hot { border-left-color:var(--red); animation:blink .6s steps(2) infinite; }
.mail-sec { color:var(--yellow); font-size:9px; margin-top:6px; border-bottom:2px solid #3b4573; padding-bottom:3px; }
.env.quest { border-color:var(--lime); } .env.quest.active { border-color:var(--blue); }
.paper .ptitle { color:#1d2b53; margin-bottom:8px; font-size:11px; } .paper .qrow { color:#7e2553; font-size:9px; margin-top:6px; }
.paper .pbtns { display:inline-block; } .paper #mail-accept { margin-top:12px; margin-right:8px; background:#008751; }
.item .info { color:var(--lgrey); font-size:8px; line-height:1.6; border-left:2px solid #3b4573; padding-left:6px; }
.buy { margin-top:2px; }
#mail { z-index:5; }
#mail-box { width:min(78%,640px); max-height:90%; display:flex; flex-direction:column; background:var(--night); border:4px solid var(--yellow); padding:14px 18px; gap:10px; }
#mail-head { display:flex; align-items:center; gap:12px; } #mail-head h3 { margin:0; flex:1; font-size:12px; color:var(--yellow); }
#mail-head button { font:inherit; font-size:9px; background:var(--red); color:#fff; border:0; padding:6px 8px; cursor:pointer; }
#mail-body { overflow:auto; display:flex; flex-direction:column; gap:8px; }
.mtabs { display:flex; gap:8px; border-bottom:2px solid #3b4573; padding-top:9px; flex:none; }
.mtab { position:relative; font:inherit; font-size:9px; color:var(--lgrey); background:#222a4d; border:2px solid #3b4573; border-bottom:0; padding:7px 12px; cursor:pointer; }
.mtab.sel { color:var(--night); background:var(--yellow); border-color:var(--yellow); }
.mtab:hover:not(.sel) { background:#2c3560; color:var(--white); }
.mtab .dot { position:absolute; top:-7px; right:-7px; width:13px; height:13px; border-radius:50%; background:var(--red); border:2px solid var(--night); box-shadow:0 0 0 1px #fff1e8; animation:blink .8s steps(2) infinite; }
.mail-hint, .mail-empty { color:var(--lgrey); font-size:9px; line-height:1.8; }
.env { display:flex; align-items:center; gap:10px; text-align:left; font:inherit; font-size:9px; color:var(--white); background:#222a4d; border:2px solid #3b4573; padding:8px 10px; cursor:pointer; }
.env img { width:34px; height:34px; image-rendering:pixelated; }
.env small { color:var(--lgrey); font-size:8px; }
.env.new { border-color:var(--yellow); } .env.new small { color:var(--yellow); animation:blink .8s steps(2) infinite; }
.env:hover { background:#2c3560; }
.paper { background:#fff1e8; color:#1d2b53; padding:16px 18px; border:3px solid #c9a04a; box-shadow:4px 4px 0 #000; line-height:1.9; font-size:10px; animation:unfold .25s ease-out; }
.paper .from { color:#7e2553; margin-bottom:10px; } .paper .txt { min-height:120px; }
.paper button { margin-top:12px; font:inherit; font-size:9px; background:#1d2b53; color:#fff1e8; border:0; padding:7px 10px; cursor:pointer; }
@keyframes unfold { from { transform:scaleY(.2); opacity:0 } to { transform:scaleY(1); opacity:1 } }
'''
three=open(os.path.join(HERE,'vendor','three.min.js')).read()
econ=open(os.path.join(HERE,'econ3d.js')).read()
remote=open(os.path.join(HERE,'remote3d.js')).read()
# текстуры из Figma (assets/textures, см. tools/textures-prep.py): вшиваются как data-URL, игра остаётся одним файлом
import base64, json as _json
_tdir=os.path.join(HERE,'..','assets','textures'); _tman=os.path.join(_tdir,'manifest.json')
_tex={}
if os.path.exists(_tman):
  for _k,_v in _json.load(open(_tman,encoding='utf-8')).items():
    _tex[_k]='data:image/png;base64,'+base64.b64encode(open(os.path.join(_tdir,_v['file']),'rb').read()).decode()
texdata='const TEXDATA = '+_json.dumps(_tex)+';   // имя → PNG (assets/textures/manifest.json); пусто — игра рисует текстуры кодом'
cfg=open(os.path.join(HERE,'config3d.js')).read()
game=open(os.path.join(HERE,'game3d.js')).read()
story=open(os.path.join(HERE,'story3d.js')).read()
comic=open(os.path.join(HERE,'comic3d.js')).read()
lowpoly=open(os.path.join(HERE,'lowpoly3d.js')).read()
post=open(os.path.join(HERE,'post3d.js')).read()
# проходы пост-обработки three.js (MIT, r147 examples/js; порядок важен: CopyShader и EffectComposer первыми)
examples='\n'.join(open(os.path.join(HERE,'vendor','three-examples',f+'.js')).read() for f in ['CopyShader','EffectComposer','MaskPass','RenderPass','ShaderPass','LuminosityHighPassShader','UnrealBloomPass','FXAAShader'])
html=f'''<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<title>Стригаль 3D</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Press+Start+2P&display=swap" rel="stylesheet">
<style>
{css}{extra}</style>
</head>
<body>{body}<script>
{texdata}
{econ}
{remote}
{cfg}</script>
<script>
{audio}</script>
<script>
{three}</script>
<script>
/* three.js examples r147 — MIT License, Copyright © 2010-2023 three.js authors (src/vendor/three-examples/LICENSE) */
{examples}
{post}</script>
<script>
{story}</script>
<script>
{comic}</script>
<script>
{lowpoly}</script>
<script>
{game}</script>
</body>
</html>
'''
open(os.path.join(ROOT,'index3d.html'),'w').write(html)
print(len(html))
