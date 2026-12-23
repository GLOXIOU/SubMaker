import { logSpace } from './air.js';
import { clone, leastWidth, resolve, verify } from './cabinet.js';
import { prepare, respond } from './acoustics.js';

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const shift = (point, direction, distance) => [point[0] + direction[0] * distance, point[1] + direction[1] * distance];

function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function eigen(matrix, size) {
  const a = Float64Array.from(matrix);
  const v = new Float64Array(size * size);
  for (let i = 0; i < size; i++) v[i * size + i] = 1;
  for (let turn = 0; turn < 30; turn++) {
    let off = 0;
    for (let i = 0; i < size; i++) for (let j = 0; j < i; j++) off += a[i * size + j] ** 2;
    if (off < 1e-18) break;
    for (let p = 0; p < size; p++) {
      for (let q = p + 1; q < size; q++) {
        const apq = a[p * size + q];
        if (Math.abs(apq) < 1e-15) continue;
        const theta = (a[q * size + q] - a[p * size + p]) / (2 * apq);
        const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1);
        const s = t * c;
        for (let k = 0; k < size; k++) {
          const x = a[k * size + p];
          const y = a[k * size + q];
          a[k * size + p] = c * x - s * y;
          a[k * size + q] = s * x + c * y;
        }
        for (let k = 0; k < size; k++) {
          const x = a[p * size + k];
          const y = a[q * size + k];
          a[p * size + k] = c * x - s * y;
          a[q * size + k] = s * x + c * y;
          const vx = v[k * size + p];
          const vy = v[k * size + q];
          v[k * size + p] = c * vx - s * vy;
          v[k * size + q] = s * vx + c * vy;
        }
      }
    }
  }
  return { values: Float64Array.from({ length: size }, (_, i) => Math.sqrt(Math.max(1e-14, a[i * size + i]))), vectors: v };
}

export class Strategy {
  constructor(size, { sigma = 0.3, population, seed = 7 } = {}) {
    this.size = size;
    this.population = population ?? 6 + Math.floor(3 * Math.log(size));
    this.random = seeded(seed);
    const parents = Math.floor(this.population / 2);
    const raw = Array.from({ length: parents }, (_, i) => Math.log(parents + 0.5) - Math.log(i + 1));
    const total = raw.reduce((a, b) => a + b, 0);
    this.weights = raw.map((value) => value / total);
    this.effective = 1 / this.weights.reduce((sum, value) => sum + value * value, 0);
    this.cc = (4 + this.effective / size) / (size + 4 + (2 * this.effective) / size);
    this.cs = (this.effective + 2) / (size + this.effective + 5);
    this.c1 = 2 / ((size + 1.3) ** 2 + this.effective);
    this.cm = Math.min(1 - this.c1, (2 * (this.effective - 2 + 1 / this.effective)) / ((size + 2) ** 2 + this.effective));
    this.damping = 1 + 2 * Math.max(0, Math.sqrt((this.effective - 1) / (size + 1)) - 1) + this.cs;
    this.norm = Math.sqrt(size) * (1 - 1 / (4 * size) + 1 / (21 * size * size));
    this.mean = new Float64Array(size);
    this.sigma = sigma;
    this.pc = new Float64Array(size);
    this.ps = new Float64Array(size);
    this.covariance = new Float64Array(size * size);
    for (let i = 0; i < size; i++) this.covariance[i * size + i] = 1;
    this.generation = 0;
    this.update();
  }

  update() {
    const { values, vectors } = eigen(this.covariance, this.size);
    this.values = values;
    this.vectors = vectors;
  }

