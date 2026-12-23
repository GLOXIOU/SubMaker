import { logSpace } from './air.js';
import { leastWidth, resolve, settle, verify } from './cabinet.js';
import { prepare, respond, sweep } from './acoustics.js';
import { KINDS, build, setDrivers } from './templates.js';
import { freedom, search } from './search.js';
import { curves, extent, tuningOf } from './figures.js';

const energy = (values) => 10 * Math.log10(values.reduce((sum, value) => sum + 10 ** (value / 10), 0) / values.length);
const lowest = (values, sharpness) => {
  const low = Math.min(...values);
  return low - Math.log(values.reduce((sum, value) => sum + Math.exp(-sharpness * (value - low)), 0) / values.length) / sharpness;
};
const travelOf = (point) => Math.hypot(...point.excursion);
const PROBES = [0.72, 0.8, 0.88, 0.94, 1, 1.07, 1.15, 1.26, 1.4];

function drift(state, wanted) {
  const travels = PROBES.map((ratio) => travelOf(respond(state, wanted * ratio)));
  let best = -1;
  for (let i = 1; i < travels.length - 1; i++) if (travels[i] < travels[i - 1] && travels[i] <= travels[i + 1] && (best < 0 || Math.abs(i - 4) < Math.abs(best - 4))) best = i;
  if (best < 0) return 0.4;
  const [x0, x1, x2] = [best - 1, best, best + 1].map((i) => Math.log(PROBES[i]));
  const [y0, y1, y2] = [best - 1, best, best + 1].map((i) => Math.log(travels[i]));
  const top = (x1 - x0) ** 2 * (y1 - y2) - (x1 - x2) ** 2 * (y1 - y0);
  const under = (x1 - x0) * (y1 - y2) - (x1 - x2) * (y1 - y0);
  return Math.abs(under) < 1e-12 ? Math.abs(x1) : Math.abs(x1 - (0.5 * top) / under);
}

export function match(cabinet, driver, wish, size = 52) {
  const geometry = resolve(cabinet);
  const issues = verify(cabinet, driver, geometry);
  if (issues.length) return 1000 + issues.reduce((sum, issue) => sum + Math.min(400, issue.by) + 2, 0);
  const state = prepare(geometry, driver, { size, fine: size * 0.68, count: wish.count ?? 1 });
  if (!state) return 3000;
  const impedance = driver.impedance ?? 8;
  const one = 20 * Math.log10(Math.sqrt(impedance));
  const rated = Math.sqrt(driver.power * impedance);
  const levels = [];
  const peaks = [];
  let draught = 0;
  for (const frequency of logSpace(wish.from, wish.to, 12)) {
    const point = respond(state, frequency);
    const most = Math.min(rated, driver.xmax / Math.max(travelOf(point) * Math.SQRT2 * 1000, 1e-9));
    levels.push(point.spl + one);
    peaks.push(point.spl + 20 * Math.log10(most));
    draught = Math.max(draught, point.speed * most * Math.SQRT2);
  }
  const middle = energy(levels);
  const ripple = Math.sqrt(levels.reduce((sum, value) => sum + (value - middle) ** 2, 0) / levels.length);
  const holes = levels.reduce((sum, value) => sum + Math.max(0, middle - 2.6 - value), 0) / levels.length;
  const edges = Math.max(0, middle - 2.6 - levels[0]) + Math.max(0, middle - 2.6 - levels[levels.length - 1]);
  const loudest = energy(peaks);
  const volume = (cabinet.width * cabinet.height * cabinet.depth) / 1e6;
  let score = 0.35 * lowest(levels, 0.5) + 0.3 * (wish.level ? Math.min(loudest, wish.level + 1) : lowest(peaks, 0.35)) - 0.6 * ripple - 2.4 * holes - 1.6 * edges;
  score -= 0.12 * Math.max(0, draught - 24) + (0.05 * state.deadArea * cabinet.width) / 1e6 + 0.012 * volume;
  if (wish.level) score -= 1.3 * Math.max(0, wish.level - loudest);
  if (wish.fb) score -= 70 * Math.max(0, drift(state, wish.fb) - 0.012);
  return 300 - score;
}

