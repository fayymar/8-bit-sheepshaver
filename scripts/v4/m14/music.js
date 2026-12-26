// Спокойная музыка СТРИГАЛЬ V4. Собственное сочинение: ноты и инструменты заданы здесь, чужих записей и семплов нет.
// node scripts/v4/m14/music.js <файл.wav>; результат всегда одинаковый байт в байт.
const fs = require('fs');
const RATE = 24000, BPM = 66, BEAT = 60 / BPM, BARS = 32, TAIL = 5;
const LEN = Math.ceil((BARS * 4 * BEAT + TAIL) * RATE);
const L = new Float64Array(LEN), R = new Float64Array(LEN);
let seed = 20261226;
const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
const hz = n => 440 * 2 ** ((n - 69) / 12);

/** Щипок: струна Карплуса — Стронга, мягкая атака. Сглаживание укорачивает период на damp, длина струны целая, поэтому точная высота получается чтением с дробным шагом. */
function pluck(at, note, vol, pan, damp = 0.4) {
  const n = Math.round(RATE / hz(note)), buf = Array.from({ length: n }, () => rnd() * 2 - 1);
  for (let k = 0; k < 3; k++) for (let i = 0; i < n; i++) buf[i] = (buf[i] + buf[(i + 1) % n]) / 2;
  const start = Math.round(at * RATE), len = Math.min(LEN - start, RATE * 4), step = (n - damp) * hz(note) / RATE;
  const wave = new Float64Array(Math.ceil(len * step) + 2);
  for (let i = 0, p = 0; i < wave.length; i++, p = (p + 1) % n) { wave[i] = buf[p]; buf[p] = (buf[p] * (1 - damp) + buf[(p + 1) % n] * damp) * 0.9965; }
  for (let i = 0; i < len; i++) {
    const x = i * step, k = Math.floor(x), v = wave[k] + (wave[k + 1] - wave[k]) * (x - k);
    const s = v * vol * Math.min(1, i / 60) * Math.min(1, (len - i) / 2000);
    L[start + i] += s * (1 - pan); R[start + i] += s * pan;
  }
}
/** Тёплый тянущийся аккорд: синусы с лёгкой расстройкой. */
function pad(at, notes, dur, vol) {
  const start = Math.round(at * RATE), len = Math.min(LEN - start, Math.round((dur + 1.5) * RATE));
  for (const n of notes) for (const [cents, pan] of [[-4, 0.3], [4, 0.7]]) {
    const w = 2 * Math.PI * hz(n) * 2 ** (cents / 1200) / RATE;
    for (let i = 0; i < len; i++) {
      const t = i / RATE, env = Math.min(1, t / 1.4) * Math.min(1, (len / RATE - t) / 1.5);
      const s = (Math.sin(w * i) + 0.25 * Math.sin(2 * w * i) + 0.08 * Math.sin(3 * w * i)) * vol * env;
      L[start + i] += s * (1 - pan); R[start + i] += s * pan;
    }
  }
}
/** Флейта-окарина для мелодии. */
function flute(at, note, dur, vol) {
  const start = Math.round(at * RATE), len = Math.min(LEN - start, Math.round((dur + 0.25) * RATE));
  let phase = 0;
  for (let i = 0; i < len; i++) {
    const t = i / RATE, env = Math.min(1, t / 0.09) * Math.min(1, (len / RATE - t) / 0.25);
    phase += 2 * Math.PI * hz(note) * (1 + 0.0035 * Math.min(1, t / 0.5) * Math.sin(2 * Math.PI * 4.8 * t)) / RATE;
    const s = (Math.sin(phase) + 0.18 * Math.sin(2 * phase) + 0.05 * Math.sin(3 * phase) + (rnd() - 0.5) * 0.02) * vol * env;
    L[start + i] += s * 0.55; R[start + i] += s * 0.45;
  }
}

