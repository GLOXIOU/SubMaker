import * as THREE from '../lib/three.module.js';

const M = 0.001;
const GAP = 160;
const DARK = new THREE.Color(0x0d0d0e);
const PALE = new THREE.Color(0xffffff);
const smooth = (t) => t * t * t * (t * (6 * t - 15) + 10);

export class Flight {
  constructor(stage, body) {
    this.stage = stage;
    this.body = body;
    this.group = new THREE.Group();
    this.group.visible = false;
    stage.scene.add(this.group);
    const { birch, ply } = body.materials;
    this.skin = birch.clone();
    this.edge = ply.clone();
    this.stock = birch.clone();
    for (const material of [this.skin, this.edge, this.stock]) material.clippingPlanes = null;
    this.stock.color.set(0xb9ab93);
    this.items = [];
    this.labels = [];
  }

  prepare(sheets) {
    this.clear();
    const { list, geometry } = this.body.pieces();
    const count = sheets.length;
    const length = sheets[0].length;
    const width = sheets[0].width;
    let columns = 1;
    let best = Infinity;
    for (let c = 1; c <= count; c++) {
      const rows = Math.ceil(count / c);
      const fit = Math.max((c * (length + GAP)) / 1.75, rows * (width + GAP));
      if (fit < best) {
        best = fit;
        columns = c;
      }
    }
    const rows = Math.ceil(count / columns);
    const total = [columns * length + (columns - 1) * GAP, rows * width + (rows - 1) * GAP];
    this.extent = { width: total[0] * M, depth: total[1] * M };
    const shift = this.body.group.position;
    sheets.forEach((sheet, index) => {
      const left = (index % columns) * (length + GAP) - total[0] / 2;
      const back = Math.floor(index / columns) * (width + GAP) - total[1] / 2;
      const plate = new THREE.Mesh(new THREE.BoxGeometry(length * M, 0.004, width * M), [this.stock, this.stock, this.stock, this.stock, this.stock, this.stock]);
      plate.position.set((left + length / 2) * M, 0.002, (back + width / 2) * M);
      plate.receiveShadow = true;
      plate.castShadow = true;
      this.group.add(plate);
      this.items.push({ mesh: plate, plate: true });
      for (const place of sheet.places) {
        const source = list.get(place.member) ?? list.get(place.part.members[0]);
        if (!source) continue;
        const brace = place.part.role === 'brace';
        const side = place.part.role === 'side';
        const mesh = new THREE.Mesh(source.geometry, brace ? this.skin : [this.skin, this.edge]);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const from = { position: source.position.clone().add(shift), quaternion: source.quaternion.clone() };
        const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), place.turned ? Math.PI / 2 : 0);
        const lay = new THREE.Quaternion();
        if (side || brace) lay.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
        const center = new THREE.Vector3((left + place.x + place.w / 2) * M, 0.005 + (place.part.t / 2) * M, (back + place.y + place.h / 2) * M);
        let quaternion = turn.clone().multiply(lay);
        if (brace) {
          const { axis } = place.part.frame;
          quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.atan2(axis[1], axis[0])));
          source.geometry.computeBoundingBox();
          const inner = source.geometry.attributes.position;
          const box = new THREE.Box3();
          const point = new THREE.Vector3();
          for (let i = 0; i < inner.count; i++) box.expandByPoint(point.fromBufferAttribute(inner, i).applyQuaternion(quaternion));
          center.sub(box.getCenter(new THREE.Vector3()));
        } else if (!side) {
          source.geometry.computeBoundingBox();
          const middle = source.geometry.boundingBox.getCenter(new THREE.Vector3()).applyQuaternion(quaternion);
          center.x -= middle.x;
          center.z -= middle.z;
        }
        this.group.add(mesh);
        this.items.push({ mesh, from, to: { position: center, quaternion } });
        this.labels.push({ part: place.part, x: (left + place.x + place.w / 2) * M, y: 0.03, z: (back + place.y + place.h / 2) * M, w: place.w * M, h: place.h * M });
      }
    });
    this.body.speakers.slice(0, geometry.mount ? geometry.drivers : 0).forEach((source, i) => {
      const speaker = source.group.clone();
      speaker.visible = true;
      const from = { position: speaker.position.clone().add(shift), quaternion: speaker.quaternion.clone() };
      const turn = source.turn.quaternion.clone().invert();
      const down = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
      const wide = source.wide * M;
      this.group.add(speaker);
      this.items.push({ mesh: speaker, from, to: { position: new THREE.Vector3(-this.extent.width / 2 - wide * 0.62, source.deep * M, this.extent.depth / 2 - wide * (0.5 + 1.08 * i)), quaternion: down.multiply(turn) } });
      this.extent.margin = wide * 1.3;
    });
  }

  clear() {
    for (const { mesh, plate } of this.items) {
      if (plate) mesh.geometry.dispose();
      this.group.remove(mesh);
    }
    this.items = [];
    this.labels = [];
  }

  update(progress) {
    this.group.visible = progress > 0;
    this.body.group.visible = progress <= 0;
    if (progress > 0) this.stage.slice.constant = 100;
    const movers = this.items.filter((item) => !item.plate);
    const stagger = Math.min(0.03, 0.45 / Math.max(1, movers.length));
    const span = 1 - stagger * movers.length;
    movers.forEach(({ mesh, from, to }, i) => {
      const t = smooth(Math.min(1, Math.max(0, (progress - i * stagger) / span)));
      mesh.position.lerpVectors(from.position, to.position, t);
      mesh.position.y += Math.sin(Math.PI * t) * 0.55;
      mesh.quaternion.slerpQuaternions(from.quaternion, to.quaternion, t);
    });
    const plates = Math.min(1, progress * 3);
    for (const { mesh, plate } of this.items) if (plate) mesh.scale.set(Math.max(0.001, smooth(plates)), 1, 1);
    this.skin.color.lerpColors(DARK, PALE, Math.min(1, Math.max(0, (progress - 0.12) / 0.45)));
    this.stage.refresh();
  }
}
