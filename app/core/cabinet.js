export const SHELL = ['top', 'bottom', 'back'];

const subtract = (a, b) => [a[0] - b[0], a[1] - b[1]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const along = (p, d, s) => [p[0] + d[0] * s, p[1] + d[1] * s];
export { along as along2 };

export const clone = (cabinet) => structuredClone(cabinet);
export const outerWidth = (cabinet) => cabinet.width + 2 * cabinet.thickness;
export const driversIn = (cabinet) => cabinet.driver?.n ?? 1;
export const leastWidth = (cabinet, driver) => driversIn(cabinet) * driver.outer + 2 + (driversIn(cabinet) - 1) * 6;
export const lanes = ({ width, drivers = 1 }) => Array.from({ length: drivers }, (_, i) => ((i + 0.5) / drivers - 0.5) * width);

function meet(p, d, q, e) {
  const cross = d[0] * e[1] - d[1] * e[0];
  if (Math.abs(cross) < 0.17) return null;
  return ((q[0] - p[0]) * e[1] - (q[1] - p[1]) * e[0]) / cross;
}

function orient(board) {
  const delta = subtract(board.b, board.a);
  board.length = Math.max(0.001, Math.hypot(delta[0], delta[1]));
  board.dir = [delta[0] / board.length, delta[1] / board.length];
  board.normal = [-board.dir[1], board.dir[0]];
  return board;
}

export function shellOf({ height: h, depth: d, thickness: t }) {
  return [
    { id: 'top', role: 'shell', t, a: [0, h - t / 2], b: [d, h - t / 2] },
    { id: 'bottom', role: 'shell', t, a: [0, t / 2], b: [d, t / 2] },
    { id: 'back', role: 'shell', t, a: [d - t / 2, t / 2], b: [d - t / 2, h - t / 2], aOn: 'bottom', bOn: 'top' },
  ];
}

function corner(board, parent, atEnd, sign) {
  const base = along(board.a, board.normal, (sign * board.t) / 2);
  const square = along(base, board.dir, atEnd ? board.length : 0);
  if (!parent) return square;
  const far = atEnd ? board.a : board.b;
  const side = Math.sign(dot(subtract(far, parent.a), parent.normal)) || 1;
  const s = meet(base, board.dir, along(parent.a, parent.normal, (side * parent.t) / 2), parent.dir);
  return s === null ? square : along(base, board.dir, s);
}

export function resolve(cabinet) {
  const boards = new Map();
  for (const board of shellOf(cabinet)) boards.set(board.id, orient(board));
  for (const source of cabinet.boards) {
    boards.set(source.id, orient({ id: source.id, role: 'inner', t: source.t ?? cabinet.thickness, a: [...source.a], b: [...source.b], aOn: source.aOn, bOn: source.bOn }));
  }
  const face = orient({ id: 'face', role: 'plane', t: 0, a: [0, 0], b: [0, cabinet.height] });
  const parentOf = (id) => (id === 'face' ? face : boards.get(id));
  const settled = new Map();
  for (const board of boards.values()) {
    const ends = { a: board.a, b: board.b };
    for (const key of ['a', 'b']) {
      const parent = parentOf(board[`${key}On`]);
      if (!parent) continue;
      const s = meet(board.a, board.dir, parent.a, parent.dir);
      if (s !== null) ends[key] = along(board.a, board.dir, s);
    }
    settled.set(board.id, ends);
  }
  for (const board of boards.values()) {
    Object.assign(board, settled.get(board.id));
    const { dir } = board;
    orient(board);
    board.reversed = dot(dir, board.dir) < 0;
  }
  for (const board of boards.values()) {
    const start = parentOf(board.aOn);
    const end = parentOf(board.bOn);
    board.quad = [corner(board, start, false, -1), corner(board, end, true, -1), corner(board, end, true, 1), corner(board, start, false, 1)];
  }

  const result = {
    width: cabinet.width,
    height: cabinet.height,
    depth: cabinet.depth,
    recess: cabinet.recess ?? 0,
    thickness: cabinet.thickness,
    drivers: driversIn(cabinet),
    boards: [...boards.values()],
    board: (id) => boards.get(id),
    braces: [],
  };
  const holder = cabinet.driver && boards.get(cabinet.driver.on);
  if (holder) {
    const at = dot(subtract(cabinet.driver.at, holder.a), holder.dir);
    const { side } = cabinet.driver;
    const mount = { board: holder, at, side, center: along(holder.a, holder.dir, at), axis: [holder.normal[0] * side, holder.normal[1] * side] };
    mount.outward = along(mount.center, mount.axis, -(holder.t / 2 + 6))[0] < result.recess;
    result.mount = mount;
  }
  if (Array.isArray(cabinet.braces)) result.braces = cabinet.braces;
  else if (cabinet.braces) result.braces = braceAll(result);
  return result;
}

export function profile(driver, flush, thickness) {
  const cone = driver.depth * 0.46;
  const plate = driver.depth * 0.55;
  const magnet = (driver.magnet ?? driver.cutout * 0.52) / 2;
  const coil = (driver.coil ?? 100) / 2;
  const rim = Math.sqrt((driver.sd * 100) / Math.PI);
  const shift = flush ? thickness : 0;
  const radius = (distance) => {
    const z = distance + shift;
    if (z < 0 || z > driver.depth) return 0;
    if (z < cone) return rim + ((coil - rim) * z) / cone;
    if (z < plate) return coil;
    return magnet;
  };
  return { radius, rim, coil, magnet, plate: plate - shift, cone: cone - shift, end: driver.depth - shift, shift };
}

const chord = (radius, lateral) => (radius > Math.abs(lateral) ? 2 * Math.sqrt(radius * radius - lateral * lateral) : 0);

export function coneSource(mount, driver) {
  const shape = profile(driver, mount.outward, mount.board.t);
  const step = 2;
  const volume = (x, y) => {
    const delta = [x - mount.center[0], y - mount.center[1]];
    const deep = dot(delta, mount.axis) - mount.board.t / 2;
    if (deep <= 0 || deep >= shape.cone) return 0;
    const lateral = dot(delta, mount.board.dir);
    const near = Math.max(0, deep - step);
    const far = Math.min(shape.cone - 1e-6, deep + step);
    return Math.max(0, (chord(shape.radius(near), lateral) - chord(shape.radius(far), lateral)) / (far - near));
  };
  const face = (lateral) => Math.max(0, chord(shape.rim, lateral) - chord(shape.radius(0), lateral));
  return { volume, face };
}

export function insidePolygon(points, x, y) {
  let within = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, ay] = points[i];
    const [bx, by] = points[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) within = !within;
  }
  return within;
}