  normal() {
    const u = Math.max(1e-12, this.random());
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * this.random());
  }

  ask() {
    const { size, vectors, values, mean, sigma } = this;
    return Array.from({ length: this.population }, () => {
      const z = Float64Array.from({ length: size }, () => this.normal());
      const x = new Float64Array(size);
      for (let i = 0; i < size; i++) {
        let sum = 0;
        for (let j = 0; j < size; j++) sum += vectors[i * size + j] * values[j] * z[j];
        x[i] = mean[i] + sigma * sum;
      }
      return x;
    });
  }

  tell(candidates, costs) {
    const { size, weights, vectors, values } = this;
    const order = costs.map((cost, i) => [cost, i]).sort((a, b) => a[0] - b[0]).map(([, i]) => i);
    const previous = this.mean;
    const mean = new Float64Array(size);
    weights.forEach((weight, rank) => {
      const x = candidates[order[rank]];
      for (let i = 0; i < size; i++) mean[i] += weight * x[i];
    });
    const move = mean.map((value, i) => (value - previous[i]) / this.sigma);
    const rotated = new Float64Array(size);
    for (let j = 0; j < size; j++) {
      let sum = 0;
      for (let i = 0; i < size; i++) sum += vectors[i * size + j] * move[i];
      rotated[j] = sum / values[j];
    }
    const gain = Math.sqrt(this.cs * (2 - this.cs) * this.effective);
    let length = 0;
    for (let i = 0; i < size; i++) {
      let white = 0;
      for (let j = 0; j < size; j++) white += vectors[i * size + j] * rotated[j];
      this.ps[i] = (1 - this.cs) * this.ps[i] + gain * white;
      length += this.ps[i] ** 2;
    }
    length = Math.sqrt(length);
    this.generation++;
    const steady = length / Math.sqrt(1 - (1 - this.cs) ** (2 * this.generation)) / this.norm < 1.4 + 2 / (size + 1) ? 1 : 0;
    const pull = steady * Math.sqrt(this.cc * (2 - this.cc) * this.effective);
    for (let i = 0; i < size; i++) this.pc[i] = (1 - this.cc) * this.pc[i] + pull * move[i];
    const keep = 1 - this.c1 - this.cm + (1 - steady) * this.c1 * this.cc * (2 - this.cc);
    for (let i = 0; i < size; i++) {
      for (let j = 0; j <= i; j++) {
        let sum = keep * this.covariance[i * size + j] + this.c1 * this.pc[i] * this.pc[j];
        weights.forEach((weight, rank) => {
          const x = candidates[order[rank]];
          sum += (this.cm * weight * (x[i] - previous[i]) * (x[j] - previous[j])) / (this.sigma * this.sigma);
        });
        this.covariance[i * size + j] = sum;
        this.covariance[j * size + i] = sum;
      }
    }
    this.sigma *= Math.exp(Math.min(0.6, (this.cs / this.damping) * (length / this.norm - 1)));
    this.mean = mean;
    this.update();
    return order[0];
  }
}

export function freedom(cabinet, driver, limits) {
  const base = clone(cabinet);
  const geometry = resolve(base);
  const moves = [
    { kind: 'height', span: 60 },
    { kind: 'depth', span: 60 },
    { kind: 'width', span: 30 },
  ];
  const fixed = new Set();
  for (const source of base.boards) {
    const board = geometry.board(source.id);
    source.a = [...board.a];
    source.b = [...board.b];
    const upright = Math.abs(board.dir[0]) < 0.01;
    const level = Math.abs(board.dir[1]) < 0.01;
    const flush = upright && board.a[0] < board.t / 2 + base.recess + 1.5;
    if (flush) fixed.add(source.id);
    else if (upright || level) moves.push({ kind: 'slide', id: source.id, normal: board.normal, span: 40 });
    else moves.push({ kind: 'tilt', id: source.id, key: 'a', normal: board.normal, span: 40 }, { kind: 'tilt', id: source.id, key: 'b', normal: board.normal, span: 40 });
    if (!source.aOn && board.a[0] > 1.5) moves.push({ kind: 'reach', id: source.id, key: 'a', dir: board.dir.map((value) => -value), span: 40 });
    if (!source.bOn && board.b[0] > 1.5) moves.push({ kind: 'reach', id: source.id, key: 'b', dir: board.dir, span: 40 });
  }
  moves.push({ kind: 'driver', dir: geometry.mount.board.dir, span: 20 });
  const start = [...geometry.mount.center];

  const decode = (vector) => {
    const next = clone(base);
    const value = moves.map((move, i) => vector[i] * move.span);
    let excess = 0;
    const limit = (wanted, low, high) => {
      const kept = clamp(wanted, low, high);
      excess += Math.abs(wanted - kept);
      return kept;
    };
    next.height = limit(base.height + value[0], 250, limits.height);
    next.depth = limit(base.depth + value[1], 200, limits.depth);
    next.width = limit(base.width + value[2], leastWidth(base, driver) + 2, limits.width - 2 * base.thickness);
    const sx = next.depth / base.depth;
    const sy = next.height / base.height;
    for (const board of next.boards) {
      const flush = fixed.has(board.id);
      board.a = [flush ? board.a[0] : board.a[0] * sx, board.a[1] * sy];
      board.b = [flush ? board.b[0] : board.b[0] * sx, board.b[1] * sy];
    }
    const flush = fixed.has(base.driver.on);
    next.driver.at = [flush ? start[0] : start[0] * sx, start[1] * sy];
    const find = (id) => next.boards.find((board) => board.id === id);
    moves.forEach((move, i) => {
      const distance = value[i];
      if (move.kind === 'slide') {
        const board = find(move.id);
        board.a = shift(board.a, move.normal, distance);
        board.b = shift(board.b, move.normal, distance);
        if (next.driver.on === move.id) next.driver.at = shift(next.driver.at, move.normal, distance);
      } else if (move.kind === 'tilt') {
        const board = find(move.id);
        board[move.key] = shift(board[move.key], move.normal, distance);
      } else if (move.kind === 'reach') {
        const board = find(move.id);
        board[move.key] = shift(board[move.key], move.dir, distance);
      } else if (move.kind === 'driver') next.driver.at = shift(next.driver.at, move.dir, distance);
    });
    return { cabinet: next, excess };
  };
  return { count: moves.length, moves, decode };
}

