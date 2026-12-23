import { C, RHO, decibels, logSpace, piston } from './air.js';
import { boundaryEdges, buildMesh } from './mesh.js';
import { Field, regions } from './fem.js';
import { coneSource, profile, widthAt } from './cabinet.js';

const multiply = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const divide = (a, b) => {
  const size = b[0] * b[0] + b[1] * b[1];
  return [(a[0] * b[0] + a[1] * b[1]) / size, (a[1] * b[0] - a[0] * b[1]) / size];
};
const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const subtract = (a, b) => [a[0] - b[0], a[1] - b[1]];
const magnitude = (a) => Math.hypot(a[0], a[1]);

export function mechanics(driver) {
  const omega = 2 * Math.PI * driver.fs;
  const mass = driver.mms / 1000;
  const area = driver.sd / 1e4;
  const radius = Math.sqrt(area / Math.PI);
  return {
    area,
    radius,
    mass: mass - (8 / 3) * RHO * radius ** 3,
    compliance: 1 / (omega * omega * mass),
    resistance: (omega * mass) / driver.qms,
    force: driver.bl,
    re: driver.re,
    le: driver.le / 1000,
    nominal: driver.impedance ?? 8,
  };
}

export const damping = (frequency) => 0.012 + 0.08 * (frequency / 250) ** 2;

export const voltsFor = (driver, watts) => Math.sqrt(watts * (driver.impedance ?? 8));

function facing(mesh, edges, mount, half, side) {
  const { board, center } = mount;
  const list = [];
  for (const [i, j] of edges) {
    const points = [i, j].map((n) => {
      const dx = mesh.nodes[2 * n] - center[0];
      const dy = mesh.nodes[2 * n + 1] - center[1];
      return [dx * board.dir[0] + dy * board.dir[1], (dx * board.normal[0] + dy * board.normal[1]) * side - board.t / 2];
    });
    if (points.some((p) => Math.abs(p[1]) > 0.9 || Math.abs(p[0]) > half + 0.9)) continue;
    list.push({ i, j, from: points[0][0], to: points[1][0] });
  }
  return list;
}

const GAUSS = [
  [0.1127016654, 0.2777777778],
  [0.5, 0.4444444444],
  [0.8872983346, 0.2777777778],
];

const SAMPLES = [
  [2 / 3, 1 / 6, 1 / 6],
  [1 / 6, 2 / 3, 1 / 6],
  [1 / 6, 1 / 6, 2 / 3],
];

function normalise(load) {
  let sum = 0;
  for (const value of load.values()) sum += value;
  if (sum <= 0) return null;
  return [...load].filter(([, value]) => value > 0).map(([node, value]) => [node, value / sum]);
}

function faceLoad(faces, weight, load = new Map()) {
  for (const face of faces) {
    const length = Math.abs(face.to - face.from);
    for (const [t, part] of GAUSS) {
      const value = weight(face.from + (face.to - face.from) * t) * part * length;
      load.set(face.i, (load.get(face.i) ?? 0) + value * (1 - t));
      load.set(face.j, (load.get(face.j) ?? 0) + value * t);
    }
  }
  return load;
}

