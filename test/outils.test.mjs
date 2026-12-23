import test from 'node:test';
import assert from 'node:assert/strict';
import { highpass, lowpass } from '../app/core/filters.js';
import { convolveTrack, impulse, transform } from '../app/core/fourier.js';
import { SHEETS, nest, partsOf, weightOf } from '../app/core/cutting.js';
import { DRIVERS } from '../app/core/drivers.js';
import { KINDS, build } from '../app/core/templates.js';
import { resolve, shiftBoard, verify } from '../app/core/cabinet.js';
import { dxf, plan } from '../app/core/drawing.js';
import { freedom, judge, search } from '../app/core/search.js';
import { logSpace } from '../app/core/air.js';

const decibel = (pair) => 20 * Math.log10(Math.hypot(...pair));
const lex = DRIVERS.find(({ id }) => id === 'beyma-15lex1000fe');

test('pentes des filtres', () => {
  for (const slope of ['12', '18', '24']) assert.ok(Math.abs(decibel(highpass(40, 40, slope)) + 3.01) < 0.02);
  assert.ok(Math.abs(decibel(lowpass(90, 90, 'LR24')) + 6.02) < 0.02);
  assert.ok(Math.abs(decibel(highpass(10, 80, '24')) - decibel(highpass(5, 80, '24')) - 24.08) < 0.1);
  assert.ok(Math.abs(decibel(highpass(10, 80, '18')) - decibel(highpass(5, 80, '18')) - 18.06) < 0.1);
});

