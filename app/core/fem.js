export function regions(count, triangles) {
  const parent = Int32Array.from({ length: count }, (_, i) => i);
  const find = (i) => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  for (let t = 0; t < triangles.length; t += 3) {
    const a = find(triangles[t]);
    const b = find(triangles[t + 1]);
    const c = find(triangles[t + 2]);
    parent[b] = a;
    parent[find(c)] = a;
  }
  const label = new Int32Array(count);
  for (let i = 0; i < count; i++) label[i] = find(i);
  return label;
}

function ordering(count, triangles) {
  const sets = Array.from({ length: count }, () => new Set());
  for (let t = 0; t < triangles.length; t += 3) {
    const [i, j, k] = [triangles[t], triangles[t + 1], triangles[t + 2]];
    sets[i].add(j).add(k);
    sets[j].add(i).add(k);
    sets[k].add(i).add(j);
  }
  const neighbours = sets.map((set) => [...set]);
  const walk = (start, visited) => {
    const order = [start];
    visited[start] = 1;
    for (let head = 0; head < order.length; head++) {
      const next = neighbours[order[head]].filter((n) => !visited[n]);
      next.sort((a, b) => neighbours[a].length - neighbours[b].length);
      for (const n of next) {
        visited[n] = 1;
        order.push(n);
      }
    }
    return order;
  };
  const done = new Uint8Array(count);
  const result = [];
  for (let i = 0; i < count; i++) {
    if (done[i]) continue;
    let start = i;
    for (let pass = 0; pass < 3; pass++) {
      const visited = Uint8Array.from(done);
      const order = walk(start, visited);
      start = order[order.length - 1];
    }
    result.push(...walk(start, done));
  }
  return result.reverse();
}

