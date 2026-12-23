const RATE = 48000;

function noiseAt(seed) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) | 0;
    return state / 2147483648;
  };
}

const saturate = (value) => Math.tanh(value);

function kick() {
  const beat = (60 / 134) * RATE;
  const length = Math.round(beat * 32);
  const left = new Float32Array(length);
  const hiss = noiseAt(5);
  let low = 0;
  let rumble = 0;
  let hat = 0;
  let phase = 0;
  let drone = 0;
  for (let i = 0; i < length; i++) {
    const t = (i % beat) / RATE;
    const bar = Math.floor(i / (beat * 16));
    if (i % beat < 1) phase = 0;
    phase += (47 + 190 * Math.exp(-t * 34)) / RATE;
    const body = Math.sin(2 * Math.PI * phase) * Math.exp(-t * 6.2) * Math.min(1, t * 900);
    const click = hiss() * Math.exp(-t * 420) * 0.35;
    low += ((hiss() * 2.4) - low) * 0.006;
    const duck = Math.min(1, Math.max(0, t - 0.05) * 6);
    drone += (bar ? 41.2 : 46.2) / RATE;
    rumble += (low * 2.2 + Math.sin(2 * Math.PI * drone) * 0.55 - rumble) * 0.05;
    const off = ((i + beat / 2) % beat) / RATE;
    const white = hiss();
    hat += (white - hat) * 0.35;
    const cymbal = (white - hat) * Math.exp(-off * 24) * 0.16;
    left[i] = saturate(body * 1.25 + click + rumble * duck * 0.62) * 0.86 + cymbal;
  }
  return [left, left];
}

function dub() {
  const beat = (60 / 71) * RATE;
  const length = Math.round(beat * 16);
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  const hiss = noiseAt(17);
  const notes = [[0, 1.4, 41.2], [1.5, 0.45, 41.2], [2, 0.9, 49], [3, 0.9, 55], [4, 1.4, 36.7], [5.5, 0.45, 36.7], [6, 0.9, 43.65], [7, 0.45, 41.2], [7.5, 0.45, 38.9]];
  const phase = { low: 0 };
  let tone = 0;
  let hat = 0;
  for (let i = 0; i < length; i++) {
    const place = (i / beat) % 8;
    let bass = 0;
    for (const [start, size, pitch] of notes) {
      if (place < start || place > start + size) continue;
      const t = ((place - start) * beat) / RATE;
      const rest = ((start + size - place) * beat) / RATE;
      phase.low += pitch / RATE;
      const wave = Math.sin(2 * Math.PI * phase.low) + 0.3 * Math.sin(4 * Math.PI * phase.low) + 0.1 * Math.sin(6 * Math.PI * phase.low);
      bass = wave * Math.min(1, t * 70) * Math.min(1, rest * 40);
    }
    const third = place % 4;
    const snare = third >= 2 ? ((third - 2) * beat) / RATE : 9;
    const white = hiss();
    tone += (white - tone) * 0.4;
    hat += (white - hat) * 0.3;
    const drum = Math.sin(2 * Math.PI * (70 * snare + 6 * (1 - Math.exp(-snare * 30)))) * Math.exp(-snare * 11) * 0.7 + tone * Math.exp(-snare * 16) * 0.3;
    const eighth = (((place * 2) % 1) * beat) / 2 / RATE;
    const tick = (white - hat) * Math.exp(-eighth * 60) * 0.09;
    let skank = 0;
    if (place % 1 >= 0.5) {
      const t = (((place % 1) - 0.5) * beat) / RATE;
      const root = place < 4 ? 329.6 : 293.7;
      for (const ratio of [1, 1.1892, 1.4983]) skank += Math.sin(2 * Math.PI * root * ratio * t) + 0.35 * Math.sin(4 * Math.PI * root * ratio * t);
      skank *= Math.exp(-t * 15) * Math.min(1, t * 400) * 0.055;
    }
    const middle = saturate(bass * 0.78 + drum);
    left[i] = middle * 0.85 + tick + skank;
    right[i] = middle * 0.85 + tick * 0.7 + skank * 0.75;
  }
  return [left, right];
}