test('réponse impulsionnelle fidèle à la courbe de départ', () => {
  const frequencies = logSpace(15, 700, 240);
  const values = Array.from(frequencies, (f) => {
    const a = highpass(f, 38, '24');
    const b = lowpass(f, 140, '12');
    return [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
  });
  const { samples, lead } = impulse(frequencies, values);
  const real = Float64Array.from(samples);
  const imaginary = new Float64Array(real.length);
  transform(real, imaginary);
  for (const f of [30, 40, 60, 90, 150]) {
    const bin = Math.round((f * real.length) / 48000);
    const exact = (bin * 48000) / real.length;
    const a = highpass(exact, 38, '24');
    const b = lowpass(exact, 140, '12');
    const turn = -2 * Math.PI * exact * lead;
    const wanted = [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
    const turned = [wanted[0] * Math.cos(turn) - wanted[1] * Math.sin(turn), wanted[0] * Math.sin(turn) + wanted[1] * Math.cos(turn)];
    assert.ok(Math.hypot(real[bin] - turned[0], imaginary[bin] - turned[1]) < 0.02, `${f} Hz`);
  }
});

test('le filtrage d’une piste rend la bonne amplitude', () => {
  const rate = 2000;
  const frequencies = logSpace(15, 700, 200);
  const values = Array.from(frequencies, (f) => highpass(f, 50, '24').map((value) => value * 3));
  const track = Float32Array.from({ length: rate * 4 }, (_, i) => Math.sin((2 * Math.PI * 50 * i) / rate));
  const result = convolveTrack(track, rate, frequencies, values);
  const steady = result.subarray(rate * 1.5, rate * 3);
  assert.ok(Math.abs(Math.max(...steady) - 3 * Math.SQRT1_2) < 0.03);
});

test('fiche de découpe d’une caisse close', () => {
  const cabinet = build('sealed', lex);
  const parts = partsOf(cabinet, lex);
  assert.deepEqual(parts.map(({ role }) => role), ['side', 'shell', 'shell', 'inner'].slice(0, parts.length));
  assert.equal(parts.reduce((sum, part) => sum + part.count, 0), 6);
  const side = parts[0];
  assert.deepEqual([side.length, side.width], [cabinet.depth, cabinet.height]);
  const front = parts.find((part) => part.holes.length);
  assert.equal(front.length, cabinet.height - 36);
  assert.equal(front.holes[0].diameter, lex.cutout);
  const wood = parts.reduce((sum, part) => sum + part.count * part.length * part.width * part.t, 0);
  const box = cabinet.height * (cabinet.width + 36) * cabinet.depth - (cabinet.height - 36) * cabinet.width * (cabinet.depth - 36);
  assert.ok(Math.abs(wood - box) / box < 0.001);
  assert.ok(weightOf(parts, lex).total > 15);
});

test('coupes en biais', () => {
  const cabinet = {
    width: 400, height: 600, depth: 600, thickness: 18,
    boards: [{ id: 'slope', a: [100, 9], b: [500, 409], aOn: 'bottom' }],
    driver: { on: 'slope', at: [300, 209], side: 1 },
  };
  const slope = partsOf(cabinet, lex).find((part) => part.key === 'slope');
  assert.deepEqual(slope.bevels.map(Math.abs), [45, 0]);
});

test('les planches tiennent dans les panneaux sans se chevaucher', () => {
  for (const { id } of KINDS) {
    const cabinet = { ...build(id, lex), braces: true };
    const parts = partsOf(cabinet, lex);
    for (const copies of [1, 4]) {
      const { sheets, missing } = nest(parts, SHEETS[0], copies);
      assert.equal(missing.length, 0);
      const placed = sheets.reduce((sum, sheet) => sum + sheet.places.length, 0);
      assert.equal(placed, copies * parts.reduce((sum, part) => sum + part.count, 0));
      for (const sheet of sheets) {
        for (const [i, a] of sheet.places.entries()) {
          assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= sheet.length && a.y + a.h <= sheet.width);
          for (const b of sheet.places.slice(i + 1)) {
            assert.ok(a.x + a.w + 3 <= b.x || b.x + b.w + 3 <= a.x || a.y + a.h + 3 <= b.y || b.y + b.h + 3 <= a.y, `${id} ${a.part.name} ${b.part.name}`);
          }
        }
      }
    }
  }
});

test('la recherche améliore un caisson sans dépasser les cotes', async () => {
  const cabinet = build('scoop', lex);
  const limits = { height: 760, depth: 700, width: 500 };
  const goal = { from: 42, to: 105 };
  const space = freedom(cabinet, lex, limits);
  const { cabinet: same, excess } = space.decode(new Float64Array(space.count));
  assert.equal(excess, 0);
  assert.deepEqual(resolve(same).boards.map(({ length }) => Math.round(length)), resolve(cabinet).boards.map(({ length }) => Math.round(length)));
  const before = judge(cabinet, lex, goal).cost;
  const best = await search({ cabinet, driver: lex, limits, goal, generations: 30, evaluate: async (list) => list.map((item) => judge(item, lex, goal).cost) });
  assert.ok(best.cost < before - 2, `${before.toFixed(1)} puis ${best.cost.toFixed(1)}`);
  assert.deepEqual(verify(best.cabinet, lex), []);
  assert.ok(best.cabinet.height <= limits.height && best.cabinet.depth <= limits.depth && best.cabinet.width + 36 <= limits.width);
});

test('une planche en bout d’une autre l’allonge quand on la tire', () => {
  const cabinet = build('tapped', lex);
  const roof = resolve(cabinet).board('roof').length;
  shiftBoard(cabinet, 'hang', 60);
  const after = resolve(cabinet);
  assert.ok(Math.abs(after.board('roof').length - roof - 60) < 0.01);
  assert.ok(!verify(cabinet, lex).some(({ kind }) => kind === 'loose'));
});

test('le DXF contient chaque contour et chaque perçage', () => {
  const cabinet = build('scoop', lex);
  const parts = partsOf(cabinet, lex);
  const { sheets } = nest(parts, SHEETS[0], 2);
  const lines = dxf(sheets).split('\r\n');
  const pairs = [];
  for (let i = 0; i + 1 < lines.length; i += 2) pairs.push([lines[i].trim(), lines[i + 1]]);
  const count = parts.reduce((sum, part) => sum + part.count, 0) * 2;
  assert.equal(pairs.filter(([code, value]) => code === '8' && value === 'CONTOUR').length, count * 4);
  assert.equal(pairs.filter(([code, value]) => code === '0' && value === 'CIRCLE').length, 2);
  assert.deepEqual(pairs.at(-1), ['0', 'EOF']);
  assert.ok(pairs.every(([, value]) => !/NaN|undefined/.test(value)));
  const html = plan({ cabinet: { ...cabinet, name: '<b>' }, driver: lex, geometry: resolve(cabinet), parts, nest: { sheets }, weight: weightOf(parts, lex), facts: [], count: 2 });
  assert.ok(!html.includes('<h1><b>') && !/NaN|undefined/.test(html));
});