export function widthAt(geometry, driver) {
  const { mount, braces, drivers = 1 } = geometry;
  const width = geometry.width / drivers;
  const body = mount ? profile(driver, mount.outward, mount.board.t) : null;
  return (x, y) => {
    let free = width;
    if (mount) {
      const delta = [x - mount.center[0], y - mount.center[1]];
      const deep = dot(delta, mount.axis) - mount.board.t / 2;
      if (deep > 0 && deep < driver.depth) free -= Math.min(width * 0.9, chord(body.radius(deep), dot(delta, mount.board.dir)));
    }
    for (const brace of braces) if (insidePolygon(brace.points, x, y)) free -= ((brace.t ?? geometry.thickness) * (brace.count ?? 1)) / drivers;
    return Math.max(width * 0.1, free);
  };
}

export function polygonArea(points) {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const [ax, ay] = points[i];
    const [bx, by] = points[(i + 1) % points.length];
    sum += ax * by - bx * ay;
  }
  return Math.abs(sum) / 2;
}

export function separation(p, q) {
  let best = -Infinity;
  for (const [first, second] of [
    [p, q],
    [q, p],
  ]) {
    for (let i = 0; i < first.length; i++) {
      const a = first[i];
      const b = first[(i + 1) % first.length];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length < 1e-6) continue;
      let nx = (b[1] - a[1]) / length;
      let ny = (a[0] - b[0]) / length;
      const inner = first.reduce((sum, point) => sum + (point[0] - a[0]) * nx + (point[1] - a[1]) * ny, 0);
      if (inner > 0) {
        nx = -nx;
        ny = -ny;
      }
      const gap = Math.min(...second.map((point) => (point[0] - a[0]) * nx + (point[1] - a[1]) * ny));
      if (gap > best) best = gap;
    }
  }
  return best;
}

