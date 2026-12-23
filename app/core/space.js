import { C, RHO } from './air.js';

const NX = 28;
const NY = 34;
const RINGS = 40;
const TURNS = 72;

export function surroundings(geometry) {
  const { recess, height } = geometry;
  const reach = 1250;
  const top = height + 620;
  const front = { points: [], triangles: [], fade: [] };
  for (let i = 0; i < NX; i++) {
    const t = i / (NX - 1);
    const x = recess - reach * t ** 1.5;
    for (let j = 0; j < NY; j++) front.points.push(x, (top * j) / (NY - 1), 0);
  }
  for (let i = 0; i < NX - 1; i++) {
    for (let j = 0; j < NY - 1; j++) {
      const a = i * NY + j;
      front.triangles.push(a, a + 1, a + NY, a + 1, a + NY + 1, a + NY);
    }
  }
  const ground = { points: [], triangles: [], fade: [] };
  for (let i = 0; i < RINGS; i++) {
    const radius = 1 + 5200 * (i / (RINGS - 1)) ** 1.45;
    for (let j = 0; j < TURNS; j++) {
      const angle = (j / TURNS) * Math.PI * 2;
      ground.points.push(radius * Math.cos(angle), 0, radius * Math.sin(angle));
    }
  }
  for (let i = 0; i < RINGS - 1; i++) {
    for (let j = 0; j < TURNS; j++) {
      const a = i * TURNS + j;
      const b = i * TURNS + ((j + 1) % TURNS);
      ground.triangles.push(a, b, a + TURNS, b, b + TURNS, a + TURNS);
    }
  }
  return { front, ground };
}

export function patchesOf(state, result) {
  const { geometry, motor } = state;
  const patches = [];
  const across = 3;
  const lay = (x, y, area, flow) => {
    for (let i = 0; i < across; i++) {
      const z = ((i + 0.5) / across - 0.5) * geometry.width;
      patches.push({ x: x / 1000, y: y / 1000, z: z / 1000, area: area / across, flow: [flow[0] / across, flow[1] / across] });
    }
  };
  state.chambers.forEach((chamber, index) => {
    if (!chamber.z) return;
    const { real, imaginary } = result.fields[index];
    const size = chamber.z[0] ** 2 + chamber.z[1] ** 2;
    for (const [ya, yb, i, j] of chamber.lips) {
      const area = (Math.abs(ya - yb) * geometry.width) / 1e6;
      const pr = (real[i] + real[j]) / 2;
      const pi = (imaginary[i] + imaginary[j]) / 2;
      const flow = [((pr * chamber.z[0] + pi * chamber.z[1]) / size) * area, ((pi * chamber.z[0] - pr * chamber.z[1]) / size) * area];
      lay(geometry.recess, (ya + yb) / 2, area, flow);
    }
  });
  if (geometry.mount.outward) {
    const parts = 5;
    const [cx, cy] = geometry.mount.center;
    const radius = motor.radius * 1000;
    let total = 0;
    const shares = Array.from({ length: parts }, (_, i) => {
      const u = ((i + 0.5) / parts) * 2 - 1;
      const share = Math.sqrt(1 - u * u);
      total += share;
      return [u, share];
    });
    for (const [u, share] of shares) lay(Math.min(cx, geometry.recess), cy + u * radius, (motor.area * share) / total, [(result.cone[0] * share * (geometry.drivers ?? 1)) / total, (result.cone[1] * share * (geometry.drivers ?? 1)) / total]);
  }
  return patches;
}

export function radiated(patches, points, frequency, target, offset) {
  const omega = 2 * Math.PI * frequency;
  const k = omega / C;
  const scale = (omega * RHO) / (2 * Math.PI);
  for (let n = 0; n < points.length / 3; n++) {
    const x = points[3 * n] / 1000;
    const y = points[3 * n + 1] / 1000;
    const z = points[3 * n + 2] / 1000;
    let real = 0;
    let imaginary = 0;
    for (const patch of patches) {
      const distance = Math.sqrt((x - patch.x) ** 2 + (y - patch.y) ** 2 + (z - patch.z) ** 2 + 0.08 * patch.area);
      const c = Math.cos(k * distance) / distance;
      const s = Math.sin(k * distance) / distance;
      const [ur, ui] = patch.flow;
      real += -ui * c + ur * s;
      imaginary += ur * c + ui * s;
    }
    target[2 * (offset + n)] = real * scale;
    target[2 * (offset + n) + 1] = imaginary * scale;
  }
}
