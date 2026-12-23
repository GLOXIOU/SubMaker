export const KINDS = [
  { id: 'tapped', name: 'Tapped horn' },
  { id: 'reflex', name: 'Bass-reflex' },
  { id: 'scoop', name: 'Scoop' },
  { id: 'horn', name: 'Pavillon' },
  { id: 'bandpass', name: 'Passe-bande' },
  { id: 'sealed', name: 'Clos' },
  { id: 'line', name: 'Ligne ¼ d’onde' },
  { id: 'double', name: 'Double évent' },
  { id: 'blank', name: 'Vierge' },
];

const T = 18;
const step = (value, unit = 10) => Math.round(value / unit) * unit;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

const vented = (driver) => clamp(15 * driver.qts ** 2.87 * driver.vas, driver.sd * 0.075, driver.sd * 0.17);
const tuning = (driver) => clamp(0.42 * driver.fs * driver.qts ** -0.9, 28, 48);

function slot(driver, width, volume, frequency, share) {
  const height = clamp((driver.sd * share * 100) / width, 50, 130);
  const area = (width * height) / 1e6;
  const length = ((344 / (2 * Math.PI * frequency)) ** 2 * area) / (volume / 1000) - 1.35 * Math.sqrt(area / Math.PI);
  return { height: step(height, 5), length: length * 1000 };
}