export function driverShapes(geometry, driver) {
  const { mount } = geometry;
  if (!mount) return [];
  const body = profile(driver, mount.outward, mount.board.t);
  const { center, axis, board } = mount;
  const box = (from, to, half, half2 = half) =>
    [
      [from, -half],
      [to, -half2],
      [to, half2],
      [from, half],
    ].map(([deep, lateral]) => along(along(center, axis, board.t / 2 + deep), board.dir, lateral));
  const start = 1;
  return [
    { part: 'basket', points: box(start, body.plate, mount.outward ? driver.cutout / 2 : driver.outer / 2, body.magnet) },
    { part: 'magnet', points: box(body.plate, body.end, body.magnet) },
  ];
}

const GAP = 24;
const VENT = 26;

export function verify(cabinet, driver, geometry = resolve(cabinet)) {
  const issues = [];
  const { boards, mount } = geometry;
  const list = boards.filter((board) => board.role === 'inner');
  for (const board of list) {
    if (board.reversed || board.length < 25) issues.push({ kind: 'short', id: board.id, by: 30 });
    for (const [x, y] of board.quad) {
      const over = Math.max(-x - 0.5, x - geometry.depth, -y, y - geometry.height);
      if (over > 0.5) issues.push({ kind: 'outside', id: board.id, by: over });
    }
    for (const key of ['a', 'b']) {
      const parent = geometry.board(board[`${key}On`]);
      if (!parent) continue;
      const s = dot(subtract(board[key], parent.a), parent.dir);
      const slack = board.t;
      const miss = Math.max(-s - slack, s - parent.length - slack);
      if (miss > 0) issues.push({ kind: 'loose', id: board.id, by: miss });
    }
  }
  const related = (p, q) => p.aOn === q.id || p.bOn === q.id || q.aOn === p.id || q.bOn === p.id;
  for (let i = 0; i < boards.length; i++) {
    for (let j = i + 1; j < boards.length; j++) {
      const p = boards[i];
      const q = boards[j];
      if (p.role === 'shell' && q.role === 'shell') continue;
      if (related(p, q)) continue;
      const shared = (one, two) => [one.aOn, one.bOn].filter((id) => id && id !== 'face').some((id) => id === two.aOn || id === two.bOn);
      const gap = separation(p.quad, q.quad);
      const least = shared(p, q) ? Math.min(GAP, 0.5) : GAP;
      const flushFront = Math.max(...p.quad.map((v) => v[0])) < 40 && Math.max(...q.quad.map((v) => v[0])) < 40;
      if (gap < (flushFront ? 0 : least)) issues.push({ kind: 'close', id: p.role === 'inner' ? p.id : q.id, other: q.id, by: least - gap });
    }
  }
  if (mount && driver) {
    const half = driver.outer / 2;
    const free = [mount.at - half, mount.board.length - mount.at - half];
    for (const [index, key] of [
      [0, 'aOn'],
      [1, 'bOn'],
    ]) {
      const joined = mount.board[key] && mount.board[key] !== 'face';
      const need = joined ? geometry.thickness / 2 + 4 - (driver.outer - driver.cutout) / 2 : 4;
      if (free[index] < need) issues.push({ kind: 'driver', id: mount.board.id, by: need - free[index] });
    }
    const least = leastWidth(cabinet, driver);
    if (cabinet.width < least) issues.push({ kind: 'width', by: least - cabinet.width });
    for (const shape of driverShapes(geometry, driver)) {
      for (const board of boards) {
        if (board === mount.board) continue;
        const attached = board.aOn === mount.board.id || board.bOn === mount.board.id || mount.board.aOn === board.id || mount.board.bOn === board.id;
        const least = shape.part === 'magnet' ? VENT : attached ? 0.9 : 8;
        const gap = separation(shape.points, board.quad);
        if (gap < least) issues.push({ kind: 'driver', id: board.id, by: least - gap });
      }
      const front = Math.min(...shape.points.map((point) => point[0]));
      if (front < geometry.recess + 2) issues.push({ kind: 'driver', id: 'front', by: geometry.recess + 2 - front });
    }
  }
  return issues;
}

