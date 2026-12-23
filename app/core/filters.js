const SECTIONS = {
  12: [[2, Math.SQRT1_2]],
  18: [[1, 0], [2, 1]],
  24: [[2, 0.5411961], [2, 1.3065630]],
  LR24: [[2, Math.SQRT1_2], [2, Math.SQRT1_2]],
};

export const SLOPES = [
  ['12', '12 dB'],
  ['18', '18 dB'],
  ['24', '24 dB'],
];

export const sectionsOf = (slope) => SECTIONS[slope] ?? SECTIONS[24];

function section(order, q, ratio, high) {
  if (order === 1) {
    const size = 1 + ratio * ratio;
    return high ? [(ratio * ratio) / size, ratio / size] : [1 / size, -ratio / size];
  }
  const real = 1 - ratio * ratio;
  const imaginary = ratio / q;
  const size = real * real + imaginary * imaginary;
  const top = high ? -ratio * ratio : 1;
  return [(top * real) / size, (-top * imaginary) / size];
}

function chain(frequency, corner, slope, high) {
  let value = [1, 0];
  if (!corner) return value;
  for (const [order, q] of sectionsOf(slope)) {
    const h = section(order, q, frequency / corner, high);
    value = [value[0] * h[0] - value[1] * h[1], value[0] * h[1] + value[1] * h[0]];
  }
  return value;
}

export const highpass = (frequency, corner, slope) => chain(frequency, corner, slope, true);
export const lowpass = (frequency, corner, slope) => chain(frequency, corner, slope, false);
