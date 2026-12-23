import { DENSITY } from './figures.js';
import { lanes, outerWidth, polygonArea, resolve } from './cabinet.js';

export const SHEETS = [
  { id: '2500', name: '2500 × 1250', length: 2500, width: 1250 },
  { id: '1525', name: '1525 × 1525', length: 1525, width: 1525 },
  { id: '3050', name: '3050 × 1525', length: 3050, width: 1525 },
];

const KERF = 4;
const TRIM = 8;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const round = (value, unit = 0.5) => Math.round(value / unit) * unit;

function bevel(board, atEnd) {
  const [low, high] = atEnd ? [board.quad[1], board.quad[2]] : [board.quad[0], board.quad[3]];
  const edge = [high[0] - low[0], high[1] - low[1]];
  const angle = (Math.atan2(dot(edge, board.dir), dot(edge, board.normal)) * 180) / Math.PI;
  return Math.abs(angle) < 0.25 ? 0 : Math.round(angle * 10) / 10;
}

const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const letter = (index) => (index < letters.length ? letters[index] : `${letters[Math.floor(index / letters.length) - 1]}${letters[index % letters.length]}`);

export function partsOf(cabinet, driver, geometry = resolve(cabinet)) {
  const parts = [];
  parts.push({
    key: 'side',
    members: ['side:left', 'side:right'],
    count: 2,
    length: geometry.depth,
    width: geometry.height,
    t: cabinet.thickness,
    bevels: [0, 0],
    holes: [],
    role: 'side',
  });
  for (const board of geometry.boards) {
    const spans = board.quad.map((corner) => dot([corner[0] - board.a[0], corner[1] - board.a[1]], board.dir));
    const start = Math.min(...spans);
    const length = round(Math.max(...spans) - start);
    const part = {
      key: board.id,
      members: [board.id],
      count: 1,
      length,
      width: round(geometry.width),
      t: board.t,
      bevels: [bevel(board, false), bevel(board, true)],
      role: board.role,
      start,
      holes: [],
    };
    if (geometry.mount?.board === board) {
      const near = geometry.mount.outward ? 0 : 1;
      part.holes = lanes(geometry).map((z) => ({ x: geometry.mount.at - start, y: geometry.width / 2 + z, diameter: driver.cutout, bolts: driver.bolts, face: near }));
    }
    const twin = part.holes.length ? null : parts.find((other) => !other.holes.length && other.role !== 'side' && other.t === part.t && Math.abs(other.length - part.length) < 0.6 && other.width === part.width && other.bevels.every((value, i) => Math.abs(value - part.bevels[i]) < 0.2));
    if (twin) {
      twin.members.push(board.id);
      twin.count++;
    } else parts.push(part);
  }
  geometry.braces.forEach((brace, index) => {
    const points = brace.points;
    const longest = [0, 1, 2, 3].map((i) => ({ i, length: Math.hypot(points[(i + 1) % 4][0] - points[i][0], points[(i + 1) % 4][1] - points[i][1]) })).sort((a, b) => b.length - a.length)[0].i;
    const origin = points[longest];
    const next = points[(longest + 1) % 4];
    const size = Math.hypot(next[0] - origin[0], next[1] - origin[1]);
    const axis = [(next[0] - origin[0]) / size, (next[1] - origin[1]) / size];
    const side = [-axis[1], axis[0]];
    const flat = points.map((p) => [dot([p[0] - origin[0], p[1] - origin[1]], axis), dot([p[0] - origin[0], p[1] - origin[1]], side)]);
    const low = [Math.min(...flat.map((p) => p[0])), Math.min(...flat.map((p) => p[1]))];
    const outline = flat.map((p) => [p[0] - low[0], p[1] - low[1]]);
    const part = {
      key: `brace:${index}`,
      members: [`brace:${index}`],
      count: brace.count ?? 1,
      length: round(Math.max(...outline.map((p) => p[0]))),
      width: round(Math.max(...outline.map((p) => p[1]))),
      t: brace.t ?? cabinet.thickness,
      bevels: [0, 0],
      holes: [],
      role: 'brace',
      outline,
      frame: { origin, axis, side, low },
    };
    parts.push(part);
  });
  const order = { side: 0, shell: 1, inner: 2, brace: 3 };
  parts.sort((a, b) => order[a.role] - order[b.role] || b.length - a.length);
  parts.forEach((part, index) => (part.name = letter(index)));
  return parts;
}

