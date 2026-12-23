import * as THREE from '../lib/three.module.js';

const M = 0.001;
const AROUND = 72;

const flat = new Map();
function cutFace(material) {
  if (!flat.has(material)) {
    const copy = material.clone();
    copy.clippingPlanes = null;
    copy.polygonOffset = true;
    copy.polygonOffsetFactor = -3;
    copy.polygonOffsetUnits = -3;
    flat.set(material, copy);
  }
  return flat.get(material);
}

function lathe(points, material, travel) {
  const make = (offset) => new THREE.LatheGeometry(points.map(([r, z, share = 0]) => new THREE.Vector2(r * M, (z + offset * share) * M)), AROUND);
  const geometry = make(0);
  if (travel) {
    const far = make(10);
    geometry.morphAttributes.position = [far.attributes.position];
    geometry.morphAttributes.normal = [far.attributes.normal];
  }
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  if (travel) mesh.morphTargetInfluences = [0];
  return mesh;
}

export class Speaker {
  constructor(materials) {
    this.materials = materials;
    this.group = new THREE.Group();
    this.turn = new THREE.Group();
    this.turn.rotation.z = 0;
    this.group.add(this.turn);
    this.sections = new THREE.Group();
    this.sliding = new THREE.Group();
    this.mask = new THREE.Group();
    this.moving = [];
    this.key = '';
    this.z = 0;
  }