const makers = {
  blank(driver) {
    const width = step(driver.outer + 40);
    const height = step(Math.max(600, driver.outer + 2 * T + 120));
    const depth = step(Math.max(600, driver.depth * 2 + 160));
    const middle = step(depth * 0.5);
    return {
      width,
      height,
      depth,
      boards: [{ id: 'baffle', a: [middle, 9], b: [middle, height - 9], aOn: 'bottom', bOn: 'top' }],
      driver: { on: 'baffle', at: [middle, height / 2], side: -1 },
    };
  },

  line(driver) {
    const width = step(driver.outer + 40);
    const duct = step(clamp((driver.sd * 0.85 * 100) / width, 110, 220), 5);
    const chamber = driver.depth + 60;
    const wall = T + chamber + 9;
    const depth = step(wall + 9 + duct + T);
    const shelf = T + duct + 9;
    const path = (344000 / (4 * clamp(driver.fs, 28, 50))) * 0.86;
    const height = step(clamp((path - depth) / 2 + duct * 1.5 + 2 * T, shelf + driver.outer + 60 + T, 1500));
    return {
      width,
      height,
      depth,
      boards: [
        { id: 'shelf', a: [0, shelf], b: [wall + 9, shelf] },
        { id: 'wall', a: [wall, shelf], b: [wall, height - T - duct], aOn: 'shelf' },
        { id: 'front', a: [9, shelf], b: [9, height - 9], aOn: 'shelf', bOn: 'top' },
      ],
      driver: { on: 'front', at: [9, step(Math.max(shelf + driver.outer / 2 + 30, shelf + (height - shelf) * 0.45), 1)], side: -1 },
    };
  },

  double(driver) {
    const width = step(driver.outer + 40);
    const front = 310;
    const divider = T / 2 + front;
    const open = driver.outer + 60;
    const roof = T + open + 9;
    const lower = slot(driver, width, (width * open * (front - T)) / 1e6, clamp(driver.fs * 2, 62, 92), 0.45);
    const rear = clamp(driver.vas * 0.75, driver.sd * 0.09, driver.sd * 0.16);
    const reach = divider + 9;
    const area = (width * 80) / 1e6;
    const pitch = clamp(driver.fs * 0.95, 28, 42);
    const wanted = ((344 / (2 * Math.PI * pitch)) ** 2 * area) / (rear / 1000);
    const upper = step(clamp((80 * (reach / 1000 + 1.35 * Math.sqrt(area / Math.PI))) / wanted, 55, 120), 5);
    const height = step(roof + 9 + upper + T);
    const depth = step(divider + 9 + Math.max(driver.depth + 60, (rear * 1e6) / (width * (height - 2 * T))) + T);
    const shelf = T + lower.height + 9;
    return {
      width,
      height,
      depth,
      boards: [
        { id: 'roof', a: [0, height - T - upper - 9], b: [reach, height - T - upper - 9] },
        { id: 'divider', a: [divider, 9], b: [divider, height - T - upper - 9], aOn: 'bottom', bOn: 'roof' },
        { id: 'shelf', a: [0, shelf], b: [step(clamp(lower.length, 60, front - 100), 5), shelf] },
        { id: 'front', a: [9, shelf], b: [9, height - T - upper - 9], aOn: 'shelf', bOn: 'roof' },
      ],
      driver: { on: 'divider', at: [divider, T + (height - T - upper - 18 - T) / 2], side: -1 },
    };
  },

  sealed(driver) {
    const width = step(driver.outer + 45);
    const volume = driver.qts > 0.5 ? clamp(driver.vas / ((0.74 / driver.qts) ** 2 - 1), driver.sd * 0.06, driver.sd * 0.13) : clamp(driver.vas * 0.45, driver.sd * 0.06, driver.sd * 0.11);
    const height = width + 2 * T;
    const depth = step(Math.max(driver.depth + 70, (volume * 1e6) / (width * width) + 2 * T));
    return {
      width,
      height,
      depth,
      boards: [{ id: 'front', a: [9, 9], b: [9, height - 9], aOn: 'bottom', bOn: 'top' }],
      driver: { on: 'front', at: [9, height / 2], side: -1 },
    };
  },

  reflex(driver) {
    const width = step(driver.outer + 55);
    const volume = vented(driver);
    const port = slot(driver, width, volume, tuning(driver), 0.32);
    const depth = step(clamp(port.length + 160, driver.depth + 190, 760));
    const length = step(clamp(port.length, 120, depth - 150), 5);
    const shelf = T + port.height + T / 2;
    const above = Math.max(driver.outer + 50, (volume * 1e6) / (width * (depth - 2 * T)));
    const height = step(shelf + T / 2 + above + T);
    return {
      width,
      height,
      depth,
      boards: [
        { id: 'shelf', a: [0, shelf], b: [length, shelf] },
        { id: 'front', a: [9, shelf], b: [9, height - 9], aOn: 'shelf', bOn: 'top' },
      ],
      driver: { on: 'front', at: [9, (shelf + 9 + height - T) / 2], side: -1 },
    };
  },

  bandpass(driver) {
    const width = step(driver.outer + 40);
    const height = step(driver.outer + 2 * T + 60);
    const front = 300;
    const volume = (width * (height - 2 * T) * (front - T)) / 1e6;
    const port = slot(driver, width, volume, clamp(driver.fs * 1.75, 55, 82), 0.42);
    const divider = T / 2 + front;
    const rear = clamp(driver.vas * 0.42, driver.sd * 0.055, driver.sd * 0.1);
    const depth = step(divider + 9 + Math.max(driver.depth + 45, (rear * 1e6) / (width * (height - 2 * T))) + T);
    const shelf = T + port.height + T / 2;
    return {
      width,
      height,
      depth,
      boards: [
        { id: 'divider', a: [divider, 9], b: [divider, height - 9], aOn: 'bottom', bOn: 'top' },
        { id: 'shelf', a: [0, shelf], b: [step(clamp(port.length, 60, front - 90), 5), shelf] },
        { id: 'front', a: [9, shelf], b: [9, height - 9], aOn: 'shelf', bOn: 'top' },
      ],
      driver: { on: 'divider', at: [divider, height / 2], side: -1 },
    };
  },

  tapped(driver) {
    const width = step(driver.outer + 8);
    const scale = driver.sd / 880;
    const duct = clamp(150 * Math.sqrt(scale), 105, 200);
    const baffle = step(driver.depth + 24, 1) + T / 2;
    const roof = T + driver.outer + 12 + T / 2;
    const rise = baffle + T + step(duct * 0.95, 5);
    const hang = rise + T + step(duct, 5);
    const depth = step(hang + T / 2 + duct + T);
    const height = step(roof + T / 2 + duct * 1.08 + T);
    const open = roof - T / 2 - T;
    return {
      width,
      height,
      depth,
      boards: [
        { id: 'baffle', a: [baffle, 9], b: [baffle, roof], aOn: 'bottom', bOn: 'roof' },
        { id: 'roof', a: [baffle - 9, roof], b: [hang + 9, roof] },
        { id: 'hang', a: [hang, roof], b: [hang, step(T + open * 0.42)], aOn: 'roof' },
        { id: 'rise', a: [rise, 9], b: [rise, step(T + open * 0.58)], aOn: 'bottom' },
        { id: 'lip', a: [9, height - 9], b: [9, roof + 9], aOn: 'top' },
      ],
      driver: { on: 'baffle', at: [baffle, T + driver.outer / 2 + 6], side: 1 },
    };
  },

  horn(driver) {
    const width = step(driver.outer + 30);
    const chamber = step(driver.depth + 90);
    const duct = step(clamp((driver.sd * 0.42 * 100) / width, 80, 130), 5);
    const wall = T + chamber + T / 2;
    const depth = step(wall + 9 + duct + T);
    const rear = T + driver.outer + 24 + T / 2;
    const front = rear - 90;
    const height = step(rear + 9 + duct * 1.6 + T);
    return {
      width,
      height,
      depth,
      boards: [
        { id: 'roof', a: [0, front], b: [wall + 9, rear], aOn: 'face' },
        { id: 'wall', a: [wall, 9], b: [wall, rear], aOn: 'bottom', bOn: 'roof' },
        { id: 'front', a: [9, 9], b: [9, front], aOn: 'bottom', bOn: 'roof' },
      ],
      driver: { on: 'wall', at: [wall, T + driver.outer / 2 + 4], side: 1 },
    };
  },

  scoop(driver) {
    const width = step(driver.outer + 40);
    const duct = step(clamp((driver.sd * 0.6 * 100) / width, 95, 170), 5);
    const chamber = driver.depth + 55;
    const wall = T + chamber + 9;
    const depth = step(wall + 9 + duct + T + 40);
    const mouth = step(driver.outer * 0.72);
    const front = T + mouth + 9;
    const rear = front - mouth * 0.32;
    const top = front + 9 + driver.outer + 26;
    const height = step(top + T);
    return {
      width,
      height,
      depth,
      boards: [
        { id: 'floor', a: [0, front], b: [wall + 9, rear], aOn: 'face' },
        { id: 'wall', a: [wall, rear], b: [wall, height - T - duct], aOn: 'floor' },
        { id: 'front', a: [9, front], b: [9, height - 9], aOn: 'floor', bOn: 'top' },
      ],
      driver: { on: 'front', at: [9, front + 9 + driver.outer / 2 + 13], side: -1 },
    };
  },
};

export function build(kind, driver, name = '') {
  const cabinet = makers[kind](driver);
  return { name, kind, thickness: T, recess: 0, braces: false, count: 1, ...cabinet, driver: { ref: driver.id, ...cabinet.driver } };
}

export function setDrivers(cabinet, driver, n) {
  const now = cabinet.driver.n ?? 1;
  if (now === n) return cabinet;
  cabinet.width = Math.round(Math.max((cabinet.width / now) * n, n * driver.outer + 4 + (n - 1) * 6));
  if (n > 1) cabinet.driver.n = n;
  else delete cabinet.driver.n;
  return cabinet;
}
