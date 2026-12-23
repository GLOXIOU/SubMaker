import * as THREE from '../lib/three.module.js';

const STILL = 224;
const UP = new THREE.Vector3(0, 1, 0);

const PASS = `
varying vec2 place;
void main() {
  place = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const MIX = `
uniform sampler2D before;
uniform sampler2D fresh;
uniform float share;
varying vec2 place;
void main() {
  gl_FragColor = mix(texture2D(before, place), texture2D(fresh, place), share);
}`;

const SHOW = `
uniform sampler2D picture;
uniform float night;
uniform float lamp;
uniform vec2 heart;
uniform float aspect;
varying vec2 place;

vec3 film(vec3 x) {
  x *= 1.05;
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

vec3 encode(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

vec3 decode(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
}

float grain(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

void main() {
  vec4 body = texture2D(picture, place);
  vec2 off = (place - heart) * vec2(aspect, 1.0);
  float far = length(off * vec2(0.82, 1.0));
  vec3 day = mix(vec3(0.800, 0.782, 0.765), vec3(0.612, 0.592, 0.576), smoothstep(0.1, 1.15, far));
  vec3 dark = mix(vec3(0.052, 0.052, 0.057), vec3(0.030, 0.030, 0.034), smoothstep(0.1, 1.0, far));
  vec3 wall = mix(day, dark, night);
  vec3 lit = film(body.rgb * mix(1.0, lamp, night));
  vec3 color = encode(decode(wall) * (1.0 - body.a) + lit);
  color += (grain(gl_FragCoord.xy) - 0.5) / 255.0 * 1.6;
  gl_FragColor = vec4(color, 1.0);
}`;

const fraction = (value) => value - Math.floor(value);

export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.autoClear = false;
    renderer.localClippingEnabled = true;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.setClearColor(0x000000, 0);
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.front = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(20, 1, 0.05, 60);
    this.camera.matrixAutoUpdate = true;

    this.key = this.lampAt(2048, 0xfff3e4);
    this.sky = this.lampAt(1024, 0xeef3ff);
    this.fill = new THREE.AmbientLight(0xffffff, 0.5);
    this.scene.add(this.fill);

    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ color: 0x000000, opacity: 0.62 }));
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.receiveShadow = true;
    this.scene.add(this.floor);

    this.masks = new THREE.Group();
    this.masks.visible = false;
    this.scene.add(this.masks);
    this.slice = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);
    this.depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide, clippingPlanes: [this.slice] });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.flat = new THREE.Scene();
    this.flat.add(this.quad);
    this.eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const base = { vertexShader: PASS, depthTest: false, depthWrite: false, blending: THREE.NoBlending };
    this.mixer = new THREE.ShaderMaterial({ ...base, fragmentShader: MIX, uniforms: { before: { value: null }, fresh: { value: null }, share: { value: 1 } } });
    this.shower = new THREE.ShaderMaterial({ ...base, fragmentShader: SHOW, uniforms: { picture: { value: null }, night: { value: 0 }, lamp: { value: 0.2 }, heart: { value: new THREE.Vector2(0.5, 0.55) }, aspect: { value: 1.6 } } });

    this.rig = { x: 0, y: 0.3, z: 0, azimuth: 0, elevation: 0, fov: 9, span: 1, tall: 1, zoom: 1 };
    this.insets = { top: 60, right: 60, bottom: 60, left: 60 };
    this.taken = 0;
    this.budget = 6;
    this.size = { width: 1, height: 1, ratio: 1 };
    this.reach = 1.2;
    this.center = new THREE.Vector3(0, 0.3, 0);
    this.resize();
  }

  lampAt(size, color) {
    const light = new THREE.DirectionalLight(color, 1);
    light.castShadow = true;
    light.shadow.mapSize.set(size, size);
    light.shadow.bias = -0.0004;
    light.shadow.normalBias = 0.0025;
    this.scene.add(light, light.target);
    return light;
  }

  resize() {
    const width = Math.max(2, this.canvas.clientWidth);
    const height = Math.max(2, this.canvas.clientHeight);
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    if (width === this.size.width && height === this.size.height && ratio === this.size.ratio && this.sample) return;
    this.size = { width, height, ratio };
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    const w = Math.round(width * ratio);
    const h = Math.round(height * ratio);
    this.sample?.dispose();
    this.sums?.forEach((target) => target.dispose());
    const options = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true };
    this.sample = new THREE.WebGLRenderTarget(w, h, options);
    this.sums = [0, 1].map(() => new THREE.WebGLRenderTarget(w, h, { ...options, type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false }));
    this.refresh();
  }

  refresh() {
    this.taken = 0;
  }

  aim() {
    const { rig, camera, insets, size } = this;
    const free = { width: Math.max(120, size.width - insets.left - insets.right), height: Math.max(120, size.height - insets.top - insets.bottom) };
    camera.fov = rig.fov;
    camera.aspect = size.width / size.height;
    const half = Math.tan((rig.fov * Math.PI) / 360);
    const perPixel = (2 * half) / size.height;
    const distance = Math.max(rig.span / (free.width * perPixel), rig.tall / (free.height * perPixel)) / rig.zoom;
    const around = Math.cos(rig.elevation);
    camera.position.set(rig.x + distance * around * Math.sin(rig.azimuth), rig.y + distance * Math.sin(rig.elevation), rig.z + distance * around * Math.cos(rig.azimuth));
    camera.up.copy(UP);
    camera.lookAt(rig.x, rig.y, rig.z);
    camera.near = Math.max(0.02, distance - 4);
    camera.far = distance + 14;
    this.shift = { x: (insets.right - insets.left) / 2, y: (insets.bottom - insets.top) / 2 };
    camera.setViewOffset(size.width, size.height, this.shift.x, this.shift.y, size.width, size.height);
    camera.updateMatrixWorld();
    this.shower.uniforms.heart.value.set(0.5 - this.shift.x / size.width, 0.54 + this.shift.y / size.height);
    this.shower.uniforms.aspect.value = camera.aspect;
    this.distance = distance;
  }

  project(x, y, z = 0) {
    const point = new THREE.Vector3(x, y, z).project(this.camera);
    return [((point.x + 1) / 2) * this.size.width, ((1 - point.y) / 2) * this.size.height];
  }

  unproject(px, py, z = 0) {
    const from = this.camera.position;
    const ray = new THREE.Vector3((px / this.size.width) * 2 - 1, 1 - (py / this.size.height) * 2, 0.5).unproject(this.camera).sub(from);
    const t = (z - from.z) / ray.z;
    return [from.x + ray.x * t, from.y + ray.y * t];
  }

  placeLamp(light, direction, power) {
    const { center, reach } = this;
    light.position.copy(center).addScaledVector(direction, reach * 3);
    light.target.position.copy(center);
    light.target.updateMatrixWorld();
    light.intensity = power;
    const lens = light.shadow.camera;
    lens.left = lens.bottom = -reach * 1.25;
    lens.right = lens.top = reach * 1.25;
    lens.near = reach * 0.6;
    lens.far = reach * 6;
    lens.updateProjectionMatrix();
  }

  expose(index) {
    const u = fraction(0.5 + index * 0.7548776662466927);
    const v = fraction(0.5 + index * 0.5698402909980532);
    const s = fraction(0.5 + index * 0.6180339887498949);
    const q = fraction(0.5 + index * 0.41421356237309515);
    const ring = Math.sqrt(1 - u * u);
    const turn = v * Math.PI * 2;
    const sky = new THREE.Vector3(ring * Math.cos(turn), u, ring * Math.sin(turn));
    const lean = new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3(-0.32, 0.62, 0.72).normalize());
    sky.applyQuaternion(lean);
    if (sky.y < 0.24) sky.y = 0.24 + Math.abs(sky.y - 0.24) * 0.3;
    sky.normalize();
    const wide = Math.sqrt(s) * 0.3;
    const key = new THREE.Vector3(-0.62 + wide * Math.cos(q * 6.2832), 0.86, 0.74 + wide * Math.sin(q * 6.2832)).normalize();
    this.placeLamp(this.sky, sky, 4.6);
    this.placeLamp(this.key, key, 3.4);
    const { width, height, ratio } = this.size;
    const jx = (fraction(0.5 + index * 0.7548776662466927) - 0.5) / ratio;
    const jy = (fraction(0.5 + index * 0.5698402909980532) - 0.5) / ratio;
    this.camera.setViewOffset(width, height, this.shift.x + jx, this.shift.y + jy, width, height);
  }

  render(night, lamp) {
    const { renderer, scene, front, camera, quad, flat, eye, mixer, shower, sample, sums } = this;
    this.aim();
    const passes = this.taken >= STILL ? 0 : this.taken === 0 ? this.budget : Math.max(this.budget, 8);
    for (let i = 0; i < passes; i++) {
      this.expose(this.taken);
      renderer.setRenderTarget(sample);
      renderer.clear();
      renderer.render(scene, camera);
      mixer.uniforms.before.value = sums[0].texture;
      mixer.uniforms.fresh.value = sample.texture;
      mixer.uniforms.share.value = 1 / (this.taken + 1);
      quad.material = mixer;
      renderer.setRenderTarget(sums[1]);
      renderer.render(flat, eye);
      sums.reverse();
      this.taken++;
    }
    camera.setViewOffset(this.size.width, this.size.height, this.shift.x, this.shift.y, this.size.width, this.size.height);
    renderer.setRenderTarget(null);
    renderer.clear();
    shower.uniforms.picture.value = sums[0].texture;
    shower.uniforms.night.value = night;
    shower.uniforms.lamp.value = lamp;
    quad.material = shower;
    renderer.render(flat, eye);
    if (front.children.some((child) => child.visible)) {
      const shadows = renderer.shadowMap.enabled;
      renderer.shadowMap.enabled = false;
      this.floor.visible = false;
      this.masks.visible = true;
      scene.overrideMaterial = this.depthOnly;
      renderer.render(scene, camera);
      scene.overrideMaterial = null;
      this.floor.visible = true;
      this.masks.visible = false;
      renderer.render(front, camera);
      renderer.shadowMap.enabled = shadows;
    }
  }
}
