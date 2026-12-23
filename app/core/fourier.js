const tables = new Map();

function tableFor(size) {
  if (tables.has(size)) return tables.get(size);
  const cosine = new Float64Array(size / 2);
  const sine = new Float64Array(size / 2);
  for (let i = 0; i < size / 2; i++) {
    cosine[i] = Math.cos((2 * Math.PI * i) / size);
    sine[i] = Math.sin((2 * Math.PI * i) / size);
  }
  const table = { cosine, sine };
  tables.set(size, table);
  return table;
}

export function transform(real, imaginary, inverse = false) {
  const size = real.length;
  const { cosine, sine } = tableFor(size);
  for (let i = 1, j = 0; i < size; i++) {
    let bit = size >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [real[i], real[j]] = [real[j], real[i]];
      [imaginary[i], imaginary[j]] = [imaginary[j], imaginary[i]];
    }
  }
  const sign = inverse ? 1 : -1;
  for (let span = 2; span <= size; span <<= 1) {
    const half = span >> 1;
    const stride = size / span;
    for (let start = 0; start < size; start += span) {
      for (let k = 0, t = 0; k < half; k++, t += stride) {
        const wr = cosine[t];
        const wi = sign * sine[t];
        const a = start + k;
        const b = a + half;
        const xr = real[b] * wr - imaginary[b] * wi;
        const xi = real[b] * wi + imaginary[b] * wr;
        real[b] = real[a] - xr;
        imaginary[b] = imaginary[a] - xi;
        real[a] += xr;
        imaginary[a] += xi;
      }
    }
  }
  if (inverse) {
    for (let i = 0; i < size; i++) {
      real[i] /= size;
      imaginary[i] /= size;
    }
  }
}

export function spectrumReader(frequencies, values) {
  const count = frequencies.length;
  const level = new Float64Array(count);
  const phase = new Float64Array(count);
  let turn = 0;
  for (let i = 0; i < count; i++) {
    level[i] = Math.log(Math.max(1e-12, Math.hypot(values[i][0], values[i][1])));
    const angle = Math.atan2(values[i][1], values[i][0]);
    if (i > 0) {
      const previous = phase[i - 1];
      while (angle + turn - previous > Math.PI) turn -= 2 * Math.PI;
      while (angle + turn - previous < -Math.PI) turn += 2 * Math.PI;
    }
    phase[i] = angle + turn;
  }
  const first = frequencies[0];
  const last = frequencies[count - 1];
  const lowSlope = (level[1] - level[0]) / Math.log(frequencies[1] / frequencies[0]);
  const highDelay = (phase[count - 1] - phase[count - 2]) / (frequencies[count - 1] - frequencies[count - 2]);
  let cursor = 0;
  return (frequency) => {
    let a;
    let b;
    if (frequency <= first) {
      if (frequency <= 0) return [0, 0];
      a = level[0] + Math.max(1, lowSlope) * Math.log(frequency / first);
      b = phase[0];
    } else if (frequency >= last) {
      a = level[count - 1] - 4 * Math.log(frequency / last);
      b = phase[count - 1] + highDelay * (frequency - last);
    } else {
      if (frequencies[cursor] > frequency) cursor = 0;
      while (frequencies[cursor + 1] < frequency) cursor++;
      const span = Math.log(frequency / frequencies[cursor]) / Math.log(frequencies[cursor + 1] / frequencies[cursor]);
      a = level[cursor] + (level[cursor + 1] - level[cursor]) * span;
      b = phase[cursor] + (phase[cursor + 1] - phase[cursor]) * span;
    }
    const size = Math.exp(a);
    return [size * Math.cos(b), size * Math.sin(b)];
  };
}

export function impulse(frequencies, values, { rate = 48000, size = 32768, top = 600 } = {}) {
  const read = spectrumReader(frequencies, values);
  const real = new Float64Array(size);
  const imaginary = new Float64Array(size);
  for (let i = 1; i < size / 2; i++) {
    const frequency = (i * rate) / size;
    if (frequency > top * 2) break;
    const [r, m] = read(frequency);
    const fade = frequency > top ? Math.cos(((frequency - top) / top) * (Math.PI / 2)) ** 2 : 1;
    real[i] = r * fade;
    imaginary[i] = m * fade;
    real[size - i] = real[i];
    imaginary[size - i] = -imaginary[i];
  }
  transform(real, imaginary, true);
  const lead = Math.round(rate * 0.004);
  const output = new Float32Array(size);
  const tail = Math.round(size * 0.12);
  for (let i = 0; i < size; i++) {
    const value = real[(i - lead + size) % size];
    const edge = i > size - tail ? Math.cos(((i - size + tail) / tail) * (Math.PI / 2)) ** 2 : 1;
    output[i] = value * edge;
  }
  return { samples: output, lead: lead / rate };
}

export function convolveTrack(track, rate, frequencies, values) {
  let size = 1;
  while (size < track.length + rate) size <<= 1;
  const read = spectrumReader(frequencies, values);
  const real = new Float64Array(size);
  const imaginary = new Float64Array(size);
  real.set(track);
  transform(real, imaginary);
  for (let i = 0; i <= size / 2; i++) {
    const [r, m] = i ? read((i * rate) / size) : [0, 0];
    const a = real[i] * r - imaginary[i] * m;
    const b = real[i] * m + imaginary[i] * r;
    real[i] = a;
    imaginary[i] = i === size / 2 ? 0 : b;
    if (i > 0 && i < size / 2) {
      real[size - i] = a;
      imaginary[size - i] = -b;
    }
  }
  transform(real, imaginary, true);
  return Float32Array.from(real.subarray(0, track.length));
}
