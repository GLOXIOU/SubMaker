export const RHO = 1.205;
export const C = 344;
export const REFERENCE = 20e-6;

const polynomial = (x, coefficients) => coefficients.reduceRight((sum, value) => sum * x + value, 0);

export function j0(x) {
  const a = Math.abs(x);
  if (a < 8) {
    const y = x * x;
    const top = polynomial(y, [57568490574, -13362590354, 651619640.7, -11214424.18, 77392.33017, -184.9052456]);
    const low = polynomial(y, [57568490411, 1029532985, 9494680.718, 59272.64853, 267.8532712, 1]);
    return top / low;
  }
  const z = 8 / a;
  const y = z * z;
  const angle = a - 0.785398164;
  const p = polynomial(y, [1, -0.1098628627e-2, 0.2734510407e-4, -0.2073370639e-5, 0.2093887211e-6]);
  const q = polynomial(y, [-0.1562499995e-1, 0.1430488765e-3, -0.6911147651e-5, 0.7621095161e-6, -0.934935152e-7]);
  return Math.sqrt(0.636619772 / a) * (Math.cos(angle) * p - z * Math.sin(angle) * q);
}

export function j1(x) {
  const a = Math.abs(x);
  if (a < 8) {
    const y = x * x;
    const top = x * polynomial(y, [72362614232, -7895059235, 242396853.1, -2972611.439, 15704.4826, -30.16036606]);
    const low = polynomial(y, [144725228442, 2300535178, 18583304.74, 99447.43394, 376.9991397, 1]);
    return top / low;
  }
  const z = 8 / a;
  const y = z * z;
  const angle = a - 2.356194491;
  const p = polynomial(y, [1, 0.183105e-2, -0.3516396496e-4, 0.2457520174e-5, -0.240337019e-6]);
  const q = polynomial(y, [0.04687499995, -0.2002690873e-3, 0.8449199096e-5, -0.88228987e-6, 0.105787412e-6]);
  const value = Math.sqrt(0.636619772 / a) * (Math.cos(angle) * p - z * Math.sin(angle) * q);
  return x < 0 ? -value : value;
}

export function struve(x) {
  if (x < 1e-6) return (2 * x * x) / (3 * Math.PI);
  return 2 / Math.PI - j0(x) + ((16 / Math.PI - 5) * Math.sin(x)) / x + ((12 - 36 / Math.PI) * (1 - Math.cos(x))) / (x * x);
}

export function piston(ka) {
  const x = 2 * ka;
  if (x < 1e-4) return [(x * x) / 8, (4 * x) / (3 * Math.PI)];
  return [1 - (2 * j1(x)) / x, (2 * struve(x)) / x];
}

export const decibels = (pascals) => 20 * Math.log10(Math.max(pascals, 1e-12) / REFERENCE);

export function logSpace(from, to, count) {
  const step = Math.log(to / from) / (count - 1);
  return Float64Array.from({ length: count }, (_, i) => from * Math.exp(step * i));
}