export function prepare(geometry, driver, { size = 30, fine = 20, count = 1, loss = damping } = {}) {
  const { mount } = geometry;
  if (!mount) return null;
  const motor = mechanics(driver);
  const half = motor.radius * 1000;
  const marks = [];
  for (const side of [-1, 1]) {
    for (const end of [-half, half]) {
      marks.push([
        mount.center[0] + mount.board.dir[0] * end + (mount.board.normal[0] * side * mount.board.t) / 2,
        mount.center[1] + mount.board.dir[1] * end + (mount.board.normal[1] * side * mount.board.t) / 2,
      ]);
    }
  }
  const mesh = buildMesh({
    width: geometry.depth,
    height: geometry.height,
    left: geometry.recess,
    solids: geometry.boards.map((board) => board.quad),
    marks,
    size,
    fine,
  });
  if (!mesh || !mesh.triangles.length) return null;

  const total = mesh.nodes.length / 2;
  const label = regions(total, mesh.triangles);
  const edges = boundaryEdges(mesh.triangles);
  const rearFaces = facing(mesh, edges, mount, half, mount.side);
  const frontFaces = mount.outward ? [] : facing(mesh, edges, mount, half, -mount.side);
  if (!rearFaces.length || (!mount.outward && !frontFaces.length)) return null;

  const rearLabel = label[rearFaces[0].i];
  const frontLabel = mount.outward ? -1 : label[frontFaces[0].i];
  const width = widthAt(geometry, driver);
  const source = coneSource(mount, driver);
  const { nodes: at } = mesh;

  const chambers = [];
  const local = new Int32Array(total).fill(-1);
  const relocate = (faces) => faces.map((face) => ({ ...face, i: local[face.i], j: local[face.j] }));
  const dead = [];
  let deadArea = 0;
  for (let t = 0; t < mesh.triangles.length; t += 3) {
    const owner = label[mesh.triangles[t]];
    if (owner !== rearLabel && owner !== frontLabel) {
      dead.push(mesh.triangles[t], mesh.triangles[t + 1], mesh.triangles[t + 2]);
      const [i, j, k] = [mesh.triangles[t], mesh.triangles[t + 1], mesh.triangles[t + 2]];
      deadArea +=
        ((mesh.nodes[2 * j] - mesh.nodes[2 * i]) * (mesh.nodes[2 * k + 1] - mesh.nodes[2 * i + 1]) -
          (mesh.nodes[2 * k] - mesh.nodes[2 * i]) * (mesh.nodes[2 * j + 1] - mesh.nodes[2 * i + 1])) /
        2;
    }
  }

  for (const owner of new Set([rearLabel, frontLabel].filter((value) => value >= 0))) {
    const nodes = [];
    const members = [];
    for (let n = 0; n < total; n++) {
      if (label[n] !== owner) continue;
      local[n] = members.length;
      members.push(n);
      nodes.push(mesh.nodes[2 * n], mesh.nodes[2 * n + 1]);
    }
    const triangles = [];
    const widths = [];
    const push = new Map();
    let volume = 0;
    for (let t = 0; t < mesh.triangles.length; t += 3) {
      const corners = [mesh.triangles[t], mesh.triangles[t + 1], mesh.triangles[t + 2]];
      const [i, j, k] = corners;
      if (label[i] !== owner) continue;
      const area = ((at[2 * j] - at[2 * i]) * (at[2 * k + 1] - at[2 * i + 1]) - (at[2 * k] - at[2 * i]) * (at[2 * j + 1] - at[2 * i + 1])) / 2;
      let mean = 0;
      for (const sample of SAMPLES) {
        const x = sample[0] * at[2 * i] + sample[1] * at[2 * j] + sample[2] * at[2 * k];
        const y = sample[0] * at[2 * i + 1] + sample[1] * at[2 * j + 1] + sample[2] * at[2 * k + 1];
        mean += width(x, y) / 3;
        if (owner !== rearLabel) continue;
        const strength = (source.volume(x, y) * area) / 3;
        if (strength > 0) corners.forEach((corner, c) => push.set(local[corner], (push.get(local[corner]) ?? 0) + strength * sample[c]));
      }
      triangles.push(local[i], local[j], local[k]);
      widths.push(mean);
      volume += mean * area;
    }
    const field = new Field(Float64Array.from(nodes), Uint32Array.from(triangles), widths);
    const mouth = new Map();
    const lips = [];
    let open = 0;
    for (const [i, j] of edges) {
      if (label[i] !== owner) continue;
      if (Math.abs(mesh.nodes[2 * i] - geometry.recess) > 0.5 || Math.abs(mesh.nodes[2 * j] - geometry.recess) > 0.5) continue;
      const w = width(geometry.recess + 1, (mesh.nodes[2 * i + 1] + mesh.nodes[2 * j + 1]) / 2);
      field.addEdge(local[i], local[j], w);
      const surface = (Math.abs(mesh.nodes[2 * i + 1] - mesh.nodes[2 * j + 1]) * w) / 1e6;
      open += surface;
      mouth.set(local[i], (mouth.get(local[i]) ?? 0) + surface / 2);
      mouth.set(local[j], (mouth.get(local[j]) ?? 0) + surface / 2);
      lips.push([mesh.nodes[2 * i + 1], mesh.nodes[2 * j + 1], local[i], local[j]]);
    }
    chambers.push({
      owner,
      field,
      members,
      mouth: [...mouth],
      lips,
      open,
      volume: volume / 1e6,
      front: owner === frontLabel ? normalise(faceLoad(relocate(frontFaces), (x) => Math.sqrt(Math.max(0, half * half - x * x)))) : null,
      rear: owner === rearLabel ? normalise(faceLoad(relocate(rearFaces), source.face, push)) : null,
      fr: new Float64Array(members.length),
      fi: new Float64Array(members.length),
      rr: new Float64Array(members.length),
      ri: new Float64Array(members.length),
    });
  }

  const body = profile(driver, false, 0);
  let frustum = 0;
  const steps = 20;
  const deep = driver.depth * 0.46;
  for (let i = 0; i < steps; i++) frustum += (Math.PI * body.radius(((i + 0.5) * deep) / steps) ** 2 * deep) / steps;
  const pocket = mount.outward ? 0 : (Math.PI * (driver.cutout / 2) ** 2 * mount.board.t + frustum * 0.85) / 1e9;

  return { geometry, driver, motor, mesh, chambers, pocket, count: count * (geometry.drivers ?? 1), loss, dead, deadArea };
}

const project = (load, real, imaginary) => {
  let r = 0;
  let i = 0;
  for (const [node, value] of load) {
    r += value * real[node];
    i += value * imaginary[node];
  }
  return [r, i];
};

