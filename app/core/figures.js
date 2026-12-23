import { decibels } from './air.js';
import { highpass, lowpass } from './filters.js';

export const DENSITY = 680;

const amplitude = (pair) => Math.hypot(pair[0], pair[1]);
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);

export function curves(points, driver, { count = 1, watts = 1, hpf = 0, hpfSlope = '24', lpf = 0, lpfSlope = '24' } = {}) {
  const impedance = driver.impedance ?? 8;
  const one = Math.sqrt(impedance);
  const volts = Math.sqrt(watts * impedance);
  const rated = Math.sqrt(driver.power * impedance);
  const list = points.map((point) => {
    const filter = amplitude(highpass(point.frequency, hpf, hpfSlope)) * amplitude(lowpass(point.frequency, lpf, lpfSlope));
    const travel = amplitude(point.excursion) * Math.SQRT2 * 1000;
    const limit = Math.min(rated * filter, travel > 0 ? driver.xmax / travel : Infinity);
    return {
      frequency: point.frequency,
      level: point.spl + 20 * Math.log10(one),
      filtered: point.spl + 20 * Math.log10(one * filter),
      maximum: point.spl + 20 * Math.log10(limit),
      limited: limit < rated * filter * 0.999,
      excursion: travel * volts * filter,
      impedance: amplitude(point.impedance),
      phase: Math.atan2(point.pressure[1], point.pressure[0]),
      speed: point.speed * volts * filter * Math.SQRT2,
      volts: limit / Math.max(filter, 1e-6),
    };
  });
  for (let i = 0; i < list.length; i++) {
    const before = list[Math.max(0, i - 1)];
    const after = list[Math.min(list.length - 1, i + 1)];
    let turn = after.phase - before.phase;
    while (turn > Math.PI) turn -= 2 * Math.PI;
    while (turn < -Math.PI) turn += 2 * Math.PI;
    list[i].delay = (-turn / (2 * Math.PI * (after.frequency - before.frequency))) * 1000;
  }
  return list;
}

export function reading(list, frequency, key) {
  if (frequency <= list[0].frequency) return list[0][key];
  for (let i = 1; i < list.length; i++) {
    if (list[i].frequency < frequency) continue;
    const a = list[i - 1];
    const b = list[i];
    return a[key] + ((b[key] - a[key]) * Math.log(frequency / a.frequency)) / Math.log(b.frequency / a.frequency);
  }
  return list[list.length - 1][key];
}

export function summary(list) {
  const band = list.filter(({ frequency }) => frequency >= 50 && frequency <= 100);
  const sensitivity = 10 * Math.log10(mean(band.map(({ level }) => 10 ** (level / 10))));
  let low = null;
  const start = list.findIndex(({ frequency }) => frequency >= 80);
  for (let i = start; i > 0; i--) {
    if (list[i].level >= sensitivity - 3 && list[i - 1].level < sensitivity - 3) {
      const share = (sensitivity - 3 - list[i - 1].level) / (list[i].level - list[i - 1].level);
      low = list[i - 1].frequency * (list[i].frequency / list[i - 1].frequency) ** share;
      break;
    }
  }
  const usable = list.filter(({ frequency }) => frequency >= Math.max(45, low ?? 45) && frequency <= 100);
  return { low, sensitivity, maximum: 10 * Math.log10(mean(usable.map(({ maximum }) => 10 ** (maximum / 10)))) };
}

const CORNERS = [20, 22, 25, 28, 30, 32, 35, 38, 40, 42, 45, 48, 50, 55, 60];

export function advice(points, driver, low = 45) {
  const impedance = driver.impedance ?? 8;
  const rated = Math.sqrt(driver.power * impedance);
  const travel = points.filter(({ frequency }) => frequency < 200).map((point) => [point.frequency, amplitude(point.excursion) * Math.SQRT2 * 1000]);
  const options = CORNERS.filter((corner) => corner <= Math.max(25, low * 1.02)).map((corner) => {
    const worst = Math.max(...travel.map(([frequency, value]) => value * amplitude(highpass(frequency, corner, '24'))));
    return { hpf: corner, volts: Math.min(rated, driver.xmax / worst) };
  });
  const most = Math.max(...options.map(({ volts }) => volts));
  const choice = options.find(({ volts }) => volts >= most * 0.95);
  return { ...choice, watts: choice.volts ** 2 / impedance };
}

export const pressureLevel = (pascals) => decibels(pascals);

function valley(list, key, from, to) {
  for (let i = 1; i < list.length - 1; i++) {
    const { frequency } = list[i];
    if (frequency < from || frequency > to) continue;
    if (list[i][key] >= list[i - 1][key] || list[i][key] > list[i + 1][key]) continue;
    let top = list[i][key];
    for (let j = i + 1; j < list.length && list[j][key] >= top; j++) top = list[j][key];
    if (top < list[i][key] * 1.04) continue;
    const [a, b, c] = [i - 1, i, i + 1].map((k) => [Math.log(list[k].frequency), Math.log(list[k][key])]);
    const above = (b[0] - a[0]) ** 2 * (b[1] - c[1]) - (b[0] - c[0]) ** 2 * (b[1] - a[1]);
    const under = (b[0] - a[0]) * (b[1] - c[1]) - (b[0] - c[0]) * (b[1] - a[1]);
    return Math.exp(Math.abs(under) < 1e-12 ? b[0] : b[0] - (0.5 * above) / under);
  }
  return null;
}

export const tuningOf = (list) => valley(list, 'excursion', 16, 160);
export const dipOf = (list) => valley(list, 'impedance', 16, 160);

export function crestOf(list) {
  const low = list.filter(({ frequency }) => frequency < 160);
  return low.reduce((best, point) => (point.impedance > best.impedance ? point : best), low[0]).frequency;
}

export function extent(list, from, to) {
  const band = list.filter(({ frequency }) => frequency >= from && frequency <= to);
  const reference = 10 * Math.log10(mean(band.map(({ level }) => 10 ** (level / 10)))) - 3;
  const cross = (i, j) => list[i].frequency * (list[j].frequency / list[i].frequency) ** ((reference - list[i].level) / (list[j].level - list[i].level));
  let start = list.findIndex(({ frequency }) => frequency >= Math.sqrt(from * to));
  if (list[start].level < reference) start = list.indexOf(band.reduce((best, point) => (point.level > best.level ? point : best), band[0]));
  let low = null;
  let high = null;
  for (let i = start; i > 0; i--) if (list[i - 1].level < reference) {
    low = cross(i - 1, i);
    break;
  }
  for (let i = start; i < list.length - 1; i++) if (list[i + 1].level < reference) {
    high = cross(i, i + 1);
    break;
  }
  return { low, high };
}