// соль мажор; восемь тактов гармонии, четыре круга с разной мелодией
const CHORDS = [[43, 59, 62, 67], [40, 59, 64, 67], [48, 60, 64, 67], [50, 57, 62, 66], [43, 59, 62, 67], [47, 59, 62, 66], [48, 60, 64, 69], [50, 57, 62, 66]];
// [доля от начала круга, нота, длительность в долях]
const A = [[0, 74, 1.5], [1.5, 71, .5], [2, 67, 2], [4, 71, 1], [5, 74, 1], [6, 76, 2], [8, 76, 1.5], [9.5, 74, .5], [10, 72, 1], [11, 71, 1], [12, 69, 3],
  [16, 74, 1.5], [17.5, 71, .5], [18, 67, 2], [20, 66, 1], [21, 69, 1], [22, 71, 2], [24, 72, 1], [25, 71, 1], [26, 69, 1], [27, 67, 1], [28, 69, 3]];
const B = [[2, 79, 1], [3, 78, 1], [4, 76, 3], [8, 72, 1], [9, 76, 1], [10, 79, 2], [12, 78, 1.5], [13.5, 76, .5], [14, 74, 2],
  [18, 71, 1], [19, 74, 1], [20, 78, 2], [22, 74, 2], [24, 76, 1.5], [25.5, 74, .5], [26, 72, 2], [28, 74, 1], [29, 72, 1], [30, 69, 2]];
const LEAD = [null, A, B, A];
for (let c = 0; c < 4; c++) {
  const base = c * 32 * BEAT;
  CHORDS.forEach((ch, bar) => {
    const at = base + bar * 4 * BEAT;
    pad(at, ch.slice(1), 4 * BEAT, c === 0 ? 0.020 : 0.026);
    pluck(at, ch[0], 0.30, 0.5, 0.5);
    if (c > 0) pluck(at + 2 * BEAT, ch[0] + 7, 0.18, 0.5, 0.5);
    const order = c === 2 ? [1, 3, 2, 3, 1, 3, 2, 3] : [1, 2, 3, 2, 1, 2, 3, 2];
    order.forEach((k, i) => { if (c === 0 && i % 2) return; pluck(at + i * BEAT / 2 + (rnd() - 0.5) * 0.012, ch[k], 0.15 * (i % 4 ? 0.8 : 1), 0.35 + 0.1 * k, 0.35); });
  });
  if (LEAD[c]) for (const [b, n, d] of LEAD[c]) flute(base + b * BEAT + 0.01, n, d * BEAT * 0.95, c === 2 ? 0.075 : 0.085);
}
// небольшая комната: четыре гребёнки на канал
for (const [ch, delays] of [[L, [1187, 1427, 1753, 1999]], [R, [1223, 1471, 1789, 2053]]]) {
  const wet = new Float64Array(LEN);
  for (const d of delays) { const b = new Float64Array(d); let low = 0; for (let i = 0, p = 0; i < LEN; i++, p = (p + 1) % d) { const v = b[p]; low = low * 0.45 + v * 0.55; b[p] = ch[i] + low * 0.78; wet[i] += v; } }
  for (let i = 0; i < LEN; i++) ch[i] += wet[i] * 0.09;
}
let peak = 0;
for (let i = 0; i < LEN; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
const out = Buffer.alloc(44 + LEN * 4);
out.write('RIFF', 0); out.writeUInt32LE(36 + LEN * 4, 4); out.write('WAVEfmt ', 8); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(2, 22);
out.writeUInt32LE(RATE, 24); out.writeUInt32LE(RATE * 4, 28); out.writeUInt16LE(4, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(LEN * 4, 40);
for (let i = 0; i < LEN; i++) {
  const fade = Math.min(1, (LEN - i) / (RATE * 2)) * 0.7 / peak * 32767;
  out.writeInt16LE(Math.round(L[i] * fade), 44 + i * 4); out.writeInt16LE(Math.round(R[i] * fade), 46 + i * 4);
}
fs.writeFileSync(process.argv[2], out);
let sum = 0; for (let i = 44; i < out.length; i += 2) sum += (out.readInt16LE(i) / 32768) ** 2;
console.log('seconds', (LEN / RATE).toFixed(1), 'bytes', out.length, 'rms dB', (10 * Math.log10(sum / ((out.length - 44) / 2))).toFixed(1));
