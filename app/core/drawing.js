import { driverShapes, outerWidth, resolve } from './cabinet.js';

const fr = (value, digits = 0) => new Intl.NumberFormat('fr-FR', { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(value);
const safe = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const fix = (value) => Number(value.toFixed(2));

export function section(cabinet, driver, geometry = resolve(cabinet)) {
  const flip = ([x, y]) => `${fix(x)},${fix(geometry.height - y)}`;
  const boards = geometry.boards.map((board) => `<polygon class="board" points="${board.quad.map(flip).join(' ')}"/>`).join('');
  const speaker = driver ? driverShapes(geometry, driver).map((shape) => `<polygon class="speaker" points="${shape.points.map(flip).join(' ')}"/>`).join('') : '';
  const braces = geometry.braces.map((brace) => `<polygon class="brace" points="${brace.points.map(flip).join(' ')}"/>`).join('');
  return { width: geometry.depth, height: geometry.height, content: braces + speaker + boards };
}

export const bevelText = (part) => {
  const angles = part.bevels.map((value) => Math.abs(value));
  if (!angles[0] && !angles[1]) return '';
  if (Math.abs(angles[0] - angles[1]) < 0.15) return `${fr(angles[0], 1)}°`;
  return angles.map((value) => (value ? `${fr(value, 1)}°` : 'droit')).join(' / ');
};

const dimension = (x1, y1, x2, y2, text, size) => {
  const upright = Math.abs(y2 - y1) > Math.abs(x2 - x1);
  const [mx, my] = [(x1 + x2) / 2, (y1 + y2) / 2];
  const t = size * 0.45;
  const ends = upright ? `M${x1 - t} ${y1}h${2 * t}M${x2 - t} ${y2}h${2 * t}` : `M${x1} ${y1 - t}v${2 * t}M${x2} ${y2 - t}v${2 * t}`;
  return `<path class="dim" d="M${x1} ${y1}L${x2} ${y2}${ends}"/><text class="num" font-size="${size}" text-anchor="middle" transform="translate(${upright ? mx - size * 0.5 : mx} ${upright ? my : my - size * 0.5})${upright ? ' rotate(-90)' : ''}">${text}</text>`;
};

function positions(cabinet, geometry, pieces) {
  const { width, height, content } = section(cabinet, null, geometry);
  const size = Math.max(width, height) / 42;
  const flip = (y) => height - y;
  const parts = [];
  const taken = [];
  const free = (x, y) => {
    const spots = [[0, 1.9], [0, -1.2], [4, 0.3], [-4, 0.3], [0, 3], [0, -2.3]].map(([dx, dy]) => [Math.max(size * 2.4, x + dx * size), y + dy * size]);
    const spot = spots.find(([sx, sy]) => taken.every(([tx, ty]) => Math.abs(tx - sx) > size * 4.6 || Math.abs(ty - sy) > size)) ?? spots[0];
    taken.push(spot);
    return spot;
  };
  const dims = [dimension(0, height + size * 3, width, height + size * 3, fr(width), size), dimension(width + size * 3, 0, width + size * 3, height, fr(height), size)];
  const names = geometry.boards.map((board) => {
    const [x, y] = [0, 1].map((k) => board.a[k] + (board.b[k] - board.a[k]) * 0.3);
    const name = pieces.find(({ members }) => members.includes(board.id))?.name ?? '';
    return `<circle class="tag" cx="${fix(x)}" cy="${fix(flip(y))}" r="${size * 0.85}"/><text class="letter" font-size="${size}" text-anchor="middle" x="${fix(x)}" y="${fix(flip(y) + size * 0.36)}">${name}</text>`;
  });
  for (const board of geometry.boards) {
    if (board.role === 'shell') continue;
    const [mx, my] = [(board.a[0] + board.b[0]) / 2, (board.a[1] + board.b[1]) / 2];
    const x = [...board.quad.map((p) => p[0])];
    const y = [...board.quad.map((p) => p[1])];
    const upright = Math.abs(board.dir[0]) < 0.02;
    const level = Math.abs(board.dir[1]) < 0.02;
    const near = upright ? Math.min(...x) : level ? Math.min(...y) : 0;
    const label = near > 0.05 ? fr(near, Math.abs(near - Math.round(near)) < 0.05 ? 0 : 1) : '';
    if (!upright && !level) {
      for (const end of [board.a, board.b]) {
        const [lx, ly] = free(end[0], flip(end[1]));
        parts.push(`<circle class="mark" cx="${fix(end[0])}" cy="${fix(flip(end[1]))}" r="${size * 0.22}"/><text class="num halo" font-size="${size * 0.82}" text-anchor="middle" x="${fix(lx)}" y="${fix(ly)}">${fr(Math.max(0, end[0]))} ; ${fr(end[1])}</text>`);
      }
    } else if (label) {
      const [tx, ty] = upright ? [mx - size * 1.4, my] : [mx, my + board.t];
      parts.push(`<text class="num soft" font-size="${size * 0.82}" text-anchor="middle" transform="translate(${fix(tx)} ${fix(flip(ty))})${upright ? ' rotate(-90)' : ''}">${label}</text>`);
    }
  }
  return `<svg viewBox="${-size * 2} ${-size * 2} ${width + size * 8} ${height + size * 8}">${content}${parts.join('')}${names.join('')}${dims.join('')}</svg>`;
}

function flat(part) {
  const size = Math.max(part.length, part.width) / 15;
  const outline = part.outline ? part.outline.map(([x, y]) => `${fix(x)},${fix(part.width - y)}`).join(' ') : `0,0 ${part.length},0 ${part.length},${part.width} 0,${part.width}`;
  const hole = part.holes
    .map(({ x, y, diameter }, i) => `<circle class="cut" cx="${fix(x)}" cy="${fix(y)}" r="${diameter / 2}"/><path class="axis" d="M${fix(x)} 0V${part.width}M0 ${fix(y)}H${part.length}"/>${i ? '' : dimension(0, part.width - size, x, part.width - size, fr(x), size)}<text class="num" font-size="${size}" text-anchor="middle" x="${fix(x)}" y="${fix(y - size * 0.6)}">Ø ${fr(diameter)}</text>${part.holes.length > 1 ? dimension(part.length + size, i ? part.holes[0].y : 0, part.length + size, y, fr(i ? y - part.holes[0].y : y), size) : ''}`)
    .join('');
  const bevel = bevelText(part);
  return `<figure><svg viewBox="${-size * 3} ${-size * 3} ${part.length + size * 5} ${part.width + size * 5}"><polygon class="panel" points="${outline}"/>${hole}${dimension(0, -size, part.length, -size, fr(part.length, part.length % 1 ? 1 : 0), size)}${dimension(-size, 0, -size, part.width, fr(part.width, part.width % 1 ? 1 : 0), size)}</svg><figcaption><b>${part.name}</b> × ${part.count}${bevel ? `<br/>Biais ${bevel}` : ''}</figcaption></figure>`;
}

function sheetDrawing(sheet) {
  const size = sheet.length / 60;
  const places = sheet.places
    .map((place) => {
      const { part } = place;
      let shape = `<rect class="panel" x="${fix(place.x)}" y="${fix(place.y)}" width="${place.w}" height="${place.h}"/>`;
      if (part.outline) shape = `<polygon class="panel" points="${part.outline.map(([x, y]) => (place.turned ? [place.x + y, place.y + part.length - x] : [place.x + x, place.y + part.width - y])).map((p) => p.map(fix).join()).join(' ')}"/>`;
      for (const { x, y, diameter } of part.holes) {
        const [hx, hy] = place.turned ? [place.x + y, place.y + part.length - x] : [place.x + x, place.y + y];
        shape += `<circle class="cut" cx="${fix(hx)}" cy="${fix(hy)}" r="${diameter / 2}"/>`;
      }
      return `${shape}<text class="name" font-size="${size * 1.5}" text-anchor="middle" x="${place.x + place.w / 2}" y="${place.y + place.h / 2}">${part.name}</text><text class="num" font-size="${size}" text-anchor="middle" x="${place.x + place.w / 2}" y="${place.y + place.h / 2 + size * 1.5}">${fr(place.w)} × ${fr(place.h)}</text>`;
    })
    .join('');
  return `<svg viewBox="-4 -4 ${sheet.length + 8} ${sheet.width + 8}"><rect class="stock" width="${sheet.length}" height="${sheet.width}"/>${places}</svg>`;
}

const STYLE = `.tag{fill:#141414}.letter{fill:#fff;font-weight:700}ul{list-style:none;margin:0;padding:0;display:grid;gap:2.4mm}li{display:flex;gap:3mm;align-items:baseline}li i{flex:none;width:3.4mm;height:3.4mm;border:.3mm solid #141414;border-radius:.6mm;translate:0 .4mm}li b{flex:none;min-width:17mm;text-align:right}.wide{max-width:230mm;gap:3.2mm}.pair{display:grid;grid-template-columns:1fr 1fr;gap:16mm}.pair h2:not(:first-child){margin-top:7mm}dl.flow{width:auto}table{width:100%;border-collapse:collapse}th{color:#666;font-weight:400;text-align:left}td,th{padding:1.6mm 0;border-bottom:.2mm solid #ccc}@page{size:A4 landscape;margin:0}*{box-sizing:border-box}body{margin:0;font:11pt/1.35 "Segoe UI",sans-serif;color:#141414}section{width:297mm;height:209.5mm;padding:12mm 14mm;page-break-after:always;display:flex;flex-direction:column;overflow:hidden}section:last-child{page-break-after:auto}h1{font-size:20pt;margin:0;font-weight:600}h2{font-size:14pt;margin:0 0 5mm;font-weight:600}.row{flex:1;display:flex;gap:12mm;min-height:0;margin-top:5mm}.row>svg{flex:1;min-width:0;height:100%}svg{overflow:visible}dl{width:80mm;margin:0;display:grid;grid-template-columns:auto 1fr;gap:1.6mm 5mm;align-content:start}dt{color:#666}dd{margin:0;text-align:right;font-weight:600}.board{fill:#e3cda4;stroke:#141414;stroke-width:1.4}.speaker{fill:#d6d6d6;stroke:#141414;stroke-width:1}.brace{fill:none;stroke:#888;stroke-width:1.4;stroke-dasharray:8 6}.dim,.axis{fill:none;stroke:#555;stroke-width:1}.axis{stroke-dasharray:14 6 3 6;stroke:#999}.mark{fill:#141414}.num{fill:#141414}.soft{fill:#444}.halo{paint-order:stroke;stroke:#fff;stroke-width:8px}dd{white-space:nowrap}.panel{fill:#f3e8d0;stroke:#141414;stroke-width:2}.cut{fill:#fff;stroke:#141414;stroke-width:2}.stock{fill:#fff;stroke:#999;stroke-width:3}.name{font-weight:700;fill:#141414}.pieces{flex:1;display:grid;grid-template-columns:repeat(4,1fr);grid-auto-rows:1fr;gap:6mm;min-height:0}figure{margin:0;display:flex;flex-direction:column;min-height:0}figure svg{flex:1;min-height:0;width:100%}figcaption{text-align:center;margin-top:1mm}small{color:#666;font-size:9pt}`;

function guidePages({ goods, steps, checks, settings, wires, box }) {
  const items = (rows) => rows.map(([, ...cells]) => `<li><i></i>${cells.length > 1 ? `<b>${safe(cells[0])}</b>` : ''}<span>${safe(cells[cells.length - 1])}</span></li>`).join('');
  const values = (rows) => `<dl class="flow">${rows.map(([name, value]) => `<dt>${safe(name)}</dt><dd>${safe(value)}</dd>`).join('')}</dl>`;
  const cables = `<table><tr><th>Caissons par canal</th><th>Charge</th><th>Ampli par canal</th><th>Câble, 10 m</th></tr>${wires.rows.map(({ boxes, ohms, watts, cable }) => `<tr><td>${boxes}</td><td>${fr(ohms, ohms % 1 ? 1 : 0)} Ω</td><td>${fr(watts)} W</td><td>2 × ${fr(cable, cable % 1 ? 1 : 0)} mm²</td></tr>`).join('')}</table>`;
  return [
    `<section><div class="pair"><div><h2>Matériel</h2><ul>${items(goods)}</ul></div><div><h2>Caisson</h2>${values(box)}<h2>Réglages</h2>${values(settings)}</div></div></section>`,
    `<section><h2>Montage</h2><ul class="wide">${items(steps)}</ul></section>`,
    `<section><div class="pair"><div><h2>Contrôles</h2><ul>${items(checks)}</ul></div><div><h2>Câblage</h2>${cables}</div></div></section>`,
  ];
}

export function plan({ cabinet, driver, geometry, parts, nest, weight, facts, count, guide }) {
  const rows = [
    ['Dimensions', `${fr(cabinet.height)} × ${fr(outerWidth(cabinet))} × ${fr(cabinet.depth)} mm`],
    ['Largeur intérieure', `${fr(cabinet.width)} mm`],
    ['Contreplaqué', `${fr(cabinet.thickness)} mm`],
    ['Panneaux', `${nest.sheets.length} × ${fr(nest.sheets[0].length)} × ${fr(nest.sheets[0].width)}`],
    ['Caissons', count],
    [count > 1 ? 'Poids unitaire' : 'Poids', `${fr(weight.total, 1)} kg${weight.driver ? '' : ' sans HP'}`],
    [geometry.drivers > 1 ? 'Haut-parleurs' : 'Haut-parleur', `${geometry.drivers > 1 ? `${geometry.drivers} × ` : ''}${driver.brand ?? ''} ${driver.model}`],
    ...facts,
  ];
  const pages = [`<section><h1>${safe(cabinet.name)}</h1><div class="row">${positions(cabinet, geometry, parts)}<dl>${rows.map(([name, value]) => `<dt>${safe(name)}</dt><dd>${safe(value)}</dd>`).join('')}</dl></div><small>Cotes en mm, face la plus proche de l’avant ou du bas. Planches inclinées : distance à l’avant ; hauteur du point.${cabinet.source ? ` Plan : ${safe(cabinet.source)}.` : ''}</small></section>`];
  for (let i = 0; i < parts.length; i += 8) pages.push(`<section><h2>Pièces</h2><div class="pieces">${parts.slice(i, i + 8).map(flat).join('')}</div></section>`);
  nest.sheets.forEach((sheet, i) => pages.push(`<section><h2>Panneau ${i + 1} / ${nest.sheets.length}, ${fr(sheet.t)} mm</h2><div class="row">${sheetDrawing(sheet)}</div></section>`));
  if (guide) pages.push(...guidePages(guide));
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${safe(cabinet.name)}</title><style>${STYLE}</style></head><body>${pages.join('')}</body></html>`;
}

export function dxf(sheets) {
  const out = ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC', '0', 'SECTION', '2', 'TABLES', '0', 'TABLE', '2', 'LAYER', '70', '4'];
  for (const [name, color] of [['PANNEAU', 8], ['CONTOUR', 7], ['PERCAGE', 1], ['TEXTE', 3]]) out.push('0', 'LAYER', '2', name, '70', '0', '62', String(color), '6', 'CONTINUOUS');
  out.push('0', 'ENDTAB', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES');
  const n = (value) => value.toFixed(3);
  const loop = (points, layer) => points.forEach((p, i) => {
    const q = points[(i + 1) % points.length];
    out.push('0', 'LINE', '8', layer, '10', n(p[0]), '20', n(p[1]), '30', '0', '11', n(q[0]), '21', n(q[1]), '31', '0');
  });
  const box = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  sheets.forEach((sheet, index) => {
    const left = index * (sheet.length + 200);
    loop(box(left, 0, sheet.length, sheet.width), 'PANNEAU');
    for (const place of sheet.places) {
      const { part } = place;
      const turn = ([x, y]) => (place.turned ? [left + place.x + part.width - y, place.y + x] : [left + place.x + x, place.y + y]);
      loop((part.outline ?? box(0, 0, part.length, part.width)).map(turn), 'CONTOUR');
      for (const hole of part.holes) {
        const [x, y] = turn([hole.x, hole.y]);
        out.push('0', 'CIRCLE', '8', 'PERCAGE', '10', n(x), '20', n(y), '30', '0', '40', n(hole.diameter / 2));
      }
      const angles = part.bevels.some(Boolean) ? ` ${part.bevels.map((value) => Math.abs(value).toFixed(1)).join('/')} deg` : '';
      out.push('0', 'TEXT', '8', 'TEXTE', '10', n(left + place.x + 12), '20', n(place.y + 12), '30', '0', '40', '22', '1', `${part.name}${angles}`);
    }
  });
  out.push('0', 'ENDSEC', '0', 'EOF');
  return `${out.join('\r\n')}\r\n`;
}