export class Field {
  constructor(nodes, triangles, widths) {
    const count = nodes.length / 2;
    const order = ordering(count, triangles);
    const position = new Int32Array(count);
    order.forEach((node, place) => (position[node] = place));
    const first = Int32Array.from({ length: count }, (_, i) => i);
    for (let t = 0; t < triangles.length; t += 3) {
      const a = position[triangles[t]];
      const b = position[triangles[t + 1]];
      const c = position[triangles[t + 2]];
      const low = Math.min(a, b, c);
      if (low < first[a]) first[a] = low;
      if (low < first[b]) first[b] = low;
      if (low < first[c]) first[c] = low;
    }
    const start = new Int32Array(count + 1);
    for (let i = 0; i < count; i++) start[i + 1] = start[i] + (i - first[i]) + 1;
    const total = start[count];
    this.count = count;
    this.position = position;
    this.first = first;
    this.start = start;
    this.stiffness = new Float64Array(total);
    this.mass = new Float64Array(total);
    this.edge = new Float64Array(total);
    this.real = new Float64Array(total);
    this.imaginary = new Float64Array(total);
    this.nodes = nodes;

    for (let t = 0, e = 0; t < triangles.length; t += 3, e++) {
      const n = [triangles[t], triangles[t + 1], triangles[t + 2]];
      const x = n.map((i) => nodes[2 * i] / 1000);
      const y = n.map((i) => nodes[2 * i + 1] / 1000);
      const area = ((x[1] - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (y[1] - y[0])) / 2;
      const b = [y[1] - y[2], y[2] - y[0], y[0] - y[1]];
      const c = [x[2] - x[1], x[0] - x[2], x[1] - x[0]];
      const w = widths[e] / 1000;
      for (let i = 0; i < 3; i++) {
        for (let j = 0; j <= i; j++) {
          this.add(this.stiffness, n[i], n[j], (w * (b[i] * b[j] + c[i] * c[j])) / (4 * area));
          this.add(this.mass, n[i], n[j], (w * area * (i === j ? 2 : 1)) / 12);
        }
      }
    }
  }

  add(matrix, i, j, value) {
    const a = this.position[i];
    const b = this.position[j];
    const row = a > b ? a : b;
    const column = a > b ? b : a;
    matrix[this.start[row] + column - this.first[row]] += value;
  }

  addEdge(i, j, width) {
    const length = Math.hypot(this.nodes[2 * i] - this.nodes[2 * j], this.nodes[2 * i + 1] - this.nodes[2 * j + 1]) / 1000;
    const w = width / 1000;
    this.add(this.edge, i, i, (w * length) / 3);
    this.add(this.edge, j, j, (w * length) / 3);
    this.add(this.edge, i, j, (w * length) / 6);
  }

  factor(massReal, massImaginary, edgeReal, edgeImaginary) {
    const { count, first, start, stiffness, mass, edge, real, imaginary } = this;
    for (let i = 0; i < real.length; i++) {
      real[i] = stiffness[i] + massReal * mass[i] + edgeReal * edge[i];
      imaginary[i] = massImaginary * mass[i] + edgeImaginary * edge[i];
    }
    for (let i = 0; i < count; i++) {
      const fi = first[i];
      const si = start[i] - fi;
      for (let j = fi; j < i; j++) {
        const fj = first[j];
        const sj = start[j] - fj;
        let sumReal = real[si + j];
        let sumImaginary = imaginary[si + j];
        for (let k = fi > fj ? fi : fj; k < j; k++) {
          const ar = real[si + k];
          const ai = imaginary[si + k];
          const br = real[sj + k];
          const bi = imaginary[sj + k];
          sumReal -= ar * br - ai * bi;
          sumImaginary -= ar * bi + ai * br;
        }
        real[si + j] = sumReal;
        imaginary[si + j] = sumImaginary;
      }
      let diagonalReal = real[si + i];
      let diagonalImaginary = imaginary[si + i];
      for (let j = fi; j < i; j++) {
        const dj = start[j + 1] - 1;
        const dr = real[dj];
        const di = imaginary[dj];
        const size = dr * dr + di * di;
        const gr = real[si + j];
        const gi = imaginary[si + j];
        const lr = (gr * dr + gi * di) / size;
        const li = (gi * dr - gr * di) / size;
        diagonalReal -= gr * lr - gi * li;
        diagonalImaginary -= gr * li + gi * lr;
        real[si + j] = lr;
        imaginary[si + j] = li;
      }
      real[si + i] = diagonalReal;
      imaginary[si + i] = diagonalImaginary;
    }
  }

  solve(load, scaleReal, scaleImaginary, outReal, outImaginary) {
    const { count, first, start, real, imaginary, position } = this;
    const xr = new Float64Array(count);
    const xi = new Float64Array(count);
    for (const [node, value] of load) {
      xr[position[node]] += value * scaleReal;
      xi[position[node]] += value * scaleImaginary;
    }
    for (let i = 0; i < count; i++) {
      const fi = first[i];
      const si = start[i] - fi;
      let r = xr[i];
      let m = xi[i];
      for (let j = fi; j < i; j++) {
        const lr = real[si + j];
        const li = imaginary[si + j];
        r -= lr * xr[j] - li * xi[j];
        m -= lr * xi[j] + li * xr[j];
      }
      xr[i] = r;
      xi[i] = m;
    }
    for (let i = 0; i < count; i++) {
      const d = start[i + 1] - 1;
      const dr = real[d];
      const di = imaginary[d];
      const size = dr * dr + di * di;
      const r = xr[i];
      const m = xi[i];
      xr[i] = (r * dr + m * di) / size;
      xi[i] = (m * dr - r * di) / size;
    }
    for (let i = count - 1; i >= 0; i--) {
      const fi = first[i];
      const si = start[i] - fi;
      const r = xr[i];
      const m = xi[i];
      for (let j = fi; j < i; j++) {
        const lr = real[si + j];
        const li = imaginary[si + j];
        xr[j] -= lr * r - li * m;
        xi[j] -= lr * m + li * r;
      }
    }
    for (let i = 0; i < count; i++) {
      outReal[i] = xr[position[i]];
      outImaginary[i] = xi[position[i]];
    }
  }
}
