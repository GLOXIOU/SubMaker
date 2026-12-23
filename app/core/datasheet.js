import { DRIVERS } from './drivers.js';

const VALUE = /\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?![\d.,])|\d+(?:[.,]\d+)*/g;

const LENGTH = [['mm', 1], ['cm', 10], ['m\\b(?!\\s*[/²³])', 1000], ['["”″]', 25.4], ['in(?:ch(?:es)?)?\\b', 25.4], ['pouces?', 25.4]];
const UNITS = {
  fs: [['hz', 1]],
  re: [['ω|Ω|ohms?', 1]],
  le: [['mh', 1], ['[µμu]h', 0.001]],
  mms: [['kg(?!\\s*/\\s*s)', 1000], ['gr(?:ams?|ammes?|ms?)?\\b|g\\b', 1]],
  cms: [['mm\\s*/\\s*n', 1], ['[µμu]m\\s*/\\s*n', 0.001], ['m\\s*/\\s*n', 1000]],
  sd: [['cm\\s*\\^?[2²]', 1], ['m\\s*\\^?[2²]', 1e4], ['cm(?!\\w)', 1], ['(?:sq\\.?\\s*in|in\\s*\\^?[2²])', 6.4516]],
  vas: [['dm\\s*\\^?[3³]', 1], ['m\\s*\\^?[3³]', 1000], ['l(?:it(?:er|re)s?|trs?|ts?)?\\b', 1], ['(?:cu\\.?\\s*f\\.?t|ft\\s*\\^?[3³])', 28.317]],
  bl: [['t\\s*[·.*x\\-/]?\\s*m|n\\s*/\\s*a', 1]],
  power: [['w(?:atts?|rms|aes)?', 1], ['kw', 1000]],
  impedance: [['ω|Ω|ohms?', 1]],
  weight: [['kg', 1], ['lbs?', 0.4536]],
};
for (const key of ['xmax', 'outer', 'cutout', 'bolts', 'depth', 'coil', 'magnet', 'nominal', 'winding', 'gap', 'flange', 'piston']) UNITS[key] = LENGTH;