export function respond(state, frequency, wantField = false) {
  const { motor, chambers, pocket, count, loss } = state;
  const omega = 2 * Math.PI * frequency;
  const k = omega / C;
  const k2 = k * k;
  const absorption = typeof loss === 'function' ? loss(frequency) : loss;
  let zff = [0, 0];
  let zfr = [0, 0];
  let zrf = [0, 0];
  let zrr = [0, 0];

  for (const chamber of chambers) {
    const { field } = chamber;
    let er = 0;
    let ei = 0;
    if (chamber.open > 0) {
      const ka = k * Math.sqrt((chamber.open * count) / Math.PI);
      const [r, x] = piston(ka);
      chamber.z = [RHO * C * r, RHO * C * x];
      [er, ei] = divide([0, omega * RHO], chamber.z);
    } else chamber.z = null;
    field.factor(-k2, k2 * absorption, er, ei);
    if (chamber.front) field.solve(chamber.front, 0, omega * RHO, chamber.fr, chamber.fi);
    if (chamber.rear) field.solve(chamber.rear, 0, omega * RHO, chamber.rr, chamber.ri);
    if (chamber.front) zff = project(chamber.front, chamber.fr, chamber.fi);
    if (chamber.rear) zrr = project(chamber.rear, chamber.rr, chamber.ri);
    if (chamber.front && chamber.rear) {
      zrf = project(chamber.rear, chamber.fr, chamber.fi);
      zfr = project(chamber.front, chamber.rr, chamber.ri);
    }
  }
  if (state.geometry.mount.outward) {
    const [r, x] = piston(k * Math.sqrt((motor.area * count) / Math.PI));
    zff = [(RHO * C * r) / motor.area, (RHO * C * x) / motor.area];
  }

  const area = motor.area;
  const leak = [0, (omega * pocket) / (RHO * C * C)];
  const share = add([1, 0], multiply(leak, zff));
  const frontPerVelocity = divide(multiply(subtract(zff, zfr), [area, 0]), share);
  const frontFlow = subtract([area, 0], multiply(leak, frontPerVelocity));
  const rearPerVelocity = subtract(multiply(zrf, frontFlow), multiply(zrr, [area, 0]));
  const airLoad = multiply([area, 0], subtract(frontPerVelocity, rearPerVelocity));
  const coil = [motor.re, omega * motor.le];
  const suspension = [motor.resistance, omega * motor.mass - 1 / (omega * motor.compliance)];
  const moving = add(add(suspension, airLoad), divide([motor.force * motor.force, 0], coil));
  const velocity = divide(divide([motor.force, 0], coil), moving);
  const current = divide(subtract([1, 0], multiply([motor.force, 0], velocity)), coil);
  const uf = multiply(frontFlow, velocity);
  const ur = multiply([-area, 0], velocity);

  let out = state.geometry.mount.outward ? uf.slice() : [0, 0];
  let speed = 0;
  let power = state.geometry.mount.outward ? magnitude(uf) ** 2 * zff[0] : 0;
  const flows = [];
  for (const chamber of chambers) {
    chamber.flow = [0, 0];
    if (!chamber.z) continue;
    let p = [0, 0];
    if (chamber.front) p = add(p, multiply(uf, project(chamber.mouth, chamber.fr, chamber.fi)));
    if (chamber.rear) p = add(p, multiply(ur, project(chamber.mouth, chamber.rr, chamber.ri)));
    const flow = divide(p, chamber.z);
    chamber.flow = flow;
    flows.push(flow);
    out = add(out, flow);
    speed = Math.max(speed, magnitude(flow) / chamber.open);
    power += (magnitude(flow) / chamber.open) ** 2 * chamber.z[0] * chamber.open;
  }
  const pressure = multiply([0, (omega * RHO * count) / (2 * Math.PI)], out);
  const result = {
    frequency,
    pressure,
    spl: decibels(magnitude(pressure)),
    power,
    excursion: divide(velocity, [0, omega]),
    impedance: divide([1, 0], current),
    speed,
    conePressure: Math.max(magnitude(multiply(frontPerVelocity, velocity)), magnitude(multiply(rearPerVelocity, velocity))),
  };
  if (wantField) {
    result.fields = chambers.map((chamber) => {
      const size = chamber.members.length;
      const real = new Float32Array(size);
      const imaginary = new Float32Array(size);
      for (let i = 0; i < size; i++) {
        let r = 0;
        let m = 0;
        if (chamber.front) {
          r += uf[0] * chamber.fr[i] - uf[1] * chamber.fi[i];
          m += uf[0] * chamber.fi[i] + uf[1] * chamber.fr[i];
        }
        if (chamber.rear) {
          r += ur[0] * chamber.rr[i] - ur[1] * chamber.ri[i];
          m += ur[0] * chamber.ri[i] + ur[1] * chamber.rr[i];
        }
        real[i] = r;
        imaginary[i] = m;
      }
      return { real, imaginary };
    });
    result.cone = uf;
  }
  return result;
}

export function sweep(state, { from = 20, to = 400, points = 120, frequencies = logSpace(from, to, points) } = {}) {
  return Array.from(frequencies, (frequency) => respond(state, frequency));
}
