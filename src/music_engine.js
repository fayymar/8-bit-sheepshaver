  // ---- музыка: ambient / lo-fi, деревенская, 8 бит (генеративная, без файлов) ----
  // Медленный темп, мажорные септаккорды, мягкие импульсные тембры через фильтр и «реверб», тихий ритм, ветер, птицы, колокольчик овцы.
  // Прогрессия и мотив меняются каждые 8–32 тактов, поэтому один и тот же кусок не повторяется.
  let vMaster = 1, vMusic = 1, vSfx = 1;
  const MUSIC_VOL = 0.5, BPM = 74, STEP = 60 / BPM / 2, SWING = 0.16;     // шаг — восьмая нота
  let musicOn = true, bus = null, mStep = 0, mNext = 0, prog = 0, motif = [], deg = 4, lastBird = 0, lastBell = 0, windGain = null, nextCrack = 0;
  const CH = {   // аккорды: корень (MIDI) и ступени
    C: [48, [0, 4, 7, 11]], Am: [45, [0, 3, 7, 10]], F: [41, [0, 4, 7, 11]], G: [43, [0, 4, 7, 9]],
    Em: [52, [0, 3, 7, 10]], Dm: [50, [0, 3, 7, 10]], Cadd9: [48, [0, 4, 7, 14]],
  };
  const PROGS = [['C', 'Am', 'F', 'G'], ['F', 'Em', 'Am', 'G'], ['C', 'Em', 'F', 'Cadd9'], ['Am', 'F', 'C', 'G'], ['C', 'Dm', 'F', 'G']];
  const PENTA = [0, 2, 4, 7, 9];                       // мажорная пентатоника от до
  const scaleNote = d => 72 + 12 * Math.floor(d / 5) + PENTA[((d % 5) + 5) % 5];    // d=0 → до 5-й октавы
  const rnd = (a, b) => a + Math.random() * (b - a), pick = a => a[(Math.random() * a.length) | 0];
  const waves = {};
  function pulse(d) {                                   // импульсная волна со скважностью d
    if (waves[d]) return waves[d];
    const n = 32, re = new Float32Array(n), im = new Float32Array(n);
    for (let k = 1; k < n; k++) { re[k] = 2 * Math.sin(2 * Math.PI * k * d) / (Math.PI * k); im[k] = 2 * (1 - Math.cos(2 * Math.PI * k * d)) / (Math.PI * k); }
    return (waves[d] = ac.createPeriodicWave(re, im));
  }
  function applyVol() {          // громкости из настроек (0..1): общая, музыка, эффекты; mute и «музыка выкл» тоже учитываются
    if (!ac) return; const t = ac.currentTime;
    if (master) master.gain.setTargetAtTime(muted ? 0 : 0.5 * vMaster, t, 0.05);
    if (sfxGain) sfxGain.gain.setTargetAtTime(0.5 * vSfx, t, 0.05);
    if (musicGain) musicGain.gain.setTargetAtTime(musicOn ? MUSIC_VOL * vMusic : 0, t, 0.2);
  }
  function ensureBus() {
    if (bus) return;
    bus = ac.createGain(); bus.gain.value = 1;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600; lp.Q.value = 0.4;
    const dry = ac.createGain(), wet = ac.createGain(); dry.gain.value = 0.8; wet.gain.value = 0.35;
    const conv = ac.createConvolver(), len = Math.floor(ac.sampleRate * 1.8), ir = ac.createBuffer(2, len, ac.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
    conv.buffer = ir;
    bus.connect(lp); lp.connect(dry); lp.connect(conv); conv.connect(wet); dry.connect(musicGain); wet.connect(musicGain);
    applyVol();
    // ветер: шум через полосовой фильтр, громкость плавно гуляет
    const nl = ac.sampleRate * 2, nb = ac.createBuffer(1, nl, ac.sampleRate), nd = nb.getChannelData(0); for (let i = 0; i < nl; i++) nd[i] = Math.random() * 2 - 1;
    const ns = ac.createBufferSource(); ns.buffer = nb; ns.loop = true; const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 520; bp.Q.value = 0.7;
    windGain = ac.createGain(); windGain.gain.value = 0.02; ns.connect(bp); bp.connect(windGain); windGain.connect(bus); ns.start();
  }
  // нота: плавная атака, экспоненциальный спад; wave — 'triangle' | 'sine' | скважность импульса
  function note(freq, dur, wave, vol, when, attack = 0.015, detune = 0) {
    const t = ac.currentTime + Math.max(0, when), o = ac.createOscillator(), g = ac.createGain();
    if (typeof wave === 'number') o.setPeriodicWave(pulse(wave)); else o.type = wave;
    o.frequency.setValueAtTime(freq, t); if (detune) o.detune.value = detune;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g); g.connect(bus); o.start(t); o.stop(t + dur + 0.05);
  }
  function hiss(dur, vol, when, type, freq) {
    const t = ac.currentTime + Math.max(0, when), len = Math.floor(ac.sampleRate * dur), buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const s = ac.createBufferSource(); s.buffer = buf; const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; const g = ac.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur); s.connect(f); f.connect(g); g.connect(bus); s.start(t);
  }
  function newMotif() {                                 // 8 ступеней на такт (-1 пауза); часть нот мутирует при повторе
    const m = [];
    for (let i = 0; i < 8; i++) { if (i % 2 === 1 && Math.random() < 0.75) m.push(-1); else if (Math.random() < 0.3) m.push(-1); else { deg = Math.max(-2, Math.min(9, deg + pick([-2, -1, -1, 0, 1, 1, 2]))); m.push(deg); } }
    return m;
  }
  function schedule() {
    if (!ac) return; ensureBus(); if (!mNext) mNext = ac.currentTime + 0.2;
    while (mNext < ac.currentTime + 0.35) {
      const s = mStep, bar = Math.floor(s / 8), b = s % 8, w = mNext - ac.currentTime + (b % 2 ? STEP * SWING : 0), sec = Math.floor(bar / 8) % 4;
      if (b === 0 && bar % 16 === 0) { prog = (prog + 1 + ((Math.random() * (PROGS.length - 1)) | 0)) % PROGS.length; motif = newMotif(); }
      const [root, ivs] = CH[PROGS[prog][bar % 4]];
      if (b === 0) {
        // «подушка»: корень, терция, септима в октаву выше, медленная атака
        [0, 1, 3].forEach(k => note(midi(root + 12 + ivs[k]), STEP * 8.4, 'triangle', 0.11, w, 0.5));
        note(midi(root), STEP * 3.6, 'triangle', 0.36, w, 0.02);
      }
      if (b === 4) note(midi(root + (bar % 2 ? 7 : 0)), STEP * 2.6, 'triangle', 0.26, w, 0.02);
      if (sec >= 1 && [0, 3, 4, 7].includes(b) && Math.random() < 0.85) {          // арпеджио «музыкальной шкатулки»
        const k = [0, 2, 1, 3, 2, 1, 3, 2][b], oct = b > 3 ? 24 : 12;
        note(midi(root + ivs[k] + 36 + oct * 0), STEP * 1.9, 0.25, 0.07, w, 0.004);
      }
      if (sec >= 2) {                                                                // мелодия
        if (b === 0 && bar % 2 === 1) motif = motif.map(d => d >= 0 && Math.random() < 0.3 ? Math.max(-2, Math.min(9, d + pick([-1, 1, 2]))) : d);
        const d = motif[b];
        if (d >= 0) { const f = midi(scaleNote(d)); note(f, STEP * rnd(1.6, 3.2), 0.5, 0.075, w, 0.03); note(f * 1.004, STEP * 2, 'triangle', 0.05, w, 0.04); }
      }
      if (sec === 3 || (sec === 2 && bar % 8 >= 4)) {                                // тихий ритм
        if (b === 0 || b === 4) { const t = ac.currentTime + w, o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(115, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.16); g.gain.setValueAtTime(0.32, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2); o.connect(g); g.connect(bus); o.start(t); o.stop(t + 0.22); }
        if (b === 2 || b === 6) hiss(0.14, 0.09, w, 'bandpass', 1800);
        if (b % 2 === 1) hiss(0.03, 0.035, w, 'highpass', 7000);
      }
      // природа и шорохи пластинки
      const now = ac.currentTime;
      if (now - lastBird > rnd(9, 22) && b === 3) { lastBird = now; const f0 = rnd(2300, 3400); [0, 0.09, 0.2].forEach((dt, i) => { const t = now + w + dt, o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(f0 * (1 + i * 0.12), t); o.frequency.exponentialRampToValueAtTime(f0 * (1.35 + i * 0.1), t + 0.07); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.045, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.08); o.connect(g); g.connect(bus); o.start(t); o.stop(t + 0.1); }); }
      if (now - lastBell > rnd(16, 34) && b === 5) { lastBell = now; const f = pick([1175, 1319, 1568]); note(f, 1.3, 'sine', 0.05, w, 0.004); note(f * 1.5, 0.9, 'sine', 0.025, w + 0.12, 0.004); }
      if (windGain && b === 0 && bar % 2 === 0) windGain.gain.setTargetAtTime(rnd(0.012, 0.045), ac.currentTime, 2.5);
      if (now > nextCrack) { nextCrack = now + rnd(0.25, 1.4); hiss(0.012, 0.018, w + rnd(0, 0.2), 'highpass', 5000); }
      mNext += STEP; mStep++;
    }
  }

