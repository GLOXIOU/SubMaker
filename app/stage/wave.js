import * as THREE from '../lib/three.module.js';

const M = 0.001;
const COLUMNS = 1024;
export const BANDS = 40;

const VERTEX = `
precision highp sampler2D;
uniform sampler2D field;
uniform vec2 waves[${BANDS}];
uniform int bands;
uniform int stride;
attribute float place;
attribute float fade;
varying float pressure;
varying float veil;
void main() {
  int index = int(place + 0.5);
  float sum = 0.0;
  for (int b = 0; b < bands; b++) {
    vec2 value = texelFetch(field, ivec2(index % ${COLUMNS}, index / ${COLUMNS} + b * stride), 0).rg;
    sum += value.x * waves[b].x - value.y * waves[b].y;
  }
  pressure = sum;
  veil = fade;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
}`;

const FRAGMENT = `
uniform float night;
uniform float strength;
uniform float open;
uniform float boost;
varying float pressure;
varying float veil;

vec3 decode(vec3 c) {
  return pow(c, vec3(2.2));
}

void main() {
  float size = 1.0 - exp(-abs(pressure) * boost);
  float push = smoothstep(-0.02, 0.02, pressure);
  vec3 warm = mix(vec3(0.86, 0.20, 0.10), vec3(1.0, 0.62, 0.42), smoothstep(0.45, 0.95, size));
  vec3 cold = mix(vec3(0.10, 0.34, 0.86), vec3(0.50, 0.76, 1.0), smoothstep(0.45, 0.95, size));
  vec3 color = mix(cold, warm, push);
  float level = size * 14.0;
  float width = max(fwidth(level), 1e-4);
  float ring = 1.0 - smoothstep(0.5, 1.4, abs(fract(level - 0.5) - 0.5) / width);
  ring *= smoothstep(0.03, 0.12, size) * (1.0 - smoothstep(0.35, 0.8, width));
  float alpha = mix(smoothstep(0.0, 0.7, size) * 0.94, smoothstep(0.0, 0.85, size) * mix(0.72, 0.62, night), open);
  color = mix(color, mix(vec3(1.0), color * 0.72, open * (1.0 - night)), ring * 0.34);
  alpha = max(alpha, ring * 0.3 * size);
  gl_FragColor = vec4(color, alpha * veil * strength);
}`;

function sheet(open, boost) {
  const material = new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      field: { value: null },
      waves: { value: Array.from({ length: BANDS }, () => new THREE.Vector2()) },
      bands: { value: 1 },
      stride: { value: 1 },
      night: { value: 0 },
      strength: { value: 1 },
      open: { value: open },
      boost: { value: boost },
    },
  });
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
  mesh.frustumCulled = false;
  return mesh;
}

export class Wave {
  constructor(stage) {
    this.stage = stage;
    this.group = new THREE.Group();
    stage.front.add(this.group);
    this.inside = sheet(0, 1.35);
    this.outside = sheet(1, 2.6);
    this.ground = sheet(1, 9);
    this.ground.renderOrder = -1;
    this.group.add(this.ground, this.outside, this.inside);
    this.sheets = [this.inside, this.outside, this.ground];
    this.texture = null;
    this.phase = 0;
    this.gain = 1;
  }

  shape(result, geometry) {
    const inside = result.nodes.length / 2;
    const front = result.front.points.length / 3;
    const ground = result.ground.points.length / 3;
    const reach = 1250;
    const [mx, my] = result.middle;
    const set = (mesh, points, step, start, count, triangles, fade) => {
      const positions = new Float32Array(count * 3);
      const places = new Float32Array(count);
      const fades = new Float32Array(count);
      for (let i = 0; i < count; i++) {
        const x = points[step * i];
        const y = points[step * i + 1];
        const z = step === 3 ? points[3 * i + 2] : 0;
        positions[3 * i] = x * M;
        positions[3 * i + 1] = y * M;
        positions[3 * i + 2] = z * M;
        places[i] = start + i;
        fades[i] = fade(x, y, z);
      }
      mesh.geometry.dispose();
      const buffer = new THREE.BufferGeometry();
      buffer.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      buffer.setAttribute('place', new THREE.BufferAttribute(places, 1));
      buffer.setAttribute('fade', new THREE.BufferAttribute(fades, 1));
      buffer.setIndex(new THREE.BufferAttribute(Uint32Array.from(triangles), 1));
      mesh.geometry = buffer;
    };
    const ease = (t) => 1 - Math.min(1, Math.max(0, t)) ** 2 * (3 - 2 * Math.min(1, Math.max(0, t)));
    set(this.inside, result.nodes, 2, 0, inside, result.triangles, () => 1);
    const wedge = (x, y) => (y <= geometry.height ? 1 : Math.min(1, Math.max(0, (mx - x) / (y - geometry.height) / 1.6)));
    set(this.outside, result.front.points, 3, inside, front, result.front.triangles, (x, y) => ease(Math.hypot((x - mx) / reach, (y - my) / (reach * 0.82))) * wedge(x, y));
    set(this.ground, result.ground.points, 3, inside + front, ground, result.ground.triangles, (x, _, z) => ease(Math.hypot(x, z) / 5000) ** 1.4);
    this.total = inside + front + ground;
    this.group.position.x = (-geometry.depth / 2) * M;
    this.ground.position.set(geometry.recess * M, 0.0015, 0);
  }

  load(field, bands = 1) {
    const stride = Math.ceil(this.total / COLUMNS);
    const height = stride * bands;
    if (!this.texture || this.texture.image.height !== height) {
      this.texture?.dispose();
      this.texture = new THREE.DataTexture(new Float32Array(COLUMNS * height * 2), COLUMNS, height, THREE.RGFormat, THREE.FloatType);
      this.texture.minFilter = THREE.NearestFilter;
      this.texture.magFilter = THREE.NearestFilter;
      this.texture.generateMipmaps = false;
    }
    const { data } = this.texture.image;
    for (let b = 0; b < bands; b++) data.set(field.subarray(b * this.total * 2, (b + 1) * this.total * 2), b * stride * COLUMNS * 2);
    this.texture.needsUpdate = true;
    for (const { material } of this.sheets) {
      material.uniforms.field.value = this.texture;
      material.uniforms.bands.value = bands;
      material.uniforms.stride.value = stride;
    }
  }

  drive(waves) {
    for (const { material } of this.sheets) waves.forEach(([re, im], i) => material.uniforms.waves.value[i].set(re, im));
  }

  look({ night, inside, outside, ground, z }) {
    const strengths = [inside, outside, ground];
    this.sheets.forEach((mesh, i) => {
      mesh.material.uniforms.night.value = night;
      mesh.material.uniforms.strength.value = strengths[i];
      mesh.visible = strengths[i] > 0.002 && !!this.texture;
    });
    this.inside.position.z = z * M - 0.0004;
    this.outside.position.z = z * M - 0.0004;
  }
}