  section(points, material, slides) {
    for (const sign of [-1, 1]) {
      const shape = new THREE.Shape(points.map(([r, z]) => new THREE.Vector2(r * sign * M, z * M)));
      const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), cutFace(material));
      mesh.receiveShadow = true;
      (slides ? this.sliding : this.sections).add(mesh);
    }
  }

  build(driver, flush, thickness) {
    const key = [driver.id, driver.outer, driver.cutout, driver.depth, driver.sd, driver.coil, driver.magnet, flush, thickness].join('|');
    if (key === this.key) return;
    this.key = key;
    const { turn, materials } = this;
    turn.traverse((child) => child.geometry?.dispose());
    turn.clear();
    this.sections.clear();
    this.sliding.clear();
    this.sections.add(this.sliding);
    turn.add(this.sections);
    this.moving = [];
    const solid = (points, material) => {
      turn.add(lathe(points, material === materials.frame ? material : materials.coated));
      this.section(points, material, false);
    };

    this.deep = driver.depth - (flush ? thickness : 0);
    this.wide = driver.outer;
    const outer = driver.outer / 2;
    const cut = driver.cutout / 2 - 1.5;
    const rim = Math.min(cut - 6, Math.sqrt((driver.sd * 100) / Math.PI) - 4);
    const coil = (driver.coil ?? 100) / 2;
    const deep = driver.depth;
    const back = flush ? -thickness : 0;
    const throat = back + deep * 0.45;
    const plate = back + deep * 0.56;
    const end = back + deep;
    const magnet = (driver.magnet ?? driver.cutout * 0.52) / 2;
    const spider = back + deep * 0.5;
    const top = 9;

    const flange = [
      [cut - 3, back + 1],
      [cut - 3, back - 5],
      [cut + 3, back - 7],
      [outer - 3, back - 7],
      [outer, back - 5],
      [outer, back + 0.2],
      [cut - 3, back + 1],
    ];
    solid(flange, materials.frame);

    const wall = [
      [cut - 2, back - 1],
      [cut - 5, back + 14],
      [magnet * 0.98 + (cut - magnet) * 0.12, plate - 14],
      [magnet * 0.98, plate],
      [magnet * 0.98 - 5, plate],
      [magnet * 0.98 + (cut - magnet) * 0.12 - 5, plate - 14],
      [cut - 9, back + 14],
      [cut - 6, back - 1],
    ];
    const ribs = 8;
    for (let i = 0; i < ribs; i++) {
      const spread = 0.2;
      const rib = new THREE.LatheGeometry(wall.map(([r, z]) => new THREE.Vector2(r * M, z * M)), 6, ((i + 0.5) / ribs) * Math.PI * 2 - spread / 2 + Math.PI / 2, spread);
      const mesh = new THREE.Mesh(rib, materials.frame);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      turn.add(mesh);
    }

    const steel = 0.06 * deep + 4;
    solid(
      [
        [coil + 2.4, plate],
        [magnet, plate],
        [magnet + 1.5, plate + 1.5],
        [magnet + 1.5, plate + steel],
        [coil + 2.4, plate + steel],
        [coil + 2.4, plate],
      ],
      materials.steel,
    );
    solid(
      [
        [coil + 9, plate + steel],
        [magnet - 3, plate + steel],
        [magnet - 3, end - steel],
        [coil + 9, end - steel],
        [coil + 9, plate + steel],
      ],
      materials.magnet,
    );
    solid(
      [
        [9, plate - 2],
        [coil - 2.6, plate - 2],
        [coil - 2.6, end - steel],
        [magnet, end - steel],
        [magnet + 1.5, end - steel + 1.5],
        [magnet - 6, end],
        [9, end],
        [9, plate - 2],
      ],
      materials.steel,
    );

    const add = (points, material, rigid) => {
      const mesh = lathe(points, material, true);
      this.moving.push(mesh);
      turn.add(mesh);
      if (rigid) this.section(points, material, true);
    };
    const roll = [];
    const waves = 2;
    const steps = 20;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      roll.push([rim + (cut - 4 - rim) * t, back + 1 - Math.abs(Math.sin(t * Math.PI * waves)) * 6.5, 1 - t]);
    }
    for (let i = steps; i >= 0; i--) {
      const t = i / steps;
      roll.push([rim + (cut - 4 - rim) * t, back + 2.8 - Math.abs(Math.sin(t * Math.PI * waves)) * 6.5, 1 - t]);
    }
    add(roll, materials.surround);
    const cone = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      cone.push([rim + 3 + (coil - rim - 3) * t, back + 1 + (throat - back - 1) * (t + 0.16 * Math.sin(t * Math.PI)), 1]);
    }
    for (let i = 14; i >= 0; i--) cone.push([cone[i][0] + 0.6, cone[i][1] + 2.4, 1]);
    add(cone, materials.cone, true);
    const cap = [];
    for (let i = 0; i <= 10; i++) {
      const t = (i / 10) * (Math.PI / 2);
      cap.push([coil * 1.12 * Math.sin(t), throat - 6 - coil * 0.34 * Math.cos(t), 1]);
    }
    for (let i = 10; i >= 0; i--) cap.push([cap[i][0], cap[i][1] + 1.6, 1]);
    add(cap, materials.cap, true);
    this.mask.traverse((child) => child.geometry?.dispose());
    this.mask.clear();
    const veil = [...cone.slice(0, 15).map(([r, z]) => [r, z]), ...cone.slice(0, 15).reverse().map(([r, z]) => [-r, z])];
    this.hollow = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(veil.map(([r, z]) => new THREE.Vector2(r * M, z * M)))), new THREE.MeshBasicMaterial());
    this.mask.add(this.hollow);
    add(
      [
        [coil - 0.9, throat - 3, 1],
        [coil + 0.9, throat - 3, 1],
        [coil + 0.9, plate - top, 1],
        [coil - 0.9, plate - top, 1],
        [coil - 0.9, throat - 3, 1],
      ],
      materials.former,
      true,
    );
    add(
      [
        [coil - 1.3, plate - top, 1],
        [coil + 1.5, plate - top, 1],
        [coil + 1.5, plate + steel + top, 1],
        [coil - 1.3, plate + steel + top, 1],
        [coil - 1.3, plate - top, 1],
      ],
      materials.copper,
      true,
    );
    const cloth = [];
    const outside = magnet * 0.98 + (cut - magnet) * 0.2 - 4;
    for (let i = 0; i <= 28; i++) {
      const t = i / 28;
      cloth.push([coil + 1 + (outside - coil - 1) * t, spider + Math.sin(t * Math.PI * 12) * 2.3, 1 - t]);
    }
    for (let i = 28; i >= 0; i--) cloth.push([cloth[i][0], cloth[i][1] + 1, cloth[i][2]]);
    add(cloth, materials.spider);
  }

  place(mount, z = 0) {
    this.z = z;
    const { group, turn } = this;
    const [cx, cy] = mount.center;
    const [ax, ay] = mount.axis;
    const base = mount.board.t / 2;
    group.position.set((cx + ax * base) * M, (cy + ay * base) * M, z * M);
    turn.rotation.set(0, 0, Math.atan2(ay, ax) - Math.PI / 2);
    this.mask.position.copy(group.position);
    this.mask.rotation.copy(turn.rotation);
  }

  slice(z) {
    const near = Math.abs(z - this.z) < 16;
    this.sections.position.z = (z - this.z) * M;
    this.sections.visible = near;
    this.mask.position.z = z * M + 0.0003;
    this.mask.visible = near && this.group.visible;
  }

  travel(millimetres) {
    this.sliding.position.y = millimetres * M;
    if (this.hollow) this.hollow.position.y = millimetres * M;
    for (const mesh of this.moving) mesh.morphTargetInfluences[0] = millimetres / 10;
  }
}
