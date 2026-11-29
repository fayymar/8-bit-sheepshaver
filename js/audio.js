'use strict';
/* Чиптюн на WebAudio: прямоугольные/треугольные волны, шум. Без файлов. */
const Sound = (() => {
  let ac = null, master = null, musicGain = null, sfxGain = null;
  let muted = false, timer = null, step = 0, nextT = 0;
  const midi = n => 440 * Math.pow(2, (n - 69) / 12);

  function init() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
    master = ac.createGain(); master.gain.value = muted ? 0 : 0.5; master.connect(ac.destination);
    musicGain = ac.createGain(); musicGain.gain.value = 0.16; musicGain.connect(master);
    sfxGain = ac.createGain(); sfxGain.gain.value = 0.5; sfxGain.connect(master);
    nextT = ac.currentTime + 0.1;
    timer = setInterval(schedule, 80);
  }

  function tone(freq, dur, type = 'square', vol = 0.3, when = 0, slide = 0, dest) {
    if (!ac) return;
    const t = ac.currentTime + when;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(dest || sfxGain);
    o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, vol = 0.3, when = 0, hp = 3000) {
    if (!ac) return;
    const t = ac.currentTime + when;
    const len = Math.floor(ac.sampleRate * dur);
    const buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const s = ac.createBufferSource(); s.buffer = buf;
    const f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp;
    const g = ac.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(sfxGain); s.start(t);
  }

  // ---- музыка: бодрая пентатоника, 32 шага, бас-аккорды C F C G ----
  const MEL = [72,0,76,0,79,0,76,0, 74,0,77,0,81,0,77,0, 72,0,76,0,79,0,84,0, 83,0,79,0,76,0,74,0];
  const BASS = [48,48,53,53,48,48,55,55];
  const STEP = 0.2;
  function schedule() {
    if (!ac) return;
    while (nextT < ac.currentTime + 0.3) {
      const i = step % 32, w = nextT - ac.currentTime;
      if (MEL[i]) tone(midi(MEL[i]), STEP * 1.6, 'square', 0.35, w, 0, musicGain);
      if (i % 4 === 0) tone(midi(BASS[(i / 4) | 0]), STEP * 3.5, 'triangle', 0.9, w, 0, musicGain);
      if (i % 4 === 2) { // тихий «хэт»
        if (!muted) { /* шум в музыкальный канал */ }
      }
      nextT += STEP; step++;
    }
  }

  const api = {
    init,
    get muted() { return muted; },
    toggle() { muted = !muted; if (master) master.gain.value = muted ? 0 : 0.5; return muted; },
    setMuted(m) { muted = m; if (master) master.gain.value = muted ? 0 : 0.5; },
    snip()  { noise(0.04, 0.35, 0, 5000); tone(1800 + Math.random() * 400, 0.04, 'square', 0.08); },
    coin()  { tone(988, 0.07, 'square', 0.25); tone(1319, 0.18, 'square', 0.25, 0.07); },
    buy()   { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.1, 'square', 0.25, i * 0.07)); },
    grab()  { tone(300, 0.18, 'sawtooth', 0.22, 0, 120); tone(310, 0.12, 'sawtooth', 0.18, 0.12, -60); },
    place() { tone(440, 0.06, 'square', 0.25); tone(660, 0.1, 'square', 0.25, 0.06); },
    bark()  { noise(0.08, 0.4, 0, 600); tone(260, 0.1, 'square', 0.3, 0, -120); },
    pet()   { tone(880, 0.08, 'triangle', 0.4); tone(1175, 0.14, 'triangle', 0.4, 0.08); },
    gold()  { [1047, 1319, 1568, 2093].forEach((f, i) => tone(f, 0.12, 'square', 0.2, i * 0.06)); },
    error() { tone(160, 0.15, 'square', 0.25); tone(120, 0.2, 'square', 0.25, 0.1); },
    win()   { [523,659,784,1047,784,1047,1319].forEach((f, i) => tone(f, 0.16, 'square', 0.25, i * 0.12)); },
  };
  return api;
})();