export function report(cabinet, driver, wish) {
  const state = prepare(resolve(cabinet), driver, { size: 30, fine: 20, count: wish.count ?? 1 });
  if (!state) return null;
  const points = sweep(state, { from: 15, to: 400, points: 110 });
  const list = curves(points, driver, { count: wish.count ?? 1, watts: driver.power });
  const band = list.filter(({ frequency }) => frequency >= wish.from && frequency <= wish.to);
  return {
    ...extent(list, wish.from, wish.to),
    fb: tuningOf(list),
    level: energy(band.map(({ maximum }) => maximum)),
    sensitivity: energy(band.map(({ level }) => level)),
  };
}

export function draft({ kind, driver, limits, wish }) {
  const n = wish.drivers ?? 1;
  const base = setDrivers(build(kind, driver), driver, n);
  if (leastWidth(base, driver) + 2 + 2 * base.thickness > limits.width) return null;
  const space = freedom(base, driver, limits);
  let best = null;
  for (const [high, deep] of [[1, 1], [1.25, 1.1], [0.88, 0.92], [1.05, 1.3], [1.5, 1.2]]) {
    const vector = new Float64Array(space.count);
    vector[0] = (Math.min(limits.height, base.height * high) - base.height) / space.moves[0].span;
    vector[1] = (Math.min(limits.depth, base.depth * deep) - base.depth) / space.moves[1].span;
    vector[2] = Math.min(0, limits.width - 2 * base.thickness - base.width) / space.moves[2].span;
    const { cabinet } = space.decode(vector);
    const cost = match(cabinet, driver, wish, 62);
    if (!best || cost < best.cost) best = { kind, cost, cabinet };
  }
  return best;
}

export async function refine({ cabinet, driver, limits, wish, sigma, generations, seed }) {
  const best = await search({ cabinet, driver, limits, goal: wish, sigma, seed, generations, population: 14, evaluate: async (list, goal) => list.map((item) => match(item, driver, goal)) });
  const before = match(cabinet, driver, wish);
  const kept = best && best.cost < before ? best : { cabinet, cost: before };
  const neat = settle({ ...structuredClone(kept.cabinet), height: Math.round(kept.cabinet.height), depth: Math.round(kept.cabinet.depth), width: Math.round(kept.cabinet.width) });
  const sound = verify(neat, driver).length === 0;
  const chosen = sound ? neat : kept.cabinet;
  return { cabinet: chosen, cost: kept.cost, report: kept.cost < 1000 ? report(chosen, driver, wish) : null };
}

export const pairsOf = (drivers, wish) => {
  const kinds = wish.kind ? [wish.kind] : KINDS.map(({ id }) => id).filter((id) => id !== 'blank' && !(wish.fb && id === 'sealed'));
  return drivers.flatMap((driver) => kinds.map((kind) => ({ kind, driver })));
};

export function shortlist(drafts, size = 8) {
  const sorted = drafts.filter(Boolean).sort((a, b) => a.cost - b.cost);
  const kinds = new Set(sorted.map(({ kind }) => kind)).size;
  const drivers = new Set(sorted.map(({ driver }) => driver.id)).size;
  const chosen = [];
  const room = (key, value, most) => chosen.filter((item) => (key === 'kind' ? item.kind : item.driver.id) === value).length < most;
  for (const item of sorted) {
    if (chosen.length >= size) break;
    if (room('kind', item.kind, Math.max(2, Math.ceil(size / kinds))) && room('driver', item.driver.id, Math.max(2, Math.ceil(size / drivers)))) chosen.push(item);
  }
  return chosen;
}

export function verdict(result, wish) {
  const checks = {
    low: result.low !== null && result.low <= wish.from * 1.04,
    high: result.high === null || result.high >= wish.to * 0.96,
    level: !wish.level || result.level >= wish.level - 0.5,
    fb: !wish.fb || (result.fb !== null && Math.abs(Math.log(result.fb / wish.fb)) < 0.05),
  };
  return { ...checks, good: Object.values(checks).every(Boolean) };
}