export function rayTo(geometry, origin, direction, except) {
  let best = null;
  for (const board of geometry.boards) {
    if (board.id === except) continue;
    for (let i = 0; i < 4; i++) {
      const p = board.quad[i];
      const q = board.quad[(i + 1) % 4];
      const e = subtract(q, p);
      const cross = direction[0] * e[1] - direction[1] * e[0];
      if (Math.abs(cross) < 1e-9) continue;
      const w = subtract(p, origin);
      const s = (w[0] * e[1] - w[1] * e[0]) / cross;
      const u = (w[0] * direction[1] - w[1] * direction[0]) / cross;
      if (s > 0.01 && u >= 0 && u <= 1 && (!best || s < best.distance)) best = { distance: s, board };
    }
  }
  return best;
}

export function braceAll(geometry) {
  const { mount } = geometry;
  const braces = [];
  const taken = new Set();
  const blocked = mount ? [mount.board.id] : [];
  for (const board of geometry.boards) {
    if (blocked.includes(board.id)) continue;
    for (const side of [-1, 1]) {
      const normal = [board.normal[0] * side, board.normal[1] * side];
      let run = null;
      const runs = [];
      const samples = Math.max(2, Math.floor(board.length / 12));
      for (let i = 0; i <= samples; i++) {
        const s = (board.length * i) / samples;
        const start = along(along(board.a, board.dir, s), normal, board.t / 2 + 0.05);
        const hit = start[0] > geometry.recess && start[0] < geometry.depth ? rayTo(geometry, start, normal, board.id) : null;
        const parallel = hit && Math.abs(dot(hit.board.dir, board.dir)) > 0.94 && hit.distance > 40 && hit.distance < 300 && !blocked.includes(hit.board.id);
        if (parallel && run && run.other === hit.board) run.to = s;
        else {
          if (run) runs.push(run);
          run = parallel ? { other: hit.board, from: s, to: s } : null;
        }
      }
      if (run) runs.push(run);
      for (const { other, from, to } of runs) {
        const key = [board.id, other.id].sort().join('|');
        if (to - from < 260 || taken.has(key)) continue;
        taken.add(key);
        const half = Math.min(90, (to - from) * 0.28);
        const middle = (from + to) / 2;
        const points = [];
        for (const s of [middle - half, middle + half]) {
          const start = along(along(board.a, board.dir, s), normal, board.t / 2);
          const hit = rayTo(geometry, along(start, normal, 0.05), normal, board.id);
          points.push([start, along(start, normal, (hit?.distance ?? 0) + 0.05)]);
        }
        braces.push({ points: [points[0][0], points[1][0], points[1][1], points[0][1]], t: geometry.thickness, between: [board.id, other.id] });
      }
    }
  }
  return braces;
}

export function shiftBoard(cabinet, id, distance) {
  const board = cabinet.boards.find((item) => item.id === id);
  const before = resolve(cabinet);
  const geometry = before.board(id);
  const corners = [];
  for (const key of ['a', 'b']) {
    const parent = before.board(board[`${key}On`]);
    if (parent?.role !== 'inner') continue;
    for (const end of ['a', 'b']) {
      const rest = subtract(parent[end], geometry[key]);
      if (!parent[`${end}On`] && Math.hypot(...rest) < parent.t * 1.2) corners.push({ key, end, parent: parent.id, rest });
    }
  }
  for (const key of ['a', 'b']) board[key] = along(geometry[key], geometry.normal, distance);
  if (cabinet.driver?.on === id) cabinet.driver.at = along(cabinet.driver.at, geometry.normal, distance);
  if (corners.length) {
    const after = resolve(cabinet).board(id);
    for (const { key, end, parent, rest } of corners) cabinet.boards.find((item) => item.id === parent)[end] = [after[key][0] + rest[0], after[key][1] + rest[1]];
  }
  return cabinet;
}

export function moveEnd(cabinet, id, key, point) {
  const board = cabinet.boards.find((item) => item.id === id);
  const geometry = resolve(cabinet).board(id);
  const other = key === 'a' ? 'b' : 'a';
  board[other] = [...geometry[other]];
  board[key] = [...point];
  return cabinet;
}

export function settle(cabinet) {
  const geometry = resolve(cabinet);
  for (const board of cabinet.boards) {
    const { a, b } = geometry.board(board.id);
    board.a = a.map((value) => Math.round(value * 10) / 10);
    board.b = b.map((value) => Math.round(value * 10) / 10);
  }
  if (geometry.mount) cabinet.driver.at = geometry.mount.center.map((value) => Math.round(value * 10) / 10);
  return cabinet;
}
