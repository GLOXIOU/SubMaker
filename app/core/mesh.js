import Delaunator from '../lib/delaunator.js';
import Constrainautor from '../lib/constrainautor.js';

const SNAP = 0.4;
const EPSILON = 0.05;

export function insideQuad(quad, x, y, margin = 0) {
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = quad[i];
    const [bx, by] = quad[(i + 1) % 4];
    const dx = bx - ax;
    const dy = by - ay;
    const length = Math.hypot(dx, dy) || 1;
    if ((dx * (y - ay) - dy * (x - ax)) / length < margin) return false;
  }
  return true;
}

function crossing(a, b, c, d) {
  const rx = b[0] - a[0];
  const ry = b[1] - a[1];
  const sx = d[0] - c[0];
  const sy = d[1] - c[1];
  const cross = rx * sy - ry * sx;
  const qx = c[0] - a[0];
  const qy = c[1] - a[1];
  const lengthR = Math.hypot(rx, ry);
  const lengthS = Math.hypot(sx, sy);
  if (lengthR < 1e-9 || lengthS < 1e-9) return [];
  if (Math.abs(cross) < 1e-7 * lengthR * lengthS) {
    if (Math.abs(qx * ry - qy * rx) / lengthR > SNAP) return [];
    const along = (p) => ((p[0] - a[0]) * rx + (p[1] - a[1]) * ry) / (lengthR * lengthR);
    return [along(c), along(d)].filter((t) => t > 0 && t < 1);
  }
  const t = (qx * sy - qy * sx) / cross;
  const u = (qx * ry - qy * rx) / cross;
  const slackR = SNAP / lengthR;
  const slackS = SNAP / lengthS;
  if (t < -slackR || t > 1 + slackR || u < -slackS || u > 1 + slackS) return [];
  return [Math.min(1, Math.max(0, t))];
}

function distanceToSegment(x, y, s) {
  const t = Math.min(1, Math.max(0, ((x - s.ax) * s.dx + (y - s.ay) * s.dy) / s.square));
  return Math.hypot(x - s.ax - s.dx * t, y - s.ay - s.dy * t);
}

