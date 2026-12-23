import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve, verify } from '../app/core/cabinet.js';
import { DRIVERS } from '../app/core/drivers.js';
import { KINDS, build } from '../app/core/templates.js';
import { mechanics, prepare, respond } from '../app/core/acoustics.js';
import { C, RHO, decibels, piston } from '../app/core/air.js';

const driver = { fs: 34, re: 5.1, qms: 7.2, qes: 0.37, qts: 0.35, bl: 25.5, mms: 209, vas: 212, sd: 1210, xmax: 9, le: 1.6, impedance: 8, power: 1200, outer: 460, cutout: 422, depth: 209, coil: 100 };

const complex = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1]],
  multiply: (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]],
  divide: (a, b) => {
    const s = b[0] * b[0] + b[1] * b[1];
    return [(a[0] * b[0] + a[1] * b[1]) / s, (a[1] * b[0] - a[0] * b[1]) / s];
  },
};

function lumped(frequency, volume, port) {
  const { add, multiply, divide } = complex;
  const motor = mechanics(driver);
  const omega = 2 * Math.PI * frequency;
  const k = omega / C;
  const [r, x] = piston(k * motor.radius);
  const front = [(RHO * C * r) / motor.area, (RHO * C * x) / motor.area];
  let box = [0, (-RHO * C * C) / (omega * volume)];
  let portShare = [0, 0];
  if (port) {
    const [pr, px] = piston(k * Math.sqrt(port.area / Math.PI));
    const z = [(RHO * C * pr) / port.area, (RHO * C * px) / port.area + (omega * RHO * (port.length + port.inner)) / port.area];
    portShare = divide(box, add(box, z));
    box = multiply(z, portShare);
  }
  const load = multiply([motor.area ** 2, 0], add(front, box));
  const coil = [motor.re, omega * motor.le];
  const moving = add(add([motor.resistance, omega * motor.mass - 1 / (omega * motor.compliance)], load), divide([motor.force ** 2, 0], coil));
  const velocity = divide(divide([motor.force, 0], coil), moving);
  const flow = multiply([motor.area, 0], multiply(velocity, add([1, 0], [-portShare[0], -portShare[1]])));
  return decibels((omega * RHO * Math.hypot(...flow)) / (2 * Math.PI));
}

test('caisse close : le calcul retrouve la théorie de Thiele et Small', () => {
  const cabinet = {
    width: 520, height: 620, depth: 560, thickness: 18, recess: 0,
    boards: [{ id: 'front', a: [9, 9], b: [9, 611], aOn: 'bottom', bOn: 'top' }],
    driver: { on: 'front', at: [9, 310], side: -1 },
  };
  const state = prepare(resolve(cabinet), driver, { loss: 0 });
  assert.equal(state.chambers.length, 1);
  assert.equal(state.chambers[0].open, 0);
  const gross = 0.52 * 0.584 * 0.524;
  assert.ok(state.chambers[0].volume / 1000 < gross && state.chambers[0].volume / 1000 > gross - 0.012);
  for (const f of [22, 30, 40, 55, 75, 100]) {
    const difference = respond(state, f).spl - lumped(f, state.chambers[0].volume / 1000);
    assert.ok(Math.abs(difference) < 0.35, `${f} Hz : ${difference.toFixed(2)} dB`);
  }
});

test('bass-reflex : une fois l’accord mesuré, les niveaux suivent la théorie', () => {
  const height = 700;
  const cabinet = {
    width: 520, height, depth: 640, thickness: 18, recess: 0,
    boards: [
      { id: 'shelf', a: [0, 117], b: [330, 117], aOn: 'face' },
      { id: 'front', a: [9, 117], b: [9, height - 9], aOn: 'shelf', bOn: 'top' },
    ],
    driver: { on: 'front', at: [9, 408], side: -1 },
  };
  const state = prepare(resolve(cabinet), driver, { loss: 0 });
  const area = 0.52 * 0.09;
  const length = 0.33;
  const radius = Math.sqrt(area / Math.PI);
  const volume = state.chambers[0].volume / 1000 - area * length;
  let tuning = 0;
  let still = Infinity;
  for (let f = 25; f < 50; f += 0.05) {
    const travel = Math.hypot(...respond(state, f).excursion);
    if (travel < still) {
      still = travel;
      tuning = f;
    }
  }
  const inner = ((C / (2 * Math.PI * tuning)) ** 2 * area) / volume - length - 0.85 * radius;
  assert.ok(inner / radius > 0.6 && inner / radius < 1.2, `correction interne ${(inner / radius).toFixed(2)} r`);
  for (const f of [25, 30, 35, 45, 60, 80]) {
    const difference = respond(state, f).spl - lumped(f, volume, { area, length, inner });
    assert.ok(Math.abs(difference) < 0.5, `${f} Hz : ${difference.toFixed(2)} dB`);
  }
});

test('chaque type de caisson est constructible avec chaque haut-parleur', () => {
  for (const { id } of KINDS) {
    for (const item of DRIVERS) assert.deepEqual(verify(build(id, item), item), [], `${id} ${item.id}`);
  }
});

test('chaque type de caisson se calcule', () => {
  const item = DRIVERS.find(({ id }) => id === 'beyma-15lex1000fe');
  for (const { id } of KINDS) {
    const state = prepare(resolve(build(id, item)), item, { size: 34 });
    assert.ok(state, id);
    for (const f of [30, 60, 120]) assert.ok(Number.isFinite(respond(state, f).spl), `${id} ${f} Hz`);
  }
});
