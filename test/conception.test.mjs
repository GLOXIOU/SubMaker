import test from 'node:test';
import assert from 'node:assert/strict';
import { DRIVERS } from '../app/core/drivers.js';
import { KINDS, build, setDrivers } from '../app/core/templates.js';
import { resolve, verify } from '../app/core/cabinet.js';
import { prepare, sweep } from '../app/core/acoustics.js';
import { advice, curves, summary, tuningOf } from '../app/core/figures.js';
import { SHEETS, nest, partsOf, weightOf } from '../app/core/cutting.js';
import { assemble, deduce, readSheet, readWinisd } from '../app/core/datasheet.js';
import { draft, refine, report, verdict } from '../app/core/design.js';
import { dossier } from '../app/core/dossier.js';
import { plan } from '../app/core/drawing.js';

const lex = DRIVERS.find(({ id }) => id === 'beyma-15lex1000fe');
const listOf = (cabinet, driver, count = 1) => {
  const state = prepare(resolve(cabinet), driver, { count, size: 40, fine: 27 });
  const points = sweep(state, { from: 15, to: 400, points: 90 });
  return { state, points, list: curves(points, driver, { count, watts: driver.power, hpf: 35 }) };
};

test('lecture d’une fiche en anglais et en français', () => {
  const sheet = readSheet(['Fane Colossus 18XB', 'Fs (Hz)\t36', 'Re (Ohm)\t5,6', 'Qms\t9,1', 'Qes\t0,36', 'Surface de la membrane\t1194 cm²', 'Moving mass\t0.218 kg', 'Xmax\t± 9,5 mm', 'Bl\t27.7 T·m', 'Puissance RMS\t1 000 W']);
  assert.equal(sheet.brand, 'Fane');
  assert.equal(sheet.model, 'Colossus 18XB');
  assert.deepEqual([sheet.values.fs, sheet.values.re, sheet.values.sd, sheet.values.xmax, sheet.values.power], [36, 5.6, 1194, 9.5, 1000]);
  assert.ok(Math.abs(sheet.values.mms - 218) < 0.01);
  const result = deduce(sheet.values);
  assert.deepEqual(result.missing, []);
  assert.deepEqual(result.doubts, []);
  assert.equal(result.values.impedance, 8);
  const driver = assemble({ id: 'essai', ...sheet, values: result.values });
  assert.deepEqual(verify(build('reflex', driver), driver), []);
});

test('une fiche vide ne devine rien', () => {
  assert.equal(readSheet(['Bonjour']).count, 0);
  assert.equal(deduce({}).values.impedance, undefined);
});

test('une valeur incohérente est signalée', () => {
  const { fs, re, qms, qes, sd, mms, xmax } = lex;
  assert.deepEqual(deduce({ fs, re, qms, qes, sd, mms, xmax, bl: lex.bl / 2 }).doubts.map(({ key }) => key), ['bl']);
});

test('un haut-parleur saisi à la main se conçoit de A à Z', async () => {
  const { values, missing, guessed } = deduce({ fs: 35, re: 5.6, qms: 4, qes: 0.4, mms: 70, sd: 350, xmax: 8, power: 300, outer: 260, cutout: 232, depth: 115 });
  assert.deepEqual(missing, []);
  assert.ok(guessed.has('bolts'));
  const driver = assemble({ id: 'perso-essai', brand: 'Maison', model: 'M10', values });
  assert.deepEqual([driver.size, driver.bolts], [10, 246]);
  const wish = { from: 45, to: 110, count: 1 };
  const limits = { height: 700, width: 500, depth: 600 };
  const first = draft({ kind: 'reflex', driver, limits, wish });
  const { cabinet, report: result } = await refine({ cabinet: first.cabinet, driver, limits, wish, sigma: 0.35, generations: 6, seed: 7 });
  assert.equal(cabinet.driver.ref, 'perso-essai');
  assert.deepEqual(verify(cabinet, driver), []);
  assert.ok(result);
});