export function buildMesh({ width, height, left = 0, solids, marks = [], size = 30, fine = 20 }) {
  const rectangle = [
    [left, 0],
    [width, 0],
    [width, height],
    [left, height],
  ];
  const segments = [];
  solids.forEach((quad, owner) => {
    for (let i = 0; i < 4; i++) segments.push({ a: quad[i], b: quad[(i + 1) % 4], owner });
  });
  for (let i = 0; i < 4; i++) segments.push({ a: rectangle[i], b: rectangle[(i + 1) % 4], owner: -1 });

  const boxes = solids.map((quad) => [
    Math.min(...quad.map((p) => p[0])) - 1,
    Math.min(...quad.map((p) => p[1])) - 1,
    Math.max(...quad.map((p) => p[0])) + 1,
    Math.max(...quad.map((p) => p[1])) + 1,
  ]);
  const covered = (x, y, margin, except = -2) => {
    for (let i = 0; i < solids.length; i++) {
      if (i === except) continue;
      const box = boxes[i];
      if (x < box[0] || y < box[1] || x > box[2] || y > box[3]) continue;
      if (insideQuad(solids[i], x, y, margin)) return true;
    }
    return false;
  };

  const xs = [];
  const ys = [];
  const cells = new Map();
  const point = (x, y) => {
    const cx = Math.round(x / SNAP);
    const cy = Math.round(y / SNAP);
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        const found = cells.get((cx + i) * 1e6 + cy + j);
        if (found !== undefined && Math.hypot(xs[found] - x, ys[found] - y) < SNAP) return found;
      }
    }
    const index = xs.length;
    xs.push(x);
    ys.push(y);
    cells.set(cx * 1e6 + cy, index);
    return index;
  };

  const edges = new Map();
  const walls = [];
  const addEdge = (i, j) => {
    if (i === j) return;
    edges.set(i < j ? i * 1e5 + j : j * 1e5 + i, [i, j]);
  };

  for (const segment of segments) {
    const cuts = [0, 1];
    for (const other of segments) if (other !== segment) cuts.push(...crossing(segment.a, segment.b, other.a, other.b));
    const dx = segment.b[0] - segment.a[0];
    const dy = segment.b[1] - segment.a[1];
    const length = Math.hypot(dx, dy);
    if (length < SNAP) continue;
    for (const [mx, my] of marks) {
      const t = ((mx - segment.a[0]) * dx + (my - segment.a[1]) * dy) / (length * length);
      if (t > 0 && t < 1 && Math.hypot(segment.a[0] + dx * t - mx, segment.a[1] + dy * t - my) < SNAP) cuts.push(t);
    }
    cuts.sort((p, q) => p - q);
    let previous = 0;
    for (const cut of cuts) {
      if ((cut - previous) * length < SNAP) continue;
      const middle = (previous + cut) / 2;
      const mx = segment.a[0] + dx * middle;
      const my = segment.a[1] + dy * middle;
      const outside = mx < left - EPSILON || my < -EPSILON || mx > width + EPSILON || my > height + EPSILON;
      const hidden = segment.owner < 0 ? covered(mx, my, -EPSILON) : covered(mx, my, EPSILON, segment.owner);
      if (!outside && !hidden) {
        const span = (cut - previous) * length;
        const parts = Math.max(1, Math.ceil(span / (span < fine * 2.2 ? fine : size)));
        let last = point(segment.a[0] + dx * previous, segment.a[1] + dy * previous);
        for (let k = 1; k <= parts; k++) {
          const t = previous + ((cut - previous) * k) / parts;
          const next = point(segment.a[0] + dx * t, segment.a[1] + dy * t);
          addEdge(last, next);
          last = next;
        }
        const ax = segment.a[0] + dx * previous;
        const ay = segment.a[1] + dy * previous;
        const bx = segment.a[0] + dx * cut;
        const by = segment.a[1] + dy * cut;
        walls.push({ ax, ay, dx: bx - ax, dy: by - ay, square: (bx - ax) ** 2 + (by - ay) ** 2 || 1 });
      }
      previous = cut;
    }
  }

  const rowHeight = size * 0.866;
  const clearance = size * 0.62;
  for (let row = 0, y = rowHeight * 0.5; y < height; row++, y += rowHeight) {
    for (let x = left + (row % 2 ? size : size / 2); x < width; x += size) {
      if (covered(x, y, -clearance * 0.5)) continue;
      let free = true;
      for (let k = 0; k < walls.length && free; k++) if (distanceToSegment(x, y, walls[k]) < clearance) free = false;
      if (free) {
        xs.push(x);
        ys.push(y);
      }
    }
  }

  const count = xs.length;
  const coordinates = new Float64Array(count * 2);
  for (let i = 0; i < count; i++) {
    coordinates[2 * i] = xs[i];
    coordinates[2 * i + 1] = ys[i];
  }
  const delaunay = new Delaunator(coordinates);
  try {
    const constrained = new Constrainautor(delaunay);
    for (const edge of edges.values()) {
      try {
        constrained.constrainOne(edge[0], edge[1]);
      } catch {
        continue;
      }
    }
  } catch {
    return null;
  }

  const source = delaunay.triangles;
  const remap = new Int32Array(count).fill(-1);
  const triangles = [];
  const nodes = [];
  const use = (index) => {
    if (remap[index] < 0) {
      remap[index] = nodes.length / 2;
      nodes.push(xs[index], ys[index]);
    }
    return remap[index];
  };
  for (let t = 0; t < source.length; t += 3) {
    const i = source[t];
    const j = source[t + 1];
    const k = source[t + 2];
    const area = (xs[j] - xs[i]) * (ys[k] - ys[i]) - (xs[k] - xs[i]) * (ys[j] - ys[i]);
    if (Math.abs(area) < 0.5) continue;
    const cx = (xs[i] + xs[j] + xs[k]) / 3;
    const cy = (ys[i] + ys[j] + ys[k]) / 3;
    if (cx < left || cy < 0 || cx > width || cy > height || covered(cx, cy, 0)) continue;
    if (area > 0) triangles.push(use(i), use(j), use(k));
    else triangles.push(use(i), use(k), use(j));
  }
  return { nodes: Float64Array.from(nodes), triangles: Uint32Array.from(triangles) };
}

export function boundaryEdges(triangles) {
  const seen = new Map();
  for (let t = 0; t < triangles.length; t += 3) {
    for (let e = 0; e < 3; e++) {
      const i = triangles[t + e];
      const j = triangles[t + ((e + 1) % 3)];
      const key = i < j ? i * 1e5 + j : j * 1e5 + i;
      if (seen.has(key)) seen.delete(key);
      else seen.set(key, [i, j]);
    }
  }
  return [...seen.values()];
}
