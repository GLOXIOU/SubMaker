import * as THREE from '../lib/three.module.js';

function noise(seed) {
  const table = new Float32Array(4096);
  let state = seed;
  for (let i = 0; i < table.length; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    table[i] = state / 4294967296;
  }
  const at = (x, y) => table[(x * 73 + y * 1511) & 4095];
  const ease = (t) => t * t * (3 - 2 * t);
  return (x, y, wrapX, wrapY) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = ease(x - ix);
    const fy = ease(y - iy);
    const x0 = ((ix % wrapX) + wrapX) % wrapX;
    const y0 = ((iy % wrapY) + wrapY) % wrapY;
    const x1 = (x0 + 1) % wrapX;
    const y1 = (y0 + 1) % wrapY;
    const top = at(x0, y0) * (1 - fx) + at(x1, y0) * fx;
    const low = at(x0, y1) * (1 - fx) + at(x1, y1) * fx;
    return top * (1 - fy) + low * fy;
  };
}

function paint(width, height, shade) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  const image = context.createImageData(width, height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b] = shade(x, y);
      const i = (y * width + x) * 4;
      image.data[i] = r;
      image.data[i + 1] = g;
      image.data[i + 2] = b;
      image.data[i + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  return canvas;
}

function textureFrom(canvas, { color = true, repeatY = true } = {}) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = repeatY ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  texture.anisotropy = 12;
  if (color) texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const blend = (a, b, t) => a.map((value, i) => value + (b[i] - value) * t);

export function birchFace() {
  const soft = noise(11);
  const fine = noise(29);
  return textureFrom(
    paint(1024, 512, (x, y) => {
      const bend = soft(x / 256, y / 128, 4, 4) * 26;
      const band = soft((x + 40) / 340.33, (y + bend) / 16, 3, 32);
      const grain = fine(x / 64, (y + bend) / 1.9, 16, 269);
      const fleck = fine(x / 9, y / 1.6, 113, 320);
      let color = blend([233, 210, 170], [214, 183, 136], band * 0.75);
      color = blend(color, [196, 160, 112], Math.max(0, grain - 0.62) * 0.75);
      if (fleck > 0.93) color = blend(color, [150, 112, 72], 0.35);
      return color;
    }),
  );
}

export function plyEdge(layers = 7) {
  const grain = noise(53);
  const height = 112;
  return textureFrom(
    paint(1024, height, (x, y) => {
      const place = (y / height) * layers;
      const layer = Math.min(layers - 1, Math.floor(place));
      const within = place - layer;
      const across = layer % 2 === 1;
      const speckle = grain(x / (across ? 2.2 : 26), y / (across ? 5 : 2.4), across ? 465 : 39, 47);
      let color = across ? blend([190, 145, 92], [152, 108, 62], speckle) : blend([240, 219, 181], [224, 197, 152], speckle);
      const edge = Math.min(within, 1 - within);
      if (edge < 0.09) color = blend(color, [112, 78, 44], 0.55 * (1 - edge / 0.09));
      return color;
    }),
    { repeatY: false },
  );
}

export function paintBump() {
  const coarse = noise(71);
  const fine = noise(97);
  return textureFrom(
    paint(512, 512, (x, y) => {
      const value = 90 + coarse(x / 6, y / 6, 85, 85) * 90 + fine(x / 2, y / 2, 256, 256) * 75;
      return [value, value, value];
    }),
    { color: false },
  );
}