test('un entraxe de vis hors du saladier est signalé', () => {
  const { outer, cutout } = lex;
  assert.deepEqual(deduce({ outer, cutout, bolts: outer + 5 }).doubts.map(({ key }) => key), ['bolts']);
  for (const driver of DRIVERS) assert.equal(deduce(driver).doubts.some(({ key }) => key === 'bolts'), false, driver.id);
});

test('deux haut-parleurs côte à côte valent deux caissons', () => {
  const single = build('reflex', lex);
  const double = setDrivers(build('reflex', lex), lex, 2);
  assert.deepEqual(verify(double, lex), []);
  const a = summary(listOf(single, lex, 2).list);
  const b = summary(listOf(double, lex).list);
  assert.ok(Math.abs(a.sensitivity - b.sensitivity) < 0.05);
  const parts = partsOf(double, lex);
  const holes = parts.flatMap((part) => part.holes);
  assert.equal(holes.length, 2);
  assert.ok(Math.abs(holes[0].y + holes[1].y - double.width) < 0.01);
  assert.equal(weightOf(parts, lex).total - weightOf(parts, { ...lex, weight: 0 }).total, 2 * lex.weight);
});

test('accord d’un bass-reflex proche de la formule de Helmholtz', () => {
  const cabinet = build('reflex', lex);
  const { state, list } = listOf(cabinet, lex);
  const shelf = cabinet.boards.find(({ id }) => id === 'shelf');
  const area = (cabinet.width * (shelf.a[1] - 27)) / 1e6;
  const length = shelf.b[0] / 1000 + 0.85 * 2 * Math.sqrt(area / Math.PI);
  const volume = state.chambers[0].volume / 1000 - (area * shelf.b[0]) / 1000;
  const expected = (344 / (2 * Math.PI)) * Math.sqrt(area / (volume * length));
  assert.ok(Math.abs(tuningOf(list) / expected - 1) < 0.12, `${tuningOf(list)} contre ${expected}`);
  assert.equal(tuningOf(listOf(build('sealed', lex), lex).list), null);
});

test('conception sur mesure : accord, plage et encombrement respectés', async () => {
  const wish = { from: 36, to: 100, fb: 38, count: 1 };
  const limits = { height: 800, width: 560, depth: 700 };
  const first = draft({ kind: 'reflex', driver: lex, limits, wish });
  const { cabinet } = await refine({ cabinet: first.cabinet, driver: lex, limits, wish, sigma: 0.35, generations: 16, seed: 7 });
  assert.deepEqual(verify(cabinet, lex), []);
  assert.ok(cabinet.height <= 800.5 && cabinet.depth <= 700.5 && cabinet.width + 2 * cabinet.thickness <= 560.5);
  assert.ok(verdict(report(cabinet, lex, wish), wish).good);
  assert.equal(draft({ kind: 'reflex', driver: lex, limits: { ...limits, width: 300 }, wish }), null);
});

test('dossier de fabrication complet pour chaque type', () => {
  for (const { id } of KINDS) {
    for (const n of [1, 2]) {
      const cabinet = { name: 'Essai', watts: 800, filters: { hpf: 35, lpf: 100 }, ...setDrivers(build(id, lex), lex, n), count: 2 };
      const geometry = resolve(cabinet);
      const { state, points, list } = listOf(cabinet, lex, 2);
      const values = summary(list);
      const parts = partsOf(cabinet, lex);
      const sheets = nest(parts, SHEETS[0], 2);
      const guide = dossier({ cabinet, driver: lex, geometry, parts, nest: sheets, weight: weightOf(parts, lex), list, summary: values, advice: advice(points, lex, values.low ?? 45), volumes: state.chambers.map(({ volume, open, front, rear }) => ({ volume, open, front: !!front, rear: !!rear })) });
      const text = JSON.stringify(guide);
      assert.doesNotMatch(text, /NaN|undefined|Infinity|null Hz/, id);
      assert.equal(guide.goods.find(([key]) => key === 'speaker')[1], `${2 * n} ×`);
      assert.equal(guide.goods.some(([key]) => key === 'hatch'), id === 'bandpass' || id === 'double' || id === 'horn', `trappe ${id}`);
      const html = plan({ cabinet, driver: lex, geometry, parts, nest: sheets, weight: weightOf(parts, lex), facts: [], count: 2, guide });
      assert.match(html, /Montage/);
      assert.doesNotMatch(html, /NaN|undefined/);
    }
  }
});

