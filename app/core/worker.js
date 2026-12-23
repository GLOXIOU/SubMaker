import { logSpace } from './air.js';
import { resolve, verify } from './cabinet.js';
import { prepare, respond, sweep } from './acoustics.js';
import { patchesOf, radiated, surroundings } from './space.js';
import { convolveTrack } from './fourier.js';
import { judge } from './search.js';
import { draft, refine } from './design.js';

let current = null;

function layout(state) {
  const { mesh, chambers, geometry } = state;
  const inside = mesh.nodes.length / 2;
  const { front, ground } = surroundings(geometry);
  const middle = [geometry.recess, chambers.find((chamber) => chamber.open)?.lips.reduce((sum, lip, _, all) => sum + (lip[0] + lip[1]) / 2 / all.length, 0) ?? geometry.mount.center[1]];
  return { inside, front, ground, middle, total: inside + front.points.length / 3 + ground.points.length / 3 };
}

function fieldAt(state, plan, frequency, target = new Float32Array(plan.total * 2), offset = 0) {
  const result = respond(state, frequency, true);
  state.chambers.forEach((chamber, index) => {
    const { real, imaginary } = result.fields[index];
    chamber.members.forEach((node, i) => {
      target[2 * (offset + node)] = real[i];
      target[2 * (offset + node) + 1] = imaginary[i];
    });
  });
  const patches = patchesOf(state, result);
  const frontCount = plan.front.points.length / 3;
  radiated(patches, plan.front.points, frequency, target, offset + plan.inside);
  radiated(patches, plan.ground.points, frequency, target, offset + plan.inside + frontCount);
  return { target, excursion: result.excursion };
}

function strength(field, inside) {
  const sizes = [];
  for (let i = 0; i < inside; i++) {
    const value = Math.hypot(field[2 * i], field[2 * i + 1]);
    if (value > 0) sizes.push(value);
  }
  sizes.sort((a, b) => a - b);
  return sizes[Math.floor(sizes.length * 0.96)] || 1;
}

const lean = (point) => ({ ...point, fields: undefined, cone: undefined });

const tasks = {
  solve({ cabinet, driver, count, draft, frequency }) {
    const geometry = resolve(cabinet);
    const issues = verify(cabinet, driver, geometry);
    const state = prepare(geometry, driver, { size: draft ? 40 : 26, fine: draft ? 27 : 17, count });
    if (!state) return { issues, points: null };
    const plan = layout(state);
    const points = sweep(state, { from: 15, to: 500, points: draft ? 72 : 170 }).map(lean);
    const { target, excursion } = fieldAt(state, plan, frequency);
    current = { state, plan };
    const answer = {
      issues,
      points,
      draft,
      volumes: state.chambers.map(({ volume, open, front, rear }) => ({ volume: volume * geometry.drivers, open: open * geometry.drivers, front: !!front, rear: !!rear })),
      dead: state.deadArea,
      nodes: Float32Array.from(state.mesh.nodes),
      triangles: state.mesh.triangles,
      front: { points: Float32Array.from(plan.front.points), triangles: Uint32Array.from(plan.front.triangles) },
      ground: { points: Float32Array.from(plan.ground.points), triangles: Uint32Array.from(plan.ground.triangles) },
      middle: plan.middle,
      field: target,
      strength: strength(target, plan.inside),
      excursion,
    };
    return answer;
  },

  field({ frequency }) {
    if (!current) return null;
    const { target, excursion } = fieldAt(current.state, current.plan, frequency);
    return { field: target, strength: strength(target, current.plan.inside), excursion };
  },

  bands({ cabinet, driver, count, frequencies }) {
    const geometry = resolve(cabinet);
    const state = prepare(geometry, driver, { size: 30, fine: 20, count });
    if (!state) return null;
    const plan = layout(state);
    const stack = new Float32Array(plan.total * 2 * frequencies.length);
    const excursions = [];
    frequencies.forEach((frequency, index) => excursions.push(fieldAt(state, plan, frequency, stack, index * plan.total).excursion));
    return {
      nodes: Float32Array.from(state.mesh.nodes),
      triangles: state.mesh.triangles,
      front: { points: Float32Array.from(plan.front.points), triangles: Uint32Array.from(plan.front.triangles) },
      ground: { points: Float32Array.from(plan.ground.points), triangles: Uint32Array.from(plan.ground.triangles) },
      middle: plan.middle,
      field: stack,
      excursions,
    };
  },

  judge({ list, driver, goal }) {
    return list.map((cabinet) => judge(cabinet, driver, goal).cost);
  },

  drafts({ pairs, limits, wish }) {
    return pairs.map((pair) => draft({ ...pair, limits, wish }));
  },

  refine: (payload) => refine(payload),

  envelopes({ track, rate, frequencies, frames }) {
    const output = new Float32Array(frames * frequencies.length);
    const step = track.length / frames;
    frequencies.forEach((frequency, band) => {
      const spread = frequency * 0.16;
      const decay = Math.exp((-2 * Math.PI * spread) / rate);
      const turnReal = Math.cos((2 * Math.PI * frequency) / rate) * decay;
      const turnImaginary = Math.sin((2 * Math.PI * frequency) / rate) * decay;
      const gain = 2 * (1 - decay);
      let real = 0;
      let imaginary = 0;
      let frame = 0;
      let due = step;
      for (let i = 0; i < track.length; i++) {
        const next = real * turnReal - imaginary * turnImaginary + track[i] * gain;
        imaginary = real * turnImaginary + imaginary * turnReal;
        real = next;
        if (i + 1 >= due && frame < frames) {
          output[frame * frequencies.length + band] = Math.hypot(real, imaginary);
          frame++;
          due += step;
        }
      }
    });
    return output;
  },

  excursion({ track, rate, frequencies, values }) {
    return convolveTrack(track, rate, frequencies, values);
  },

  logs({ from, to, count }) {
    return logSpace(from, to, count);
  },
};

const buffersOf = (value, found = new Set()) => {
  if (ArrayBuffer.isView(value)) found.add(value.buffer);
  else if (value && typeof value === 'object') for (const item of Array.isArray(value) ? [] : Object.values(value)) buffersOf(item, found);
  return found;
};

self.onmessage = async ({ data: { id, task, payload } }) => {
  try {
    const answer = tasks[task](payload);
    const result = answer instanceof Promise ? await answer : answer;
    const shared = task === 'solve' || task === 'bands' ? [...buffersOf(result)].filter((buffer) => buffer !== current?.state.mesh.triangles.buffer) : [...buffersOf(result)];
    self.postMessage({ id, result }, shared);
  } catch (error) {
    self.postMessage({ id, error: String(error?.stack ?? error) });
  }
};