function glide() {
  const length = RATE * 24;
  const left = new Float32Array(length);
  let phase = 0;
  for (let i = 0; i < length; i++) {
    const t = i / length;
    phase += (20 * 10 ** t) / RATE;
    left[i] = Math.sin(2 * Math.PI * phase) * 0.9 * Math.min(1, i / 4800, (length - i) / 4800);
  }
  return [left, left];
}

function acid() {
  const beat = (60 / 172) * RATE;
  const length = Math.round(beat * 64);
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  const hiss = noiseAt(303);
  const pattern = [
    [0, 1, 0], [12, 0, 1], [0, 0, 0], [null], [0, 1, 0], [15, 0, 1], [12, 0, 0], [3, 1, 1],
    [0, 0, 0], [null], [0, 1, 1], [12, 0, 0], [10, 0, 1], [0, 1, 0], [15, 0, 0], [7, 1, 1],
  ];
  const step = beat / 4;
  const poles = [0, 0, 0, 0];
  let pitch = 110;
  let saw = 0;
  let phase = 0;
  let hat = 0;
  let snap = 0;
  let accent = 0;
  for (let i = 0; i < length; i++) {
    const t = (i % beat) / RATE;
    if (i % beat < 1) phase = 0;
    phase += (51 + 260 * Math.exp(-t * 42) + 60 * Math.exp(-t * 11)) / RATE;
    const kick = saturate(Math.sin(2 * Math.PI * phase) * 2.6 * Math.exp(-t * 5.5)) * Math.min(1, t * 1200);

    const index = Math.floor(i / step);
    const [note, strong, slide] = pattern[index % 16];
    const inside = (i - index * step) / RATE;
    const bar = i / (beat * 4);
    const shift = Math.floor(bar / 4) % 4 === 3 ? 3 : 0;
    const target = note === null ? pitch : 55 * 2 ** ((note + shift) / 12);
    pitch += (target - pitch) * (slide ? 0.0006 : 0.02);
    saw += pitch / RATE;
    saw -= Math.floor(saw);
    if (i % Math.round(step) === 0) accent = strong ? 1 : accent * 0.4;
    const open = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / length);
    const shut = Math.exp(-inside * (strong ? 13 : 20));
    const corner = Math.min(6500, 210 + 1500 * open + (900 + 3300 * open) * shut * (0.6 + 0.6 * accent));
    const gain = 1 - Math.exp((-2 * Math.PI * corner) / RATE);
    const voice = note === null ? 0 : Math.min(1, inside * 500) * Math.min(1, Math.max(0, (slide ? 1 : 0.62) * (step / RATE) - inside) * 260 + (slide ? 1 : 0));
    let signal = Math.tanh((2 * saw - 1) * 0.9 - poles[3] * 3.55);
    for (let p = 0; p < 4; p++) {
      poles[p] += (signal - poles[p]) * gain;
      signal = poles[p];
    }
    const duck = 0.45 + 0.55 * Math.min(1, t * 9);
    const line = Math.tanh(poles[3] * 3.4 * voice * (0.8 + 0.5 * accent)) * 0.34 * duck;

    const white = hiss();
    hat += (white - hat) * 0.4;
    const off = ((i + beat / 2) % beat) / RATE;
    const cymbal = (white - hat) * Math.exp(-off * 21) * 0.13;
    const tick = (white - hat) * Math.exp(-inside * 120) * 0.045;
    snap += (white - snap) * 0.55;
    const two = (i % (beat * 2) - beat) / RATE;
    const clap = two >= 0 ? snap * Math.exp(-two * 19) * 0.2 : 0;
    const middle = kick * 0.72 + line + clap;
    left[i] = saturate(middle + cymbal + tick * 0.6);
    right[i] = saturate(middle + cymbal * 0.7 + tick);
  }
  return [left, right];
}

const makers = { kick, acid, dub, glide };
export const LOOPS = [
  ['kick', 'Techno'],
  ['acid', 'Acid'],
  ['dub', 'Dub'],
  ['glide', 'Balayage'],
];

export function makeLoop(context, id) {
  const channels = makers[id]();
  const buffer = context.createBuffer(2, channels[0].length, RATE);
  channels.forEach((data, i) => buffer.copyToChannel(data, i));
  return buffer;
}