const softMinimum = (values, sharpness) => {
  const low = Math.min(...values);
  return low - Math.log(values.reduce((sum, value) => sum + Math.exp(-sharpness * (value - low)), 0) / values.length) / sharpness;
};

export function judge(cabinet, driver, { from = 40, to = 105, count = 1, size = 44 } = {}) {
  const geometry = resolve(cabinet);
  const issues = verify(cabinet, driver, geometry);
  if (issues.length) return { cost: 1000 + issues.reduce((sum, issue) => sum + Math.min(400, issue.by) + 2, 0), issues };
  const state = prepare(geometry, driver, { size, fine: size * 0.68, count });
  if (!state) return { cost: 3000 };
  const volts = Math.sqrt(driver.impedance ?? 8);
  const rated = Math.sqrt(driver.power * (driver.impedance ?? 8));
  const levels = [];
  const peaks = [];
  let draught = 0;
  for (const frequency of logSpace(from, to, 13)) {
    const point = respond(state, frequency);
    const travel = Math.hypot(...point.excursion) * Math.SQRT2 * 1000;
    const most = Math.min(rated, driver.xmax / Math.max(travel, 1e-9));
    levels.push(point.spl + 20 * Math.log10(volts));
    peaks.push(point.spl + 20 * Math.log10(most));
    draught = Math.max(draught, point.speed * most * Math.SQRT2);
  }
  for (const frequency of [to * 1.12, to * 1.26]) levels.push(respond(state, frequency).spl + 20 * Math.log10(volts) + 3);
  const mean = levels.reduce((sum, value) => sum + value, 0) / levels.length;
  const ripple = Math.sqrt(levels.reduce((sum, value) => sum + (value - mean) ** 2, 0) / levels.length);
  const waste = (state.deadArea * cabinet.width) / 1e6;
  const score = 0.6 * softMinimum(levels, 0.5) + 0.4 * softMinimum(peaks, 0.35) - 0.35 * ripple - 0.12 * Math.max(0, draught - 24) - 0.05 * waste;
  return { cost: 300 - score, score, levels, peaks, ripple, draught };
}

export async function search({ cabinet, driver, limits, goal, evaluate, onProgress, stopped = () => false, generations = 160, seed = 7, population, sigma = 0.35 }) {
  const space = freedom(cabinet, driver, limits);
  const strategy = new Strategy(space.count, { sigma, seed, population });
  let best = null;
  let quiet = 0;
  for (let generation = 0; generation < generations && !stopped(); generation++) {
    const vectors = strategy.ask();
    const drafts = vectors.map((vector) => space.decode(vector));
    const costs = await evaluate(drafts.map((draft) => draft.cabinet), goal);
    const total = costs.map((cost, i) => cost + drafts[i].excess * 0.02);
    const leader = strategy.tell(vectors, total);
    if (!best || total[leader] < best.cost - 1e-4) {
      if (best && best.cost - total[leader] < 0.01) quiet++;
      else quiet = 0;
      best = { cost: total[leader], cabinet: drafts[leader].cabinet };
    } else quiet++;
    onProgress?.({ generation, generations, best, sigma: strategy.sigma });
    if (quiet > 28 || strategy.sigma < 0.004) break;
  }
  return best;
}
