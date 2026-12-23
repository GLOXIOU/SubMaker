import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMesh, boundaryEdges } from '../app/core/mesh.js';
import { Field } from '../app/core/fem.js';
import { C, RHO, j0, j1, piston, struve } from '../app/core/air.js';

test('fonctions de Bessel et Struve', () => {
  assert.ok(Math.abs(j0(1) - 0.7651976866) < 1e-7);
  assert.ok(Math.abs(j1(2) - 0.5767248078) < 1e-7);
  assert.ok(Math.abs(j1(10) - 0.0434727462) < 1e-6);
  assert.ok(Math.abs(struve(1) - 0.1984573362) < 4e-3);
  assert.ok(Math.abs(struve(5) - 0.8078119457) < 6e-3);
  const [r, x] = piston(0.1);
  assert.ok(Math.abs(r - 0.005) < 1e-4);
  assert.ok(Math.abs(x - 0.0847) < 1e-3);
});

test('le maillage couvre exactement la surface libre', () => {
  const solid = [[300, 0], [318, 0], [318, 260], [300, 260]];
  const mesh = buildMesh({ width: 700, height: 400, solids: [solid] });
  let area = 0;
  for (let t = 0; t < mesh.triangles.length; t += 3) {
    const [i, j, k] = [mesh.triangles[t], mesh.triangles[t + 1], mesh.triangles[t + 2]];
    const n = mesh.nodes;
    const value = ((n[2 * j] - n[2 * i]) * (n[2 * k + 1] - n[2 * i + 1]) - (n[2 * k] - n[2 * i]) * (n[2 * j + 1] - n[2 * i + 1])) / 2;
    assert.ok(value > 0);
    area += value;
  }
  assert.ok(Math.abs(area - (700 * 400 - 18 * 260)) < 1);
});

test('un tube droit donne la solution exacte', () => {
  const length = 2000;
  const height = 240;
  const width = 400;
  const mesh = buildMesh({ width: length, height, solids: [], size: 30 });
  const field = new Field(mesh.nodes, mesh.triangles, new Float64Array(mesh.triangles.length / 3).fill(width));
  const surface = (height * width) / 1e6;
  const source = new Map();
  for (const [i, j] of boundaryEdges(mesh.triangles)) {
    const xi = mesh.nodes[2 * i];
    const xj = mesh.nodes[2 * j];
    if (Math.abs(xi) < 0.5 && Math.abs(xj) < 0.5) field.addEdge(i, j, width);
    if (Math.abs(xi - length) < 0.5 && Math.abs(xj - length) < 0.5) {
      const part = Math.abs(mesh.nodes[2 * i + 1] - mesh.nodes[2 * j + 1]) / height / 2;
      source.set(i, (source.get(i) ?? 0) + part);
      source.set(j, (source.get(j) ?? 0) + part);
    }
  }
  const real = new Float64Array(field.count);
  const imaginary = new Float64Array(field.count);
  const radius = Math.sqrt(surface / Math.PI);
  for (const f of [25, 43, 70, 110, 160, 240, 320]) {
    const omega = 2 * Math.PI * f;
    const k = omega / C;
    const [r, x] = piston(k * radius);
    const size = r * r + x * x;
    field.factor(-k * k, 0, (k * x) / size, (k * r) / size);
    field.solve([...source], 0, omega * RHO, real, imaginary);
    let pr = 0;
    let pi = 0;
    for (const [node, value] of source) {
      pr += value * real[node];
      pi += value * imaginary[node];
    }
    const z0 = (RHO * C) / surface;
    const tangent = Math.tan((k * length) / 1000);
    const top = [r, x + tangent];
    const low = [1 - x * tangent, r * tangent];
    const square = low[0] ** 2 + low[1] ** 2;
    const zr = (z0 * (top[0] * low[0] + top[1] * low[1])) / square;
    const zi = (z0 * (top[1] * low[0] - top[0] * low[1])) / square;
    const error = Math.hypot(pr - zr, pi - zi) / Math.hypot(zr, zi);
    assert.ok(error < 0.04, `${f} Hz : ${(error * 100).toFixed(2)} %`);
  }
});