function pack(items, sheet, grow) {
  const sheets = [];
  const open = () => {
    const entry = { places: [], free: [{ x: TRIM, y: TRIM, w: sheet.length - 2 * TRIM, h: sheet.width - 2 * TRIM }] };
    sheets.push(entry);
    return entry;
  };
  for (const item of items) {
    let best = null;
    const consider = (entry, index) => {
      entry.free.forEach((space, slot) => {
        for (const turned of [false, true]) {
          const w = turned ? item.width : item.length;
          const h = turned ? item.length : item.width;
          if (w > space.w + 0.01 || h > space.h + 0.01) continue;
          const score = grow === 'short' ? Math.min(space.w - w, space.h - h) : grow === 'area' ? space.w * space.h - w * h : space.y * 10 + space.x;
          if (!best || index < best.index || (index === best.index && score < best.score)) best = { entry, index, slot, turned, w, h, score };
        }
      });
    };
    sheets.forEach(consider);
    if (!best) {
      open();
      consider(sheets[sheets.length - 1], sheets.length - 1);
    }
    if (!best) return null;
    const { entry, slot, w, h, turned } = best;
    const [space] = entry.free.splice(slot, 1);
    entry.places.push({ item, x: space.x, y: space.y, w, h, turned });
    const right = space.w - w - KERF;
    const above = space.h - h - KERF;
    const wide = item.rule === 'row' ? true : item.rule === 'column' ? false : right < above;
    if (wide) {
      if (right > 40) entry.free.push({ x: space.x + w + KERF, y: space.y, w: right, h });
      if (above > 40) entry.free.push({ x: space.x, y: space.y + h + KERF, w: space.w, h: above });
    } else {
      if (right > 40) entry.free.push({ x: space.x + w + KERF, y: space.y, w: right, h: space.h });
      if (above > 40) entry.free.push({ x: space.x, y: space.y + h + KERF, w, h: above });
    }
  }
  return sheets;
}

export function nest(parts, sheet, copies = 1) {
  const groups = new Map();
  for (const part of parts) {
    if (!groups.has(part.t)) groups.set(part.t, []);
    for (let copy = 0; copy < copies; copy++) for (let i = 0; i < part.count; i++) groups.get(part.t).push({ part, copy, member: part.members[i] ?? `${part.members[0]}:${i}`, length: part.length, width: part.width });
  }
  const result = [];
  const missing = [];
  for (const [t, items] of [...groups].sort((a, b) => b[0] - a[0])) {
    const fits = items.filter((item) => {
      const [long, short] = [Math.max(item.length, item.width), Math.min(item.length, item.width)];
      const good = long <= Math.max(sheet.length, sheet.width) - 2 * TRIM && short <= Math.min(sheet.length, sheet.width) - 2 * TRIM;
      if (!good) missing.push(item.part);
      return good;
    });
    if (!fits.length) continue;
    let best = null;
    const sorts = [
      (a, b) => Math.max(b.length, b.width) - Math.max(a.length, a.width) || b.length * b.width - a.length * a.width,
      (a, b) => b.length * b.width - a.length * a.width,
      (a, b) => b.width - a.width || b.length - a.length,
      (a, b) => Math.min(b.length, b.width) - Math.min(a.length, a.width) || b.length - a.length,
    ];
    for (const sort of sorts) {
      for (const grow of ['short', 'area', 'corner']) {
        for (const rule of ['auto', 'row', 'column']) {
          const sheets = pack(fits.map((item) => ({ ...item, rule })).sort(sort), sheet, grow);
          if (!sheets) continue;
          const last = sheets[sheets.length - 1];
          const reach = Math.max(...last.places.map((place) => place.x + place.w));
          const score = sheets.length * 1e6 + reach;
          if (!best || score < best.score) best = { score, sheets };
        }
      }
    }
    for (const entry of best.sheets) {
      const used = entry.places.reduce((sum, place) => sum + (place.item.part.outline ? polygonArea(place.item.part.outline) : place.w * place.h), 0);
      result.push({ t, length: sheet.length, width: sheet.width, places: entry.places.map(({ item, ...place }) => ({ ...place, part: item.part, member: item.member, copy: item.copy })), used: used / (sheet.length * sheet.width) });
    }
  }
  return { sheets: result, missing: [...new Set(missing)] };
}

export function weightOf(parts, driver) {
  const drivers = parts.reduce((sum, part) => sum + part.holes.length, 0) || 1;
  let volume = 0;
  for (const part of parts) {
    const area = part.outline ? polygonArea(part.outline) : part.length * part.width;
    const hole = part.holes.reduce((sum, { diameter }) => sum + (Math.PI * diameter ** 2) / 4, 0);
    volume += part.count * (area - hole) * part.t;
  }
  const wood = (volume / 1e9) * DENSITY * 1.03;
  return { wood, driver: driver?.weight ?? null, total: wood + (driver?.weight ?? 0) * drivers };
}

export const outerSize = (cabinet) => ({ height: cabinet.height, width: outerWidth(cabinet), depth: cabinet.depth });