const LABELS = {
  fs: [/\bfs\b(?!\s*[-–]\s*10)/i, /\bf0\b/, /res\s?on\w*\s+frequency|frequency of resonance|fréquence de résonance|resonanzfrequenz/i],
  re: [/\bR(?:e|E|dc|DC|evc)\b/, /d\.?c\.?\s+(?:voice coil\s+)?resistance|résistance (?:au )?(?:continu|dc|en courant continu)|gleichstromwiderstand/i],
  le: [/\bL(?:e|E|evc|e1k|e1K)\b/, /\bLe\s*\(?1\s*kHz\)?/, /voice[\s-]*coil inductance|coil inductance|inductance|induktivität/i],
  qms: [/\bqms\b/i, /mechanical (?:q|quality)|facteur mécanique/i],
  qes: [/\bqes\b/i, /electr\w+ (?:q|quality)|facteur électrique/i],
  qts: [/\bqts\b/i, /total (?:q|quality)|facteur total/i],
  vas: [/\bvas\b/i, /equivalent (?:air )?volume|volume équivalent/i],
  sd: [/\bsd\b/i, /(?:effective )?(?:piston|surface|cone|radiating) area|surface (?:émissive|de la membrane|utile|effective)|membranfläche/i],
  mms: [/\bmms\b/i, /moving mass|masse mobile|bewegte masse/i, /\bmmd\b/i],
  cms: [/\bcms\b/i, /mechanical compliance|compliance mécanique/i],
  bl: [/\bb\s*[·.x×*]?\s*l\b/i, /\bBI\b/, /force factor|facteur de force|kraftfaktor/i],
  xmax: [/\bx\s?max\b/i, /linear excursion|elongation linéaire|excursion linéaire|lineare auslenkung/i],
  limit: [/\bx\s?lim\b/i, /\bx\s?damage\b(?!.*peak)|\bx\s?mech\b/i],
  power: [/(?:nominal|rated|rms|aes)\s+(?:rms\s+)?power(?:\s+handling)?|power (?:rating|capacity|handling capacity)|puissance (?:nominale|rms|aes|admissible)|nennbelastbarkeit/i, /power handling/i, /puissance/i, /^\s*watts\b/i],
  impedance: [/(?:nominal|rated)\s+impedance|impédance nominale|nennimpedanz/i, /\bimp[eé]dan[cz]e?\b/i],
  outer: [/overall diameter|outer diameter|outside diameter|diamètre (?:hors tout|total|extérieur)|außendurchmesser/i],
  cutout: [/front mount baffle cut|front mount/i, /cut-?\s?out|baffle hole|chassis shoulder diameter|perçage|découpe|encastrement|einbaudurchmesser|ausschnitt/i],
  bolts: [/bolt circle|outer bolt|b\.?c\.?d|\bpcd\b|entraxe|lochkreis/i],
  depth: [/(?<!winding |gap |hole |plate |coil )\bdepth\b(?!\s+of)|profondeur|einbautiefe/i],
  weight: [/net+\s+weight|poids net|nettogewicht/i, /(?<!shipping |magnet )\bweight\b|\bpoids\b(?! du)|gewicht/i],
  coil: [/(?:voice coil|vc)\s+diameter|diameter of voice coil|diamètre (?:de la )?bobine|schwingspulendurchmesser/i],
  magnet: [/magnet diameter|diamètre (?:de l[’'])?aimant/i],
  nominal: [/nominal (?:basket )?diameter|diamètre nominal|nenndurchmesser/i],
  winding: [/winding (?:depth|height|width|length)|voice coil length|height of voice coil|hauteur (?:de )?bobin/i],
  gap: [/(?:air |magnetic )?gap (?:height|depth)|hauteur (?:d[’'])?entrefer/i],
  flange: [/flange height/i],
  piston: [/(?:effective )?(?:piston|cone|diaphragm|radiating) diameter|diamètre (?:du piston|émissif)/i, /^D(?=[\s|]*\d)/],
};
UNITS.limit = LENGTH;

const REJECT = {
  power: /program|peak|continuous\s+power|maximum|music|max\.|crête|compression/i,
  impedance: /minimum|available|mini|curve|response/i,
  bl: /b\/l|bolt/i,
  weight: /shipping|magnet|pack|carton/i,
  re: /ref/i,
  xmax: /peak/i,
};

const RANGE = {
  fs: [8, 250], re: [0.8, 40], le: [0.01, 12], qms: [0.4, 40], qes: [0.08, 5], qts: [0.07, 4], vas: [0.5, 2500], sd: [40, 3500], mms: [3, 1500], cms: [0.005, 5], bl: [2, 80],
  xmax: [0.8, 60], limit: [3, 90], power: [10, 12000], impedance: [1, 32], outer: [90, 700], cutout: [80, 680], bolts: [90, 700], depth: [30, 450], weight: [0.3, 60], coil: [18, 200], magnet: [50, 400], nominal: [90, 700], winding: [3, 90], gap: [2, 40], flange: [2, 40], piston: [70, 660],
};
const BARE = new Set(['qms', 'qes', 'qts']);
const STRICT = new Set(['le', 'sd', 'cms', 'mms', 'power', 'weight', 'vas', 'winding', 'gap', 'depth', 'outer', 'cutout', 'bolts', 'coil', 'magnet', 'nominal', 'flange', 'limit', 'piston']);
const NOTE = /^([^\d|]*?)\(\s*\d{1,2}\s*\)/;

const units = {};
for (const [key, list] of Object.entries(UNITS)) units[key] = list.map(([pattern, scale]) => [new RegExp(`^\\s*[(\\[]?\\s*(?:${pattern})`, 'i'), scale]);

function amount(text, key, power) {
  const compact = text.replace(/[ \u00a0\u202f]/g, '');
  if (/^[1-9]\d{0,2}(?:[.,]\d{3})+$/.test(compact) && (power || !/^\d{1,3}[.,]\d{3}$/.test(compact))) return Number(compact.replace(/[.,]/g, ''));
  const parts = compact.split(/[.,]/);
  return parts.length > 2 ? NaN : Number(parts.join('.'));
}

export function rowsOf(items) {
  const rows = [];
  const sorted = items.filter(({ text }) => text.trim()).sort((a, b) => b.y - a.y || a.x - b.x);
  for (const item of sorted) {
    const row = rows.find(({ y }) => Math.abs(y - item.y) < Math.max(2, item.size * 0.45));
    if (row) row.items.push(item);
    else rows.push({ y: item.y, items: [item] });
  }
  return rows.map(({ items: cells }) => {
    cells.sort((a, b) => a.x - b.x);
    let text = '';
    let end = null;
    for (const cell of cells) {
      if (end !== null) text += cell.x - end > cell.size * 1.2 ? ' | ' : cell.x - end > cell.size * 0.15 ? ' ' : '';
      text += cell.text;
      end = cell.x + cell.width;
    }
    return { text, size: Math.max(...cells.map(({ size }) => size)) };
  });
}

const replace = (key, value, low, high) => {
  if (value <= high || value > high * 1000) return value;
  const [from, to] = ROOMY[key] ?? [low, high];
  return [value / 10, value / 100].find((shot) => shot >= from && shot <= to) ?? value;
};

function measure(key, rest, tail, second, loose) {
  const cells = rest.split('|');
  const list = units[key];
  const found = [];
  let caption = null;
  if (list) {
    const heads = cells.slice(0, 3);
    const stop = heads.findIndex((cell) => /\d/.test(cell));
    const words = (stop < 0 ? heads : [...heads.slice(0, stop), heads[stop].slice(0, heads[stop].search(/\d/))]).flatMap((cell) => [cell.replace(/[([][^)\]]*[)\]]/g, '').trim(), ...[...cell.matchAll(/[([]\s*([^)\]]{1,9})[)\]]/g)].map(([, word]) => word)]);
    for (const word of words) {
      if (caption !== null || !word || word.length > 9) continue;
      caption = list.find(([pattern]) => pattern.test(word) && word.replace(/[\s.]/g, '').length <= pattern.exec(word)[0].replace(/[\s.]/g, '').length + 1)?.[1] ?? null;
    }
  }
  for (let c = 0; c < Math.min(cells.length, 4); c++) {
    const cell = cells[c];
    if (c > 1 && found.length) break;
    if (c > 0 && /[a-zà-ü]{4,}/i.test(cell.replace(/ohms?|watts?|liters?|litres?|grams?|grammes?|inch(?:es)?|pouces?/gi, '')) && !/^\s*[\d±~<≈]/.test(cell)) break;
    for (const match of cell.matchAll(VALUE)) {
      if (/[a-z]$/i.test(cell.slice(0, match.index)) && !/\s$/.test(cell.slice(0, match.index))) continue;
      const after = cell.slice(match.index + match[0].length);
      const value = loose && /^0\d+$/.test(match[0]) ? Number(`0.${match[0].slice(1)}`) : amount(match[0], key, key === 'power');
      if (!Number.isFinite(value)) continue;
      let scale = null;
      let exact = 0;
      let order = 9;
      if (list) {
        const direct = list.find(([pattern]) => pattern.test(after));
        const range = !direct && /^\s*[-–/]\s*\d/.test(after) ? after.replace(/^\s*[-–/]\s*[\d.,]+/, '') : null;
        if (direct) [scale, exact, order] = [direct[1], 3, list.indexOf(direct)];
        else if (range && list.find(([pattern]) => pattern.test(range)) && !/^\s*\//.test(after)) [scale, exact] = [list.find(([pattern]) => pattern.test(range))[1], 2];
        else if (caption !== null) [scale, exact] = [caption, 2];
        else {
          const next = [cells[c + 1], c + 1 >= cells.length ? tail : null].find((text) => text && list.some(([pattern]) => pattern.test(text)));
          if (next && !/\d/.test(after.replace(/^\s*[/\-–]\s*[\d.,\-–]+/, ''))) [scale, exact] = [list.find(([pattern]) => pattern.test(next))[1], 2];
        }
      }
      found.push({ value: value * (scale ?? 1), exact: list ? exact : c > 0 || !/^\d$/.test(match[0]) ? 2 : 1, cell: c, order });
    }
  }
  const [low, high] = RANGE[key];
  if (loose) for (const item of found) item.value = replace(key, item.value, low, high);
  const fit = found.filter(({ value, exact }) => value >= low && value <= high && (exact || loose || !STRICT.has(key)));
  if (!fit.length) return null;
  const most = Math.max(...fit.map(({ exact }) => exact));
  const good = fit.filter(({ exact }) => exact === most);
  const near = good.filter(({ cell }) => cell <= good[0].cell + 1);
  const metric = near.reduce((best, item) => (item.order < best.order ? item : best));
  return second ? good[1] ?? null : metric;
}

const tidy = (text) =>
  text
    .replace(/([a-z])\d(?=\s*\.\s*\.\s*\.)/gi, '$1')
    .replace(/(?:\s*\.){3,}\s*/g, ' ')
    .replace(/\t+/g, ' | ')
    .replace(/[ \u00a0]{3,}/g, ' | ')
    .replace(/\b(sq\.?\s*in|in\.?|cm|m)\s?\^?2(?![\d.,])/gi, '$1²')
    .replace(/\b(dm|cm|m|ft\.?|in\.?)\s?\^?3(?![\d.,])/gi, '$1³');

const GLUED = /(bolt|baffle|hole|moving|voice|coil|winding|net|overall|rated|nominal|equivalent|air|gap|surface|power|handling|front|mount|dc|program|shipping|circle|magnet|resonance|effective|force|max|unit|depth)(?=(?:bolt|circle|hole|diameter|mass|coil|depth|height|width|weight|impedance|volume|area|handling|capacity|rating|air|baffle|cut|mount|resistance|power|inductance|frequency|factor|winding|range)[a-z]*)/gi;

const mend = (text) =>
  text
    .replace(GLUED, '$1 ')
    .replace(/\bW[wW]{1,2}\b/g, 'W')
    .replace(/\bBLT\/m/g, 'BL T/m')
    .replace(/\b0:(?=\d)/g, '0.')
    .replace(/[“”„]/g, '"')
    .replace(/\b[O0QGoaq][t][s5](?=\W|$)/g, 'Qts')
    .replace(/\b[O0QGoq]e[s5](?=\W|$)/g, 'Qes')
    .replace(/\b[O0QGoq]m[s5](?=\W|$)/g, 'Qms')
    .replace(/\bpms\b(?=\W+(\d+))/g, (_, value) => (value > 30 ? 'Mms' : 'Qms'))
    .replace(/\bF[5S](?=\W|$)/g, 'Fs')
    .replace(/\bB\s?[xX]?\s?[I1|l](?=[\s:|(.]|$)/g, 'Bl')
    .replace(/\b(cm|dm|m|in|ft)\s?[?*"'^°]{1,2}\s?([23])?/g, (all, unit, power) => (unit === 'cm' ? 'cm²' : power ? `${unit}${power === '2' ? '²' : '³'}` : all))
    .replace(/\bmm\s?[I|l1\\]?\s?N\b/g, 'mm/N')
    .replace(/(\d)\s?[oO](?=[\s|.,\d]|$)/g, '$10')
    .replace(/(\d)([.,])\s(?=\d)/g, '$1$2')
    .replace(/(\d)\s([.,])(?=\d)/g, '$1$2')
    .replace(/(\d\s?)(?:Ohms?|ohms?|Q|0hms?)\b/g, '$1Ω');

const ROOMY = { re: [1.5, 14], xmax: [2, 35], qms: [1, 25], qes: [0.12, 1.6], qts: [0.12, 1.2], bl: [5, 50], mms: [15, 700], fs: [16, 90] };

function reconcile(values) {
  const v = { ...values };
  const fixed = [];
  const shots = (value) => [value / 10, value / 100, value * 10, Math.trunc(value / 10)];
  const relations = {
    qts: () => (v.qms * v.qes) / (v.qms + v.qes),
    qms: () => 1 / (1 / v.qts - 1 / v.qes),
    qes: () => (2 * Math.PI * v.fs * (v.mms / 1000) * v.re) / v.bl ** 2,
    mms: () => ((v.bl ** 2 * v.qes) / (2 * Math.PI * v.fs * v.re)) * 1000,
    bl: () => Math.sqrt((2 * Math.PI * v.fs * (v.mms / 1000) * v.re) / v.qes),
    vas: () => (AIR * (v.sd / 1e4) ** 2 * 1000) / ((2 * Math.PI * v.fs) ** 2 * (v.mms / 1000)),
    sd: () => Math.sqrt((v.vas * (2 * Math.PI * v.fs) ** 2 * (v.mms / 1000)) / (AIR * 1000)) * 1e4,
  };
  for (let turn = 0; turn < 2; turn++) {
    for (const [key, expect] of Object.entries(relations)) {
      const value = v[key];
      const wanted = expect();
      if (!value || !Number.isFinite(wanted) || wanted <= 0 || Math.abs(value / wanted - 1) < 0.2) continue;
      const better = shots(value).find((shot) => Math.abs(shot / wanted - 1) < 0.08 && (!ROOMY[key] || (shot >= ROOMY[key][0] && shot <= ROOMY[key][1])));
      if (better) {
        v[key] = better;
        fixed.push(key);
      }
    }
  }
  if (v.qms > ROOMY.qms[1]) {
    v.qms /= 10;
    fixed.push('qms');
  }
  return { values: v, fixed };
}

export function readSheet(rows, file = '', { image = false } = {}) {
  const lines = rows.map((row) => (typeof row === 'string' ? { text: row, size: 0 } : row)).map((row) => ({ ...row, text: tidy(image ? mend(row.text) : row.text) }));
  const values = {};
  const keys = Object.keys(LABELS);
  for (const key of keys) {
    let best = null;
    lines.forEach(({ text }, index) => {
      LABELS[key].forEach((label, rank) => {
        for (const match of text.matchAll(new RegExp(label.source, `${label.flags.replace('g', '')}g`))) {
          const from = text.lastIndexOf('|', match.index) + 1;
          const stop = text.indexOf('|', match.index);
          const cell = text.slice(from, stop < 0 ? text.length : stop);
          if (REJECT[key]?.test(cell)) continue;
          if (key === 'limit' && /peak/i.test(cell)) continue;
          let rest = text.slice(match.index + match[0].length).replace(NOTE, '$1');
          const next = lines[index + 1]?.text ?? '';
          let far = 0;
          if (!/\d/.test(rest) && /^\s*[±~]?\s*\d/.test(next)) {
            rest += ` | ${next}`;
            far = 1.5;
          }
          const paired = key === 'limit' && /x\s?max\s*\/\s*$/i.test(text.slice(0, match.index));
          const hit = measure(key, rest, next, paired, image);
          if (!hit) continue;
          const extra = key === 'depth' && /excl/i.test(cell) ? 'bare' : null;
          const score = hit.exact * 2 - rank * 0.8 - far - hit.cell * 0.4 - (cell.trim().length > 60 ? 1.5 : 0);
          if (!best || score > best.score + 1e-9) best = { score, value: hit.value, extra };
        }
      });
    });
    if (best) {
      values[key] = best.value;
      if (best.extra) values.bare = true;
    }
  }
  const whole = lines.map(({ text }) => text).join('\n');
  const coils = /(\d)\s*\+\s*(\d)\s*(?:ohms?|Ω)/i.exec(whole);
  if (coils) values.impedance = Number(coils[1]) + Number(coils[2]);
  if (values.impedance && values.re && values.impedance < values.re * 0.85) delete values.impedance;
  if (values.piston && !values.sd) values.sd = (Math.PI * (values.piston / 10) ** 2) / 4;
  delete values.piston;
  if (values.bare && values.flange && values.depth) values.depth += values.flange;
  if (!values.outer) {
    const rings = [...whole.matchAll(/[øØ]\s*(\d{2,3}(?:[.,]\d)?)\s*mm/g)].map((match) => amount(match[1])).filter((value) => value <= (values.nominal ?? 600) * 1.12 && value >= (values.nominal ?? 200) * 0.98);
    if (rings.length) values.outer = Math.max(...rings);
  }
  if (!values.nominal) {
    const inches = /\b(8|10|12|15|18|21|24)(?:[.,]0)?\s*(?:["”″]|-?\s?inch|\s?pouces|-?zoll)/i.exec(whole);
    if (inches) values.nominal = Number(inches[1]) * 25.4;
  }
  delete values.bare;
  delete values.flange;
  const drawn = drawnSizes(lines, values);
  Object.assign(values, drawn);
  const count = ['fs', 're', 'qms', 'qes', 'qts', 'vas', 'sd', 'mms', 'bl', 'xmax'].filter((key) => values[key] !== undefined).length;
  const mended = image ? reconcile(values) : { values, fixed: [] };
  return { values: mended.values, count, drawn: [...Object.keys(drawn), ...mended.fixed], ...nameOf(lines, whole, plain(file)) };
}

function drawnSizes(lines, { nominal, outer, cutout, bolts, depth }) {
  if (!nominal || (outer && cutout)) return {};
  const [size, rim, hole, deep] = near(BODIES, nominal / 25.4);
  if (Math.abs(size - nominal / 25.4) > 0.6) return {};
  const cells = lines.flatMap(({ text }) => text.split('|')).map((cell) => /^\s*[øØ⌀]?\s*(\d{2,3}(?:[.,]\d{1,2})?)\s*(?:mm)?\s*$/.exec(cell)?.[1]).filter(Boolean).map((cell) => amount(cell));
  const pick = (aim, low, high) => cells.filter((value) => value >= aim * low && value <= aim * high && value % 50 !== 0).sort((a, b) => Math.abs(a - aim) - Math.abs(b - aim))[0];
  const found = {};
  const edge = outer ?? (found.outer = pick(rim, 0.975, 1.05));
  const open = cutout ?? (found.cutout = pick(hole, 0.97, 1.03));
  if (!edge || !open || open > edge - 12) return {};
  if (!bolts) found.bolts = cells.find((value) => value > open + 5 && value < edge - 5);
  if (!depth) found.depth = pick(deep, 0.85, 1.12);
  return Object.fromEntries(Object.entries(found).filter(([, value]) => value));
}

const BRANDS = [
  [/eighteen\s?sound|18\s?sound/i, '18Sound'], [/b\s?&\s?c\s+speakers|\bB&C\b/i, 'B&C'], [/beyma/i, 'Beyma'], [/faital/i, 'FaitalPRO'], [/\bRCF\b/i, 'RCF'], [/eminence|kappalite/i, 'Eminence'], [/precision devices|\bPD\.\d/i, 'Precision Devices'],
  [/dayton|ultimax/i, 'Dayton'], [/\bfane\b|colossus/i, 'Fane'], [/celestion/i, 'Celestion'], [/\bJBL\b/, 'JBL'], [/\bPHL\b/, 'PHL Audio'], [/\bciare\b/i, 'Ciare'], [/sb audience/i, 'SB Audience'], [/\bsica\b/i, 'SICA'], [/p\.?\s?audio/i, 'P.Audio'], [/oberton/i, 'Oberton'], [/lavoce/i, 'Lavoce'],
  [/monacor/i, 'Monacor'], [/visaton/i, 'Visaton'], [/scan-?speak/i, 'Scan-Speak'], [/fostex/i, 'Fostex'], [/peerless/i, 'Peerless'], [/\bseas\b/i, 'SEAS'], [/\bmorel\b/i, 'Morel'], [/\bfocal\b/i, 'Focal'], [/audax/i, 'Audax'], [/supravox/i, 'Supravox'], [/\bBMS\b/, 'BMS'], [/sundown/i, 'Sundown'], [/thomann|the box/i, 'the box'],
];

const CODES = [
  [/^\d{2}X[BL]\d{3,4}/, 'Oberton'], [/^(?:LF|MB)\d{2}[A-Z]\d{3}/, 'RCF'], [/^\d{2}(?:NLW|TLW|LW)\d{3,4}/, '18Sound'], [/^\d{2}(?:HP|FH|XL|HX|PR)\d{3,4}/, 'FaitalPRO'], [/^\d{2}(?:TBX|TBW|SW|DS|RBX|IPAL)\d{2,3}/, 'B&C'], [/^(?:FTR|NTR|CF)\d{2}/, 'Celestion'], [/^(?:SAF|SAN|SSF|WAF|WSF|WAN)\d{2}/, 'Lavoce'], [/^UM\d{2}-/, 'Dayton'], [/^\d{2}LEX/, 'Beyma'],
];
const SERIES = /\b(colossus|sovereign|kappalite|kappa pro|kappa|delta pro|delta|definimax|omega pro|sigma pro|magnum|impero|beta)[ ™®-]+(?=[A-Z\d-]*\d)([A-Z\d-]{3,9})(?![A-Za-z\d])/gi;

const plain = (text) => text.replace(/\.\w{2,5}$/, '').replace(/[^a-z\d]/gi, '').toLowerCase();

function nameOf(lines, whole, file) {
  const named = nameIn(lines, whole, file);
  const brand = named.brand || CODES.find(([pattern]) => pattern.test(named.model))?.[1] || '';
  return { brand, model: named.model };
}

function nameIn(lines, whole, file) {
  const brand = BRANDS.find(([pattern]) => pattern.test(whole))?.[1] ?? '';
  const series = new Map();
  for (const [, family, code] of whole.matchAll(SERIES)) {
    const name = `${family.toLowerCase().replace(/(^|\s)\w/g, (letter) => letter.toUpperCase())} ${code.toUpperCase()}`;
    series.set(name, (series.get(name) ?? 0) + 1);
  }
  if (series.size) return { brand: brand || (/^(?:Colossus|Sovereign)/.test([...series.keys()][0]) ? 'Fane' : 'Eminence'), model: [...series].sort((a, b) => b[1] - a[1])[0][0] };
  const tally = new Map();
  const top = Math.max(1, ...lines.slice(0, 40).map(({ size }) => size));
  lines.forEach(({ text, size }, index) => {
    if (/^\s*(?:tel|part number|docid)/i.test(text)) return;
    for (const [word] of text.matchAll(/(?<![\w@.+/])(?=[\w./-]*\d)(?=[\w./-]*[A-Za-z])[A-Z\d][\w./-]{3,17}(?![\w@])/g)) {
      const clean = word.replace(/[./-]+$/, '');
      if (clean.length < 4 || !/[A-Z]{2}/.test(clean) || /^(?:AES|EIA|RCK|IP\d|WAES)|^\d+(?:mm|cm|Hz|kHz|W|WAES|RMS|dB|V)$|^\d+[-–]?\d*[a-z]{1,3}$/i.test(clean)) continue;
      const known = tally.get(clean) ?? 0;
      tally.set(clean, known + 1 + (size / top) * 3 + (index < 12 ? 2 : 0) + (!known && file.length > 4 && file.includes(plain(clean)) ? 60 : 0));
    }
  });
  const best = [...tally].sort((a, b) => b[1] - a[1])[0];
  if (best) return { brand, model: best[0] };
  const head = lines.find(({ text }) => text.trim())?.text.trim() ?? '';
  const maker = BRANDS.find(([pattern]) => pattern.test(head));
  const rest = maker && !head.includes('|') && head.length < 48 ? head.replace(maker[0], '').replace(/^[\s:–-]+|[\s:–-]+$/g, '') : '';
  return { brand, model: rest };
}

const AIR = 1.205 * 344 ** 2;
const PISTONS = [[8, 220], [10, 350], [12, 531], [15, 870], [18, 1210], [21, 1680], [24, 2200]];
const BODIES = [[8, 210, 184, 95], [10, 260, 232, 115], [12, 317, 282, 140], [15, 390, 353, 180], [18, 462, 422, 208], [21, 546, 500, 250], [24, 615, 565, 280]];
const near = (table, size) => table.reduce((best, row) => (Math.abs(row[0] - size) < Math.abs(best[0] - size) ? row : best));

export function deduce(given) {
  const v = Object.fromEntries(Object.entries(given).filter(([, value]) => value !== undefined && value !== null && value !== ''));
  const guessed = new Set();
  const derived = new Set();
  const set = (key, value, guess) => {
    if (v[key] !== undefined || !Number.isFinite(value) || value <= 0) return;
    v[key] = value;
    (guess ? guessed : derived).add(key);
  };
  const omega = 2 * Math.PI * v.fs;
  const inches = v.nominal ? v.nominal / 25.4 : v.outer ? (v.outer - 8) / 25.4 : v.sd ? PISTONS.reduce((best, row) => (Math.abs(row[1] - v.sd) < Math.abs(best[1] - v.sd) ? row : best))[0] : null;
  if (inches && v.fs) set('sd', near(PISTONS, inches)[1], true);
  const area = v.sd / 1e4;
  for (let turn = 0; turn < 3; turn++) {
    set('qes', 1 / (1 / v.qts - 1 / v.qms));
    set('qms', 1 / (1 / v.qts - 1 / v.qes));
    set('cms', (v.vas / 1000 / (AIR * area * area)) * 1000);
    set('mms', (1 / (omega * omega * (v.cms / 1000))) * 1000);
    set('bl', Math.sqrt((omega * (v.mms / 1000) * v.re) / v.qes));
    set('mms', ((v.bl ** 2 * v.qes) / (omega * v.re)) * 1000);
    set('qes', (omega * (v.mms / 1000) * v.re) / v.bl ** 2);
    set('cms', (1 / (omega * omega * (v.mms / 1000))) * 1000);
    set('vas', AIR * area * area * (v.cms / 1000) * 1000);
    set('qts', (v.qms * v.qes) / (v.qms + v.qes));
  }
  set('xmax', (v.winding - v.gap) / 2);
  if (v.re) set('impedance', v.re < 2.4 ? 2 : v.re < 4.6 ? 4 : v.re < 9 ? 8 : 16);
  if (inches) {
    const body = near(BODIES, inches);
    set('outer', body[1], true);
    set('cutout', v.outer * (body[2] / body[1]), true);
    set('depth', body[3], true);
    if (v.outer > v.cutout) set('bolts', (v.outer + v.cutout) / 2, true);
  }
  if (v.re) set('le', 0.3 * v.re, true);

  const doubts = [];
  const compare = (key, expected, slack) => {
    if (derived.has(key) || v[key] === undefined || !Number.isFinite(expected)) return;
    if (Math.abs(v[key] / expected - 1) > slack) doubts.push({ key, given: v[key], expected });
  };
  compare('bl', Math.sqrt((omega * (v.mms / 1000) * v.re) / v.qes), 0.13);
  compare('vas', (AIR * area * area * 1000) / (omega * omega * (v.mms / 1000)), 0.25);
  compare('qts', (v.qms * v.qes) / (v.qms + v.qes), 0.13);
  if (v.cutout && v.outer && v.cutout >= v.outer) doubts.push({ key: 'cutout', given: v.cutout, expected: NaN });
  else if (v.bolts <= v.cutout || v.bolts >= v.outer) doubts.push({ key: 'bolts', given: v.bolts, expected: (v.outer + v.cutout) / 2 });
  const missing = ['fs', 're', 'qms', 'qes', 'mms', 'sd', 'xmax', 'power', 'outer', 'cutout', 'depth'].filter((key) => v[key] === undefined);
  return { values: v, derived, guessed, missing, doubts };
}

export function assemble({ id, brand, model, values }) {
  const { nominal, winding, gap, cms, ...rest } = values;
  const size = nominal ? Math.round(nominal / 25.4) : Math.max(5, Math.round((values.outer - 8) / 25.4));
  const round = (value, digits) => (value === undefined ? undefined : Number(value.toFixed(digits)));
  return {
    ...rest,
    id,
    brand,
    model: model || 'Haut-parleur',
    size,
    qts: round(rest.qts, 3),
    vas: round(rest.vas, 1),
    bl: round(rest.bl, 2),
    mms: round(rest.mms, 1),
    qes: round(rest.qes, 3),
    qms: round(rest.qms, 2),
    le: round(rest.le, 2),
    outer: round(rest.outer, 1),
    cutout: round(rest.cutout, 1),
    coil: rest.coil ?? Math.min(100, rest.cutout * 0.27),
    bolts: round(rest.bolts ?? (rest.outer + rest.cutout) / 2, 1),
  };
}

const WINISD = { fs: ['fs', 1], re: ['re', 1], le: ['le', 1000], qms: ['qms', 1], qes: ['qes', 1], qts: ['qts', 1], vas: ['vas', 1000], sd: ['sd', 1e4], mms: ['mms', 1000], cms: ['cms', 1000], bl: ['bl', 1], xmax: ['xmax', 1000], pe: ['power', 1], znom: ['impedance', 1], outer: ['outer', 1000], basket: ['cutout', 1000], depth: ['depth', 1000], vcd: ['coil', 1000], magnet: ['magnet', 1000], hc: ['winding', 1000], hg: ['gap', 1000] };

export function readWinisd(text) {
  if (!/^\s*\[driver\]/im.test(text)) return null;
  const pairs = Object.fromEntries([...text.matchAll(/^\s*(\w+)\s*=[ \t]*(.*?)\s*$/gm)].map(([, key, value]) => [key.toLowerCase(), value]));
  const values = {};
  for (const [key, [target, scale]] of Object.entries(WINISD)) {
    const value = Number((pairs[key] ?? '').replace(',', '.')) * scale;
    if (value > 0) values[target] = Number(value.toPrecision(6));
  }
  if (values.outer <= values.cutout) delete values.outer;
  return { values, brand: pairs.brand ?? '', model: pairs.model ?? '', drawn: [], count: ['fs', 're', 'qms', 'qes', 'vas', 'sd', 'mms', 'bl', 'xmax'].filter((key) => values[key]).length };
}

export const known = (id) => DRIVERS.some((driver) => driver.id === id);
