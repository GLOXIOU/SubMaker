import * as THREE from '../lib/three.module.js';
import { birchFace, paintBump, plyEdge } from './textures.js';
import { Speaker } from './driver.js';
import { lanes } from '../core/cabinet.js';

const M = 0.001;
const PLY = 0.42;
const GRAIN = 1.1;

export class Body {
  constructor(stage) {
    this.stage = stage;
    this.group = new THREE.Group();
    stage.scene.add(this.group);
    this.slice = stage.slice;
    const clip = { clippingPlanes: [this.slice], clipShadows: true };
    const ply = plyEdge();
    const bump = paintBump();
    bump.repeat.set(9, 9);
    const solid = (options) => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, ...clip, ...options });
    this.materials = {
      paint: solid({ color: 0x111112, roughness: 0.66, metalness: 0, bumpMap: bump, bumpScale: 0.35 }),
      inside: solid({ color: 0x18181a, roughness: 0.86, metalness: 0 }),
      ply: solid({ map: ply, roughness: 0.62 }),
      birch: solid({ map: birchFace(), roughness: 0.58 }),
      frame: solid({ color: 0x3b3b3e, roughness: 0.5, metalness: 0.35 }),
      coated: solid({ color: 0x232325, roughness: 0.5, metalness: 0.3 }),
      steel: solid({ color: 0xaeb1b4, roughness: 0.5, metalness: 0.2 }),
      magnet: solid({ color: 0x4c4d50, roughness: 0.68, metalness: 0.1 }),
      surround: solid({ color: 0x4a4a4c, roughness: 0.9 }),
      cone: solid({ color: 0x5b5b5e, roughness: 0.92 }),
      cap: solid({ color: 0x67676a, roughness: 0.85 }),
      former: solid({ color: 0xd9d3c6, roughness: 0.7 }),
      copper: solid({ color: 0xc87a45, roughness: 0.45, metalness: 0.35 }),
      spider: solid({ color: 0xb58b4b, roughness: 0.9 }),
    };
    this.cap = new THREE.MeshStandardMaterial({ map: ply, roughness: 0.62, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.boards = new Map();
    this.sides = [this.panel(), this.panel()];
    this.caps = new THREE.Group();
    this.group.add(this.caps);
    this.braces = new THREE.Group();
    this.group.add(this.braces);
    this.speakers = [new Speaker(this.materials), new Speaker(this.materials)];
    for (const speaker of this.speakers) {
      stage.masks.add(speaker.mask);
      this.group.add(speaker.group);
    }
    this.copies = new THREE.Group();
    stage.scene.add(this.copies);
    this.spread = 1;
    this.cut = 0;
    this.offset = 0;
  }

  panel() {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), [this.materials.paint, this.materials.ply]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    return mesh;
  }

  boardMesh(id) {
    let mesh = this.boards.get(id);
    if (!mesh) {
      mesh = this.panel();
      this.boards.set(id, mesh);
    }
    return mesh;
  }

  static prism(quad, low, high, painted) {
    const positions = [];
    const normals = [];
    const uvs = [];
    const groups = [[], []];
    const face = (corners, coordinates, slot) => {
      const start = positions.length / 3;
      const [a, b, c] = corners.map((p) => new THREE.Vector3(...p));
      const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
      corners.forEach((p, i) => {
        positions.push(...p);
        normals.push(normal.x, normal.y, normal.z);
        uvs.push(...coordinates[i]);
      });
      groups[slot].push(start, start + 1, start + 2, start, start + 2, start + 3);
    };
    const [q0, q1, q2, q3] = quad;
    const wide = (high - low) / PLY;
    const run = (p) => p[0] / GRAIN;
    face([[...q0, high], [...q0, low], [...q1, low], [...q1, high]], [[run(q0), 0], [run(q0), wide], [run(q1), wide], [run(q1), 0]], 0);
    face([[...q3, low], [...q3, high], [...q2, high], [...q2, low]], [[run(q3), wide], [run(q3), 0], [run(q2), 0], [run(q2), wide]], 0);
    face([[...q0, low], [...q0, high], [...q3, high], [...q3, low]], [[0, 0], [wide, 0], [wide, 1], [0, 1]], painted.start ? 0 : 1);
    face([[...q1, high], [...q1, low], [...q2, low], [...q2, high]], [[0, 0], [wide, 0], [wide, 1], [0, 1]], painted.end ? 0 : 1);
    face([[...q0, high], [...q1, high], [...q2, high], [...q3, high]], [[q0[0] / PLY, 0], [q1[0] / PLY, 0], [q2[0] / PLY, 1], [q3[0] / PLY, 1]], 1);
    face([[...q1, low], [...q0, low], [...q3, low], [...q2, low]], [[q1[0] / PLY, 0], [q0[0] / PLY, 0], [q3[0] / PLY, 1], [q2[0] / PLY, 1]], 1);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex([...groups[0], ...groups[1]]);
    geometry.addGroup(0, groups[0].length, 0);
    geometry.addGroup(groups[0].length, groups[1].length, 1);
    return geometry;
  }

  static pierced(quad, low, high, hole, rows) {
    const thick = quad[2][1] - quad[1][1];
    const left = Math.min(quad[0][0], quad[3][0]);
    const right = Math.max(quad[1][0], quad[2][0]);
    const shape = new THREE.Shape([new THREE.Vector2(left, low), new THREE.Vector2(right, low), new THREE.Vector2(right, high), new THREE.Vector2(left, high)]);
    for (const z of rows) {
      const ring = new THREE.Path();
      ring.absarc(hole.x, z * M, hole.radius, 0, Math.PI * 2, true);
      shape.holes.push(ring);
    }
    const cover = {
      generateTopUV: (_, v, a, b, c) => [a, b, c].map((i) => new THREE.Vector2(v[3 * i] / GRAIN, v[3 * i + 1] / PLY)),
      generateSideWallUV: (_, v, a, b, c, d) => {
        const run = (i) => (Math.abs(v[3 * a] - v[3 * b]) > Math.abs(v[3 * a + 1] - v[3 * b + 1]) ? v[3 * i] : v[3 * i + 1]) / PLY;
        return [a, b, c, d].map((i) => new THREE.Vector2(run(i), v[3 * i + 2] / thick));
      },
    };
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false, curveSegments: 64, UVGenerator: cover });
    geometry.rotateX(Math.PI / 2);
    geometry.translate(0, thick / 2, 0);
    const { position } = geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      const share = position.getY(i) / thick + 0.5;
      if (position.getX(i) < left + 1e-5) position.setX(i, quad[0][0] + (quad[3][0] - quad[0][0]) * share);
      else if (position.getX(i) > right - 1e-5) position.setX(i, quad[1][0] + (quad[2][0] - quad[1][0]) * share);
    }
    return geometry;
  }

  static local(board) {
    const middle = [(board.a[0] + board.b[0]) / 2, (board.a[1] + board.b[1]) / 2];
    return {
      middle,
      quad: board.quad.map((p) => {
        const dx = p[0] - middle[0];
        const dy = p[1] - middle[1];
        return [(dx * board.dir[0] + dy * board.dir[1]) * M, (dx * board.normal[0] + dy * board.normal[1]) * M];
      }),
      angle: Math.atan2(board.dir[1], board.dir[0]),
    };
  }

  update(geometry, driver) {
    this.geometry = geometry;
    this.offset = -(this.anchor ?? geometry.depth) / 2;
    this.group.position.x = this.offset * M;
    this.stage.masks.position.x = this.offset * M;
    const half = (geometry.width / 2) * M;
    const t = geometry.thickness * M;
    const kept = new Set();
    this.caps.traverse((child) => child.geometry?.dispose());
    this.caps.clear();
    for (const board of geometry.boards) {
      kept.add(board.id);
      const mesh = this.boardMesh(board.id);
      const { middle, quad, angle } = Body.local(board);
      mesh.geometry.dispose();
      const shell = board.role === 'shell';
      const mount = geometry.mount?.board === board ? geometry.mount : null;
      const hole = mount && { x: (mount.at - board.length / 2) * M, radius: (driver.cutout / 2) * M };
      mesh.geometry = hole ? Body.pierced(quad, -half, half, hole, lanes(geometry)) : Body.prism(quad, -half, half, { start: false, end: shell });
      mesh.position.set(middle[0] * M, middle[1] * M, 0);
      mesh.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), angle);
      mesh.userData.home = { position: mesh.position.clone(), quaternion: mesh.quaternion.clone() };
      const pieces = hole
        ? [
            [quad[0], [hole.x - hole.radius, quad[0][1]], [hole.x - hole.radius, quad[3][1]], quad[3]],
            [[hole.x + hole.radius, quad[1][1]], quad[1], quad[2], [hole.x + hole.radius, quad[2][1]]],
          ]
        : [quad];
      for (const piece of pieces) {
        const cap = new THREE.BufferGeometry();
        cap.setAttribute('position', new THREE.Float32BufferAttribute(piece.flatMap((p) => [p[0], p[1], 0]), 3));
        cap.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
        cap.setAttribute('uv', new THREE.Float32BufferAttribute(piece.flatMap((p, i) => [p[0] / PLY, i > 1 ? 1 : 0]), 2));
        cap.setIndex([0, 1, 2, 0, 2, 3]);
        const face = new THREE.Mesh(cap, this.cap);
        face.receiveShadow = true;
        face.position.copy(mesh.position);
        face.quaternion.copy(mesh.quaternion);
        face.userData = { id: board.id, home: mesh.position.clone() };
        this.caps.add(face);
      }
    }
    for (const [id, mesh] of this.boards) {
      if (kept.has(id)) continue;
      this.group.remove(mesh);
      mesh.geometry.dispose();
      this.boards.delete(id);
    }
    const w = geometry.depth * M;
    const h = geometry.height * M;
    this.sides.forEach((mesh, i) => {
      mesh.geometry.dispose();
      const z = i ? half : -half - t;
      mesh.geometry = Body.side(w, h, t);
      mesh.position.set(w / 2, h / 2, z + t / 2);
      mesh.quaternion.identity();
      mesh.userData.home = { position: mesh.position.clone(), quaternion: mesh.quaternion.clone() };
    });
    this.braces.traverse((child) => child.geometry?.dispose());
    this.braces.clear();
    for (const brace of geometry.braces) {
      const shape = new THREE.Shape(brace.points.map(([x, y]) => new THREE.Vector2(x * M, y * M)));
      const thick = (brace.t ?? geometry.thickness) * M;
      const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false }), this.materials.inside);
      mesh.position.z = -thick / 2;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.braces.add(mesh);
    }
    const rows = geometry.mount ? lanes(geometry) : [];
    this.speakers.forEach((speaker, i) => {
      speaker.group.visible = i < rows.length;
      if (i >= rows.length) return;
      speaker.build(driver, geometry.mount.outward, geometry.mount.board.t);
      speaker.place(geometry.mount, rows[i]);
      speaker.travel(0);
    });
    this.setCut(this.cut);
    const { stage } = this;
    stage.center.set(0, h / 2, 0);
    this.reach = Math.hypot(w, h, 2 * half) * 0.62 + 0.15;
    stage.reach = this.reach;
    stage.refresh();
  }

  assemble(progress) {
    const meshes = [this.sides[0], ...this.boards.values()];
    const span = 5;
    const share = (i) => Math.min(1, Math.max(0, (progress * (meshes.length + span) - i) / span));
    const offsets = new Map();
    meshes.forEach((mesh, i) => {
      const t = share(i);
      const rest = (1 - t) ** 3;
      const lift = new THREE.Vector3(0.1 * (i % 2 ? 1 : -1), 0.5, 0.35).multiplyScalar(rest);
      mesh.visible = t > 0;
      mesh.position.copy(mesh.userData.home.position).add(lift);
      offsets.set(mesh, { lift, visible: t > 0 });
    });
    for (const cap of this.caps.children) {
      const { lift, visible } = offsets.get(this.boards.get(cap.userData.id));
      cap.visible = visible;
      cap.position.copy(cap.userData.home).add(lift);
    }
    const late = progress > 0.92;
    this.speakers.forEach((speaker, i) => {
      speaker.group.visible = late && !!this.geometry.mount && i < this.geometry.drivers;
      speaker.mask.visible = speaker.group.visible && Math.abs(this.cut - speaker.z) < 16;
    });
    this.braces.visible = late;
    this.stage.refresh();
  }

  grid(count) {
    const columns = count >= 8 ? 4 : count >= 4 ? 2 : 1;
    return { columns, rows: Math.ceil(count / columns) };
  }

  stack(count, share) {
    const { columns, rows } = this.grid(count);
    const { height, width, thickness } = this.geometry;
    const wide = (width + 2 * thickness) * M + 0.004;
    const tall = height * M + 0.002;
    this.copies.clear();
    this.group.position.z = 0;
    this.spread = Math.max(columns, rows);
    this.stage.refresh();
    if (share <= 0.01 || count < 2) return;
    this.group.position.z = -((columns - 1) / 2) * wide * share;
    for (let i = 1; i < count; i++) {
      const copy = this.group.clone();
      const column = Math.floor(i / rows);
      const row = i % rows;
      const late = 1 - (1 - share) ** 2;
      copy.position.set(this.group.position.x, row * tall + (1 - late) * 0.6 * (row + 1), (column - (columns - 1) / 2) * wide * share);
      copy.visible = share > 0.3;
      this.copies.add(copy);
    }
  }

  pieces() {
    const { geometry } = this;
    const list = new Map([
      ['side:left', this.sides[0]],
      ['side:right', this.sides[1]],
      ...this.boards,
    ]);
    this.braces.children.forEach((mesh, i) => list.set(`brace:${i}`, mesh));
    return { list, geometry };
  }

  static side(w, h, t) {
    const quad = [
      [-w / 2, -h / 2],
      [w / 2, -h / 2],
      [w / 2, h / 2],
      [-w / 2, h / 2],
    ];
    const positions = [];
    const normals = [];
    const uvs = [];
    const groups = [[], []];
    const add = (corners, normal, coordinates, slot) => {
      const start = positions.length / 3;
      corners.forEach((p, i) => {
        positions.push(...p);
        normals.push(...normal);
        uvs.push(...coordinates[i]);
      });
      groups[slot].push(start, start + 1, start + 2, start, start + 2, start + 3);
    };
    for (const sign of [-1, 1]) {
      const z = (sign * t) / 2;
      const corners = quad.map((p) => [...p, z]);
      if (sign < 0) corners.reverse();
      add(corners, [0, 0, sign], corners.map((p) => [p[0] / PLY, p[1] / PLY]), 0);
    }
    const edge = (a, b, normal, slot) => {
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      add([[...a, t / 2], [...a, -t / 2], [...b, -t / 2], [...b, t / 2]], normal, [[0, 1], [0, 0], [length / PLY, 0], [length / PLY, 1]], slot);
    };
    edge(quad[0], quad[1], [0, -1, 0], 0);
    edge(quad[1], quad[2], [1, 0, 0], 0);
    edge(quad[2], quad[3], [0, 1, 0], 0);
    edge(quad[3], quad[0], [-1, 0, 0], 1);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex([...groups[0], ...groups[1]]);
    geometry.addGroup(0, groups[0].length, 0);
    geometry.addGroup(groups[0].length, groups[1].length, 1);
    return geometry;
  }

  setCut(z) {
    this.cut = z;
    const closed = this.geometry && z > this.geometry.width / 2 + this.geometry.thickness + 1;
    this.slice.constant = closed ? 100 : z * M + 0.0004;
    this.caps.position.z = z * M;
    this.caps.visible = this.geometry ? z < this.geometry.width / 2 - 0.01 : false;
    for (const speaker of this.speakers) speaker.slice(z);
    this.stage.refresh();
  }

  travel(millimetres) {
    for (const speaker of this.speakers) if (speaker.group.visible) speaker.travel(millimetres);
    this.stage.refresh();
  }
}