test('fiche avec une colonne d’unités et des renvois de notes', () => {
  const { values, brand, model } = readSheet(['SAF000.00 LAVOCE', 'Nominal diameter | mm (in.) | 460 (18)', 'AES Power rating (2) | W | 1000', 'Program power (1) | W | 2000', 'Xmax (4) | mm (in.) | 7,7 (0.3)', 'Moving mass | Mms | g (oz) | 217,4 (7.67)', 'Force factor | BxL | N/A | 25,4', 'Equivalent air volume | Vas | l (ft3) | 141,2 (4.99)', 'Diaphragm area | Sd | cm2 (in.2) | 1134 (175.8)']);
  assert.deepEqual(values, { sd: 1134, vas: 141.2, mms: 217.4, bl: 25.4, xmax: 7.7, power: 1000, nominal: 460 });
  assert.deepEqual([brand, model], ['Lavoce', 'SAF000.00']);
});

test('fiche en pointillés avec pouces et millimètres', () => {
  const { values } = readSheet(['Nominal impedance . . . . . . . . . 8Ω', 'Xmax3. . . . . . . . . 8mm/0.33in', 'D . . . . . . . . . 0.38m/14.96in', 'BI. . . . . . . . . 22.11Tm', 'Overall diameter . . . . . . 18.19in / 462mm', 'Vas . . . . . . . 184.24lt/6.5ft3']);
  assert.deepEqual([values.impedance, values.xmax, values.bl, values.outer, values.vas], [8, 8, 22.11, 462, 184.24]);
  assert.ok(Math.abs(values.sd - 1134) < 1);
});

test('dimensions prises sur un dessin sans légende', () => {
  const { values, drawn } = readSheet(['12" subwoofer', 'Fs | 30 Hz', '314.5 | 72', '297', '285']);
  assert.deepEqual([values.outer, values.bolts, values.cutout], [314.5, 297, 285]);
  assert.deepEqual(drawn.sort(), ['bolts', 'cutout', 'outer']);
});

test('fichier WinISD, avec point ou virgule', () => {
  for (const mark of ['.', ',']) {
    const { values, model, count } = readWinisd(`[Driver]\r\nBrand=Essai\r\nModel=E 12\r\nFs=33.5\r\nRe=6.5\r\nLe=0.0012\r\nQms=2.33\r\nQes=0.38\r\nMms=0.033\r\nSd=0.0346\r\nXmax=0.0035\r\nBL=10.8\r\nVas=0.117\r\nPe=100\r\nZnom=8\r\nHc=0\r\n`.replaceAll('.', mark));
    assert.deepEqual([values.fs, values.sd, values.mms, values.xmax, values.vas, values.winding, model, count], [33.5, 346, 33, 3.5, 117, undefined, 'E 12', 9]);
  }
  assert.equal(readWinisd('bonjour'), null);
});

test('erreurs courantes de lecture d’image réparées', () => {
  const { values, drawn } = readSheet(['Fs: | 31.8 Hz', 'Re: | 370', 'Qms: | 29', 'Oes: | 1.05', 'ats: | 0.77', 'Mms: | 2069', 'BI | 12 Tm', 'Sd: | 490.9 cm?', 'Cms: | 0:12 mmN', 'Xmax | 19 mm'], '', { image: true });
  assert.ok(Math.abs(values.mms - 206.9) < 0.01);
  assert.deepEqual([values.re, values.qms, values.qes, values.qts, values.bl, values.sd, values.cms], [3.7, 2.9, 1.05, 0.77, 12, 490.9, 0.12]);
  assert.ok(drawn.includes('qms'));
});
