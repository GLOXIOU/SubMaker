import { Stage } from './stage/stage.js';
import { Body } from './stage/body.js';
import { Wave } from './stage/wave.js';
import { Flight } from './stage/flight.js';
import { KINDS, build, setDrivers } from './core/templates.js';
import { findDriver } from './core/drivers.js';
import { clone, driversIn, leastWidth, outerWidth, resolve, settle, verify } from './core/cabinet.js';
import { advice, curves, reading, summary } from './core/figures.js';
import { partsOf, weightOf } from './core/cutting.js';
import { search } from './core/search.js';
import { helpers, latest, main } from './compute.js';
import { choice, closePopover, easeBoth, easeOut, el, field, icon, number, still } from './ui/dom.js';
import { MEASURES, Plot } from './ui/plot.js';
import { Editor } from './ui/editor.js';
import { Listen } from './ui/listen.js';
import { Cut } from './ui/cut.js';
import { Build } from './ui/build.js';
import { Design } from './ui/design.js';
import { fillDrawer, fullName, openDrivers, openSearch } from './ui/panels.js';
import { openFiles, openText } from './ui/sheet.js';
import { isSheet } from './ui/reader.js';

const $ = (selector) => document.querySelector(selector);
const identifier = () => `c-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const PROBLEMS = {
  close: () => 'Planches trop proches',
  outside: () => 'Planche hors du caisson',
  loose: () => 'Planche non jointe',
  short: () => 'Planche trop courte',
  driver: () => 'Le haut-parleur ne passe pas',
  width: (app) => `Largeur minimale ${number(leastWidth(app.cabinet, app.driver))} mm`,
};
const INSETS = {
  atelier: { top: 78, right: 268, bottom: 342, left: 300 },
  ecoute: { top: 60, right: 250, bottom: 342, left: 250 },
  decoupe: { top: 78, right: 340, bottom: 50, left: 280 },
  fabrication: { top: 60, right: 720, bottom: 40, left: 30 },
};

class App {
  constructor() {
    this.mode = 'atelier';
    this.view = 'section';
    this.measure = 'level';
    this.issues = [];
    this.past = [];
    this.future = [];
    this.selection = null;
    this.pose = { x: 0, y: 0.3, azimuth: 0, elevation: 0, fov: 9, span: 1, tall: 1, zoom: 1, stack: 0, night: 0, cut: 0, inside: 1, outside: 1, ground: 0, assembly: 1, flight: 0, top: 78, right: 268, bottom: 318, left: 300 };
    this.moves = new Map();
    this.phase = 0;
  }

  async start() {
    const settings = await window.desk.readSettings();
    this.custom = settings.custom ?? [];
    this.library = await window.desk.list();
    this.stage = new Stage($('#stage'));
    this.body = new Body(this.stage);
    this.wave = new Wave(this.stage);
    this.flight = new Flight(this.stage, this.body);
    this.solve = latest(main, 'solve', (answer, request) => this.receive(answer, request));
    this.tune = latest(main, 'field', (answer) => this.receiveField(answer));

    let cabinet = this.library.find(({ id, driver }) => id === settings.last && findDriver(driver.ref, this.custom)) ?? this.library.find(({ driver }) => findDriver(driver.ref, this.custom));
    if (!cabinet) {
      cabinet = this.dress(build('tapped', findDriver('beyma-15lex1000fe'), 'Tapped horn'));
      this.library = [cabinet];
      window.desk.save(cabinet);
    }
    this.cabinet = this.dress(clone(cabinet));
    this.driver = findDriver(this.cabinet.driver.ref, this.custom);

    this.plot = new Plot({ oncursor: (frequency) => this.point(frequency), onfilter: (filters, final) => this.setFilters(filters, final) });
    this.listen = new Listen(this);
    this.cutting = new Cut(this);
    this.building = new Build(this);
    this.design = new Design(this);
    if (settings.sheet) {
      this.cutting.sheet = { ...this.cutting.sheet, ...settings.sheet };
      this.cutting.format.set(settings.sheet.id);
    }
    this.editor = new Editor({ canvas: $('#stage'), overlay: $('#overlay'), stage: this.stage, app: this });
    this.furnish();
    this.enterCabinet(true);
    this.setMode('atelier', true);
    this.last = performance.now();
    requestAnimationFrame((now) => this.frame(now));
  }

  dress(cabinet) {
    return { id: identifier(), modified: Date.now(), count: 1, recess: 0, braces: false, ...cabinet, filters: { hpf: 35, lpf: 100, ...cabinet.filters }, watts: cabinet.watts ?? findDriver(cabinet.driver.ref, this.custom)?.power ?? 500 };
  }

  furnish() {
    $('#modes').addEventListener('click', (event) => event.target.dataset.mode && this.setMode(event.target.dataset.mode));
    $('#design').addEventListener('click', () => this.design.open());
    const title = $('#title');
    title.addEventListener('change', () => {
      this.cabinet.name = title.value.trim() || 'Caisson';
      title.value = this.cabinet.name;
      this.fitTitle();
      this.store();
    });
    title.addEventListener('input', () => this.fitTitle());
    title.addEventListener('keydown', (event) => {
      event.stopPropagation();
      if (event.key === 'Enter' || event.key === 'Escape') title.blur();
    });
    $('#library-toggle').addEventListener('click', () => this.toggleDrawer());
    addEventListener('pointerdown', (event) => {
      if (!$('#drawer').inert && !$('#drawer').contains(event.target) && !$('#library-toggle').contains(event.target)) this.toggleDrawer(false);
    });

    this.driverButton = el('button', { type: 'button', class: 'pick', onclick: () => openDrivers(this, this.driverButton) });
    this.count = choice({ label: 'Caissons', options: [1, 2, 4, 8].map((n) => [n, `×${n}`]), value: 1, onset: (n) => this.setCount(n) });
    this.wood = field({ label: 'Contreplaqué', unit: 'mm', value: 18, low: 9, high: 40, onset: (t) => this.setThickness(t) });
    this.drivers = choice({ label: 'Haut-parleurs', options: [[1, '1'], [2, '2']], value: 1, onset: (n) => this.edit((next) => setDrivers(next, this.driver, n)) });
    this.plankWood = field({ label: 'Planche', unit: 'mm', value: 18, low: 6, high: 60, onset: (t) => this.setPlank(t) });
    this.plank = el('div', { class: 'plank' }, this.plankWood, el('button', { type: 'button', class: 'plain', onclick: () => this.editor.remove() }, 'Supprimer la planche'));
    this.braces = choice({ label: 'Renforts', options: [[false, 'Non'], [true, 'Oui']], value: false, onset: (value) => this.edit((next) => (next.braces = value)) });
    this.width = field({ label: 'Largeur intérieure', unit: 'mm', value: 400, low: 150, high: 1800, onset: (value) => this.edit((next) => (next.width = Math.round(value))) });
    this.watts = field({ label: 'Puissance', unit: 'W', value: 1000, low: 1, high: 10000, onset: (value) => this.setPower(value) });
    this.workshopLeft = el('div', { class: 'panel' }, this.driverButton, this.drivers, this.width, this.wood, this.braces, this.count, this.watts, this.plank);
    this.facts = el('dl', { class: 'facts' });
    this.workshopRight = el('div', { class: 'panel' }, this.facts);

    this.tabs = el('div', { class: 'tabs', role: 'tablist' }, Object.entries(MEASURES).map(([key, { name }]) => el('button', { type: 'button', role: 'tab', 'data-measure': key, onclick: () => this.setMeasure(key) }, el('span', {}, name), el('b', {}))));
    this.addButton = el('button', { type: 'button', onclick: () => this.draw(!this.editor.drawing) }, '+ Planche');
    this.searchButton = el('button', { type: 'button', onclick: () => openSearch(this, this.searchButton) }, 'Optimiser');
    this.undoButton = el('button', { type: 'button', class: 'glyph', 'aria-label': 'Annuler', title: 'Annuler (Ctrl+Z)', onclick: () => this.travel(-1) }, icon('M7 5L3.5 8.5 7 12M4 8.5h7.5a4 4 0 010 8H8'));
    this.redoButton = el('button', { type: 'button', class: 'glyph', 'aria-label': 'Rétablir', title: 'Rétablir (Ctrl+Y)', onclick: () => this.travel(1) }, icon('M13 5l3.5 3.5L13 12M16 8.5H8.5a4 4 0 000 8H12'));
    this.views = choice({ options: [['section', 'Coupe'], ['space', '3D']], value: 'section', onset: (view) => this.setView(view) });
    this.tools = el('div', { class: 'tools' }, this.addButton, this.searchButton, this.undoButton, this.redoButton, this.views);
    $('#bottom').append(el('div', { class: 'bar' }, this.tabs, this.tools), (this.caption = el('p', { class: 'caption' })), this.plot.node, this.listen.strip);
    $('#left').append(this.workshopLeft, this.listen.left, this.cutting.left);
    $('#right').append(this.workshopRight, this.listen.right, this.cutting.right);

    addEventListener('resize', () => {
      this.stage.resize();
      this.editor.draw();
    });
    addEventListener('keydown', (event) => this.key(event));
    addEventListener('dragover', (event) => event.preventDefault());
    addEventListener('drop', async (event) => {
      event.preventDefault();
      const [file] = event.dataTransfer.files;
      if (!file) return;
      const sheets = [...event.dataTransfer.files].filter(isSheet);
      if (sheets.length) return openFiles(this, sheets);
      if (this.mode !== 'ecoute') await this.setMode('ecoute');
      this.listen.take(file);
    });
    addEventListener('paste', (event) => {
      if (event.target.matches?.('input') || document.querySelector('dialog[open]:not(.design)')) return;
      const [file] = event.clipboardData.files;
      if (file && isSheet(file)) openFiles(this, [...event.clipboardData.files].filter(isSheet));
      else openText(this, event.clipboardData.getData('text/plain'), true);
    });
    $('#stage').addEventListener('wheel', (event) => {
      if (this.mode === 'decoupe') return;
      this.glide({ zoom: Math.min(3, Math.max(0.6, this.pose.zoom * Math.exp(-event.deltaY * 0.0012))) }, 120);
    }, { passive: true });
    $('#stage').addEventListener('dblclick', () => this.frameView(500));
  }

  fitTitle() {
    const title = $('#title');
    title.style.width = `${Math.min(34, Math.max(4, title.value.length + 1.5))}ch`;
  }

  key(event) {
    const { target } = event;
    if (target.matches?.('input:not([type=range])')) return;
    const command = event.ctrlKey || event.metaKey;
    if (command && event.key.toLowerCase() === 'z') this.travel(event.shiftKey ? 1 : -1);
    else if (command && event.key.toLowerCase() === 'y') this.travel(1);
    else if (event.key === 'Escape') {
      if (this.searching) this.stopSearch();
      this.draw(false);
      this.select(null);
      this.toggleDrawer(false);
    } else if (event.key === ' ' && this.mode === 'ecoute' && !target.matches?.('button')) this.listen.toggle();
    else if (this.mode === 'atelier' && (event.key === 'Delete' || event.key === 'Backspace')) this.editor.remove();
    else if (this.mode === 'atelier' && this.selection && event.key.startsWith('Arrow')) {
      const [dx, dy] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[event.key];
      this.editor.nudge(dx, dy, event.shiftKey ? 10 : 1);
    } else return;
    event.preventDefault();
  }

  glide(target, ms = 700, ease = easeBoth, delay = 0) {
    const time = still() ? 1 : ms;
    const start = performance.now() + (still() ? 0 : delay);
    for (const [key, to] of Object.entries(target)) this.moves.set(key, { from: null, to, start, ms: time, ease });
    return new Promise((done) => setTimeout(done, time + (still() ? 0 : delay)));
  }

  get slice() {
    if (this.geometry.drivers > 1) return this.geometry.width / 4;
    return this.geometry.braces.length ? this.geometry.thickness / 2 + 1.5 : 0;
  }

  poseFor() {
    const { height, depth } = this.geometry;
    const width = outerWidth(this.cabinet);
    const [w, h, d] = [depth / 1000, height / 1000, width / 1000];
    if (this.mode === 'decoupe') return null;
    if (this.mode === 'ecoute') return { x: 0, y: h * 0.46, azimuth: -0.6, elevation: 0.2, fov: 26, span: w * 1.5, tall: h * 1.3, zoom: 1, stack: 0, cut: this.slice, night: 1, inside: 1, outside: 0.55, ground: 1 };
    if (this.mode === 'fabrication') return { x: 0, y: h * 0.48, azimuth: -0.62, elevation: 0.22, fov: 22, span: Math.hypot(w, d) * 1.05, tall: h + Math.hypot(w, d) * 0.3, zoom: 1, stack: 0, cut: this.slice, night: 0, inside: 0, outside: 0, ground: 0 };
    const { rows, columns } = this.body.grid(this.cabinet.count);
    if (this.view === 'space') return { x: 0, y: h * rows * 0.48, azimuth: -0.68, elevation: 0.24, fov: 24, span: Math.hypot(w, d * columns) * 1.08, tall: h * rows + Math.hypot(w, d * columns) * 0.3, zoom: 1, stack: 1, cut: width / 2 + 2, night: 0, inside: 0, outside: 0, ground: 0.9 };
    return { x: 0, y: h / 2, azimuth: 0, elevation: 0, fov: 9, span: w + 0.06, tall: h + 0.05, zoom: 1, stack: 0, cut: this.slice, night: 0, inside: 1, outside: 1, ground: 0 };
  }

  frameView(ms = 800) {
    const target = this.poseFor();
    if (target) this.glide({ ...target, ...INSETS[this.mode], ...(this.mode === 'fabrication' ? { right: this.building.node.offsetWidth + 30 } : {}) }, ms);
  }

  frameSheets() {
    const { extent } = this.flight;
    const margin = extent.margin ?? 0;
    this.glide({ x: -margin / 2, y: 0, azimuth: 0, elevation: 1.32, fov: 22, span: extent.width + margin + 0.06, tall: extent.depth + 0.1, zoom: 1, ...INSETS.decoupe }, 1100);
  }

  async setMode(mode, first) {
    if (mode === this.mode && !first) return;
    const before = this.mode;
    this.mode = mode;
    if (this.searching) this.stopSearch();
    closePopover();
    this.draw(false);
    document.body.dataset.mode = mode;
    const tone = mode === 'ecoute' ? 'dark' : 'light';
    document.body.dataset.tone = tone;
    window.desk.tone(tone);
    for (const button of $('#modes').children) if (button.dataset.mode) button.setAttribute('aria-pressed', button.dataset.mode === mode);
    this.settling = true;
    this.editor.draw();
    if (before === 'ecoute' && mode !== 'ecoute') this.listen.leave();
    if (before === 'decoupe' && mode !== 'decoupe') await this.glide({ flight: 0 }, 950);
    if (mode !== this.mode) return;
    if (mode === 'decoupe') {
      this.glide({ night: 0, inside: 0, outside: 0, ground: 0, stack: 0 }, 300);
      await this.glide({ cut: outerWidth(this.cabinet) / 2 + 2 }, first ? 0 : 420);
      if (mode !== this.mode) return;
      this.cutting.refresh(true);
      await this.glide({ flight: 1 }, 1900, (t) => t);
    } else {
      this.frameView(first ? 0 : 900);
      if (mode === 'ecoute') this.listen.enter().then(() => this.plotCurves());
      else {
        this.showField();
        this.digest();
        if (mode === 'fabrication') this.glide({ assembly: 0 }, 1).then(() => this.glide({ assembly: 1 }, 2200, (t) => t));
      }
      await new Promise((done) => setTimeout(done, still() || first ? 30 : 900));
    }
    if (mode !== this.mode) return;
    this.settling = false;
    this.editor.draw();
  }

  setView(view) {
    this.view = view;
    this.views.set(view);
    this.draw(false);
    this.select(null);
    this.settling = true;
    this.editor.draw();
    this.frameView(900);
    setTimeout(() => {
      this.settling = false;
      this.editor.draw();
    }, still() ? 20 : 900);
  }

  orbit(event) {
    if (this.mode === 'decoupe') return;
    const { azimuth, elevation } = this.pose;
    const canvas = $('#stage');
    canvas.setPointerCapture(event.pointerId);
    canvas.style.cursor = 'grabbing';
    const move = (next) => {
      const limit = this.mode === 'ecoute' ? [-1.35, 1.35] : [-Math.PI * 1.5, Math.PI * 1.5];
      this.glide({ azimuth: Math.min(limit[1], Math.max(limit[0], azimuth - (next.clientX - event.clientX) * 0.006)), elevation: Math.min(1.3, Math.max(0.02, elevation + (next.clientY - event.clientY) * 0.005)) }, 90, easeOut);
    };
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('lostpointercapture', () => {
      canvas.removeEventListener('pointermove', move);
      canvas.style.cursor = '';
    }, { once: true });
  }

  select(id) {
    if (this.selection === id) return;
    this.selection = id;
    this.fillPlank();
    this.editor.draw();
  }

  fillPlank() {
    const board = this.geometry?.board(this.selection);
    this.plank.classList.toggle('shown', board?.role === 'inner');
    if (board?.role === 'inner') this.plankWood.set(board.t);
  }

  setPlank(t) {
    this.edit((next) => {
      const board = next.boards.find(({ id }) => id === this.selection);
      if (!board) return;
      if (Math.abs(t - next.thickness) < 0.01) delete board.t;
      else board.t = t;
    });
  }

  draw(on) {
    if (on && this.view !== 'section') this.setView('section');
    this.editor.startDrawing(on);
    this.addButton.setAttribute('aria-pressed', String(on));
  }

  notice(text, { action, run, ms = 3600 } = {}) {
    const node = $('#notice');
    node.replaceChildren(el('span', {}, text), ...(action ? [el('button', { type: 'button', onclick: run }, action)] : []));
    if (node.matches(':popover-open')) node.hidePopover();
    node.showPopover();
    node.classList.add('shown');
    clearTimeout(this.noticeTimer);
    this.noticeTimer = setTimeout(() => node.classList.remove('shown'), action ? 8000 : ms);
  }

  quiet() {
    $('#notice').classList.remove('shown');
  }

  hold(on) {
    if (on) this.before = this.list;
  }

  edit(change) {
    const next = clone(this.cabinet);
    change(next);
    this.change(next, { final: true });
  }

  change(next, { final, keep } = {}) {
    if (final) {
      settle(next);
      if (!keep) {
        this.past.push(this.committed);
        if (this.past.length > 200) this.past.shift();
        this.future = [];
      }
      this.previous = this.settledList;
    }
    this.cabinet = next;
    this.geometry = resolve(next);
    this.issues = verify(next, this.driver, this.geometry);
    if (final) {
      const old = this.body.anchor ?? this.geometry.depth;
      this.body.anchor = this.geometry.depth;
      const shift = (old - this.geometry.depth) / 2000;
      if (Math.abs(shift) > 1e-6) {
        this.pose.x += shift;
        this.moves.delete('x');
      }
      this.committed = JSON.stringify(next);
      this.store();
    }
    this.body.update(this.geometry, this.driver);
    this.stacked = null;
    if (final && this.mode !== 'decoupe') this.frameView(450);
    this.fill();
    this.editor.draw();
    this.solve({ cabinet: next, driver: this.driver, count: next.count, draft: !final, frequency: this.plot.frequency });
    if (final && this.mode === 'decoupe') this.cutting.refresh(true);
  }

  enterCabinet(first) {
    const { cabinet } = this;
    $('#title').value = cabinet.name;
    this.fitTitle();
    this.past = [];
    this.future = [];
    this.previous = null;
    this.settledList = null;
    this.limits = null;
    this.selection = null;
    settle(cabinet);
    this.committed = JSON.stringify(cabinet);
    this.geometry = resolve(cabinet);
    this.issues = verify(cabinet, this.driver, this.geometry);
    this.body.anchor = this.geometry.depth;
    this.body.update(this.geometry, this.driver);
    this.fill();
    this.answer = null;
    this.solve({ cabinet, driver: this.driver, count: cabinet.count, draft: false, frequency: this.plot.frequency });
    if (this.mode !== 'decoupe') {
      this.pose.inside = 0;
      this.pose.outside = 0;
      this.pose.assembly = 0;
      this.settling = true;
      this.frameView(first ? 0 : 500);
      const { inside, outside } = this.poseFor();
      this.glide({ inside: 0, outside: 0 }, 1);
      this.glide({ assembly: 1 }, 1100, (t) => t);
      setTimeout(() => {
        this.glide({ inside, outside }, 500);
        this.settling = false;
        this.editor.draw();
      }, still() ? 30 : 1000);
    } else this.cutting.refresh(true);
    this.saveSettings();
  }

  travel(step) {
    const from = step < 0 ? this.past : this.future;
    const to = step < 0 ? this.future : this.past;
    if (!from.length || this.searching) return;
    to.push(this.committed);
    const next = JSON.parse(from.pop());
    next.name = this.cabinet.name;
    next.done = this.cabinet.done;
    const driver = findDriver(next.driver.ref, this.custom);
    if (driver) this.driver = driver;
    if (this.selection && this.selection !== 'driver' && !next.boards.some(({ id }) => id === this.selection)) this.selection = null;
    this.change(next, { final: true, keep: true });
  }

  store() {
    clearTimeout(this.storing);
    this.cabinet.modified = Date.now();
    const copy = clone(this.cabinet);
    const at = this.library.findIndex(({ id }) => id === copy.id);
    if (at < 0) this.library.unshift(copy);
    else this.library[at] = copy;
    this.storing = setTimeout(() => window.desk.save(copy).catch(() => this.notice('Enregistrement impossible')), 250);
  }

  saveSettings() {
    clearTimeout(this.settingTimer);
    this.settingTimer = setTimeout(async () => {
      const settings = await window.desk.readSettings();
      window.desk.writeSettings({ ...settings, custom: this.custom, last: this.cabinet.id, sheet: this.cutting?.sheet });
    }, 200);
  }

  toggleDrawer(open = $('#drawer').inert) {
    const drawer = $('#drawer');
    if (open) fillDrawer(this, drawer);
    drawer.inert = !open;
    drawer.classList.toggle('shown', open);
  }

  create(kind, name) {
    const names = new Set(this.library.map((item) => item.name));
    let label = name;
    for (let i = 2; names.has(label); i++) label = `${name} ${i}`;
    this.open(this.dress(build(kind, this.driver, label)));
    this.store();
  }

  adopt(cabinet, name) {
    const names = new Set(this.library.map((item) => item.name));
    let label = name;
    for (let i = 2; names.has(label); i++) label = `${name} (${i})`;
    this.open(this.dress({ ...cabinet, name: label }));
    this.store();
    if (this.mode !== 'atelier') this.setMode('atelier');
  }

  tick(id, on) {
    const done = new Set(this.cabinet.done);
    if (on) done.add(id);
    else done.delete(id);
    this.cabinet.done = [...done];
    this.committed = JSON.stringify(this.cabinet);
    this.store();
  }

  open(cabinet) {
    const driver = findDriver(cabinet.driver.ref, this.custom);
    if (!driver) return this.notice('Haut-parleur introuvable');
    if (this.searching) this.stopSearch();
    this.cabinet = this.dress(clone(cabinet));
    this.driver = driver;
    this.toggleDrawer(false);
    this.enterCabinet();
  }

  duplicate(cabinet) {
    this.open({ ...clone(cabinet), id: identifier(), name: `${cabinet.name} copie`, done: [] });
    this.store();
  }

  async discard(cabinet) {
    await window.desk.remove(cabinet.id).catch(() => {});
    this.library = this.library.filter(({ id }) => id !== cabinet.id);
    if (this.pinned?.id === cabinet.id) this.pin(null);
    if (this.cabinet.id === cabinet.id) {
      clearTimeout(this.storing);
      this.open(this.library[0]);
    } else fillDrawer(this, $('#drawer'));
    this.notice(`${cabinet.name} supprimé`, { action: 'Annuler', run: async () => {
      this.library.unshift(cabinet);
      await window.desk.save(cabinet);
      $('#notice').classList.remove('shown');
      if (!$('#drawer').inert) fillDrawer(this, $('#drawer'));
    } });
  }

  async pin(cabinet) {
    if (!cabinet) this.pinned = null;
    else {
      const driver = findDriver(cabinet.driver.ref, this.custom);
      const answer = await helpers()[0].ask('solve', { cabinet, driver, count: cabinet.count ?? 1, draft: false, frequency: 50 });
      if (!answer.points) return this.notice('Comparaison impossible');
      this.pinned = { id: cabinet.id, name: cabinet.name, driver, points: answer.points, watts: cabinet.watts ?? driver.power, filters: cabinet.filters ?? this.cabinet.filters };
    }
    this.plotCurves();
    if (!$('#drawer').inert) fillDrawer(this, $('#drawer'));
  }

  removeDriver(driver) {
    const users = this.library.filter(({ driver: { ref } }) => ref === driver.id);
    if (users.length) {
      this.notice(`Utilisé par ${users.map(({ name }) => name).join(', ')}`);
      return false;
    }
    this.custom = this.custom.filter(({ id }) => id !== driver.id);
    this.saveSettings();
    window.desk.removeSheet(driver.id).catch(() => {});
    return true;
  }

  setDriver(driver, force) {
    const old = this.driver;
    if (driver.id === old.id && !force) return;
    this.driver = driver;
    const next = clone(this.cabinet);
    next.driver.ref = driver.id;
    if (next.watts === old.power) next.watts = driver.power;
    next.width = Math.max(next.width, Math.ceil(leastWidth(next, driver) + 2));
    if (verify(next, driver).length && !verify(this.cabinet, old).length) {
      const ratio = driver.outer / old.outer;
      const scaled = clone(next);
      scaled.width = Math.max(leastWidth(next, driver) + 2, Math.round(this.cabinet.width * ratio));
      scaled.height = Math.round(next.height * ratio);
      scaled.depth = Math.round(next.depth * ratio);
      const half = next.thickness / 2;
      const move = ([x, y]) => [x <= half + 1 ? x : x * ratio, y * ratio];
      for (const board of scaled.boards) {
        board.a = move(board.a);
        board.b = move(board.b);
      }
      scaled.driver.at = move(scaled.driver.at);
      if (verify(scaled, driver).length < verify(next, driver).length) Object.assign(next, scaled);
      if (verify(next, driver).length && KINDS.some(({ id }) => id === next.kind)) {
        const fresh = setDrivers(build(next.kind, driver), driver, driversIn(next));
        for (const key of ['width', 'height', 'depth', 'boards', 'driver', 'thickness']) next[key] = fresh[key];
      }
    }
    this.limits = null;
    this.change(next, { final: true });
  }

  setThickness(thickness) {
    this.edit((next) => (next.thickness = thickness));
  }

  setCount(count) {
    this.edit((next) => (next.count = count));
  }

  setPower(watts) {
    this.cabinet.watts = Math.round(watts);
    this.watts.set(this.cabinet.watts);
    this.listen.power.set(this.cabinet.watts);
    this.committed = JSON.stringify(this.cabinet);
    this.store();
    this.digest();
    if (this.mode === 'ecoute') this.listen.measure();
  }

  setFilters(filters, final) {
    this.cabinet.filters = { hpf: filters.hpf, lpf: filters.lpf };
    this.digest();
    if (this.mode === 'ecoute') this.listen.renew();
    if (final) {
      this.committed = JSON.stringify(this.cabinet);
      this.store();
    }
  }

  setMeasure(measure) {
    this.measure = measure;
    this.plotCurves();
  }

  point(frequency) {
    this.readings();
    if (this.mode === 'atelier') this.tune({ frequency });
  }

  receive(answer, request) {
    this.troubles(answer);
    if (!answer.points) return;
    if (request.cabinet.id !== this.cabinet.id) return;
    this.answer = answer;
    this.answerFrame = { geometry: resolve(request.cabinet) };
    this.digest();
    if (!answer.draft) this.settledList = this.list;
    if (this.mode === 'atelier') this.showField();
    if (this.mode === 'ecoute') this.listen.refresh();
  }

  troubles(answer) {
    const [first] = this.issues;
    const text = !answer.points ? 'Le haut-parleur doit souffler dans le caisson' : first ? PROBLEMS[first.kind](this) : answer.dead > 4000 ? 'Zone fermée, sans effet sur le son' : '';
    this.trouble.textContent = text;
    this.trouble.classList.toggle('shown', !!text);
  }

  receiveField(answer) {
    if (!answer || !this.answer || answer.field.length !== this.wave.total * 2 || this.mode !== 'atelier') return;
    this.answer.field = answer.field;
    this.answer.strength = answer.strength;
    this.answer.excursion = answer.excursion;
    this.wave.load(answer.field);
  }

  showField() {
    if (!this.answer) return;
    this.wave.shape(this.answer, this.answerFrame.geometry);
    this.wave.group.position.x = this.body.offset / 1000;
    this.wave.load(this.answer.field);
  }

  digest() {
    if (!this.answer) return;
    const { cabinet, driver } = this;
    const options = { count: cabinet.count, watts: cabinet.watts, hpf: cabinet.filters.hpf, lpf: this.mode === 'ecoute' ? cabinet.filters.lpf : 0, lpfSlope: 'LR24' };
    this.list = curves(this.answer.points, driver, options);
    this.summary = summary(this.list);
    this.advice = advice(this.answer.points, driver, this.summary.low ?? 45);
    this.plotCurves();
    this.figures();
    if (this.mode === 'fabrication') this.building.refresh();
  }

  plotCurves() {
    if (!this.list) return;
    let ghost = null;
    let ghostName = '';
    if (this.pinned) {
      const { driver, points, watts, filters, name } = this.pinned;
      ghost = curves(points, driver, { watts, hpf: filters.hpf, lpf: this.mode === 'ecoute' ? filters.lpf : 0, lpfSlope: 'LR24' });
      ghostName = name;
    } else if (this.editor.busy || this.searching || this.previous) {
      ghost = this.editor.busy ? this.before : this.previous;
      ghostName = 'Avant';
    }
    if (this.mode === 'ecoute' && !this.pinned) ghost = null;
    this.plot.show({ list: this.list, ghost, ghostName, driver: this.driver, measure: this.measure, filters: this.mode === 'ecoute' ? { ...this.cabinet.filters } : null });
    for (const tab of this.tabs.children) tab.setAttribute('aria-selected', tab.dataset.measure === this.measure);
    this.caption.textContent = this.mode === 'ecoute' && this.measure === 'level' ? 'Niveau à 1 m pour 1 W avec les filtres, selon la note.' : MEASURES[this.measure].short;
    this.readings();
  }

  readings() {
    if (!this.list) return;
    for (const tab of this.tabs.children) {
      const { unit, digits } = MEASURES[tab.dataset.measure];
      const key = tab.dataset.measure === 'level' && this.mode === 'ecoute' ? 'filtered' : tab.dataset.measure;
      tab.lastChild.textContent = `${number(reading(this.list, this.plot.frequency, key), digits)} ${unit}`;
    }
  }

  figures() {
    const { summary: values, advice: settings, answer } = this;
    const weight = weightOf(partsOf(this.cabinet, this.driver, this.geometry), this.driver);
    const row = (name, value, unit) => el('div', {}, el('dt', {}, name), el('dd', {}, value, el('i', {}, unit)));
    this.facts.replaceChildren(
      row('−3 dB', values.low ? number(values.low) : '–', 'Hz'),
      row('Sensibilité', number(values.sensitivity, 1), 'dB'),
      row('Maximum', number(values.maximum), 'dB'),
      row('Volume', number(answer.volumes.reduce((sum, { volume }) => sum + volume, 0)), 'L'),
      row(`Poids${this.cabinet.count > 1 ? ' unitaire' : ''}${weight.driver ? '' : ' sans HP'}`, number(weight.total), 'kg'),
      el('hr'),
      row('Coupe-bas', number(settings.hpf), 'Hz'),
      row('Limiteur', number(settings.volts), 'V'),
    );
  }

  fill() {
    const { cabinet, driver } = this;
    this.driverButton.replaceChildren(el('b', {}, fullName(driver)), el('i', {}, `${driver.size}″ · ${number(driver.power)} W · ${number(driver.impedance ?? 8)} Ω`));
    this.width.set(cabinet.width);
    this.wood.set(cabinet.thickness);
    this.braces.set(Array.isArray(cabinet.braces) ? true : !!cabinet.braces);
    this.count.set(cabinet.count);
    this.drivers.set(driversIn(cabinet));
    for (const node of [this.watts, this.listen.power]) node.firstChild.textContent = driversIn(cabinet) > 1 ? 'Puissance par HP' : 'Puissance';
    this.fillPlank();
    this.watts.set(cabinet.watts);
    this.undoButton.disabled = !this.past.length;
    this.redoButton.disabled = !this.future.length;
  }

  async startSearch(limits, goal) {
    const base = clone(this.cabinet);
    const { driver } = this;
    const crew = helpers();
    const stop = { asked: false };
    this.searching = stop;
    this.select(null);
    this.previous = this.settledList;
    this.searchButton.classList.add('busy');
    const evaluate = async (list, wanted) => {
      const shares = crew.map((_, i) => list.filter((__, j) => j % crew.length === i));
      const costs = await Promise.all(shares.map((share, i) => (share.length ? crew[i].ask('judge', { list: share, driver, goal: { ...wanted, count: base.count } }) : [])));
      return list.map((_, j) => costs[j % crew.length][Math.floor(j / crew.length)]);
    };
    try {
      const best = await search({
        cabinet: base,
        driver,
        limits,
        goal,
        evaluate,
        population: 26,
        generations: 220,
        stopped: () => stop.asked,
        onProgress: ({ generation, generations, best: leader }) => {
          this.onsearch?.(generation / generations);
          if (leader.cost < 1000) this.chase = leader.cabinet;
        },
      });
      this.chase = null;
      if (this.searching !== stop && !stop.asked) return;
      if (best && best.cost < 1000) {
        const next = settle({ ...clone(best.cabinet), height: Math.round(best.cabinet.height), depth: Math.round(best.cabinet.depth), width: Math.round(best.cabinet.width) });
        this.change(next, { final: true });
      } else {
        this.change(base, { final: true, keep: true });
        this.notice('Rien de constructible dans ces dimensions');
      }
    } catch (error) {
      console.error(error);
      this.chase = null;
      this.change(base, { final: true, keep: true });
    }
    if (this.searching === stop) this.searching = null;
    this.searchButton.classList.remove('busy');
    this.onsearch?.(null);
  }

  stopSearch() {
    if (this.searching) this.searching.asked = true;
  }

  pursue() {
    const { chase, cabinet } = this;
    if (!chase) return;
    const next = clone(cabinet);
    const near = (a, b) => a + (b - a) * 0.2;
    let gap = 0;
    for (const key of ['height', 'depth', 'width']) {
      gap = Math.max(gap, Math.abs(chase[key] - cabinet[key]));
      next[key] = near(cabinet[key], chase[key]);
    }
    next.boards.forEach((board, i) => {
      const goal = chase.boards[i];
      for (const key of ['a', 'b']) {
        gap = Math.max(gap, Math.abs(goal[key][0] - board[key][0]), Math.abs(goal[key][1] - board[key][1]));
        board[key] = [near(board[key][0], goal[key][0]), near(board[key][1], goal[key][1])];
      }
    });
    next.driver.at = next.driver.at.map((value, i) => near(value, chase.driver.at[i]));
    if (gap > 0.4) this.change(next, { final: false });
  }

  frame(now) {
    const { pose, stage, body, wave, moves } = this;
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.pace = (this.pace ?? 16) * 0.95 + dt * 50;
    stage.budget = Math.min(12, Math.max(3, stage.budget + (this.pace > 26 ? -0.05 : this.pace < 19 ? 0.05 : 0)));
    const moved = moves.size > 0;
    for (const [key, move] of moves) {
      if (now < move.start) continue;
      move.from ??= pose[key];
      const t = Math.min(1, (now - move.start) / move.ms);
      pose[key] = move.from + (move.to - move.from) * move.ease(t);
      if (t >= 1) moves.delete(key);
    }
    this.pursue();
    if (moved) {
      Object.assign(stage.rig, { x: pose.x, y: pose.y, azimuth: pose.azimuth, elevation: pose.elevation, fov: pose.fov, span: pose.span, tall: pose.tall, zoom: pose.zoom });
      Object.assign(stage.insets, { top: pose.top, right: pose.right, bottom: pose.bottom, left: pose.left });
      stage.refresh();
    }
    if (Math.abs(body.cut - pose.cut) > 1e-3) body.setCut(pose.cut);
    if (this.assembled !== pose.assembly || pose.assembly < 1) {
      body.assemble(pose.assembly);
      this.assembled = pose.assembly;
    }
    if (this.flown !== pose.flight) {
      this.flight.update(pose.flight);
      this.flown = pose.flight;
      if (pose.flight <= 0) body.setCut(pose.cut);
    }
    const stack = `${pose.stack}|${this.cabinet.count}`;
    if (this.stacked !== stack) {
      this.stacked = stack;
      body.stack(this.cabinet.count, pose.stack);
    }
    if (pose.flight > 0) {
      stage.center.set(0, 0.2, 0);
      stage.reach = Math.hypot(this.flight.extent.width, this.flight.extent.depth) * 0.62 + 0.5;
    } else {
      stage.center.set(0, this.geometry.height / 2000, 0);
      stage.reach = body.reach * (1 + (body.spread - 1) * pose.stack);
    }
    if (this.mode === 'ecoute') this.listen.frame(dt);
    else if (this.answer) {
      const { frequency } = this.plot;
      if (!still()) this.phase += dt * 2 * Math.PI * 0.42 * (frequency / 50) ** 0.6;
      const size = 1.7 / this.answer.strength;
      const [c, s] = [Math.cos(this.phase), Math.sin(this.phase)];
      wave.drive([[size * c, size * s]]);
    }
    wave.look({ night: pose.night, inside: pose.inside, outside: pose.outside, ground: pose.ground, z: pose.cut });
    stage.render(pose.night, 0.2);
    if (moved || this.mode === 'decoupe') {
      if (this.mode !== 'decoupe' && !this.settling) this.editor.draw();
    }
    this.cutting.frame(this.mode === 'decoupe' ? Math.max(0, (pose.flight - 0.92) / 0.08) : 0);
    requestAnimationFrame((next) => this.frame(next));
  }
}

const app = new App();
app.trouble = el('p', { id: 'trouble', role: 'status' });
document.body.append(app.trouble);
window.app = app;
app.start();
