import { easeOut, number, still, svg } from './dom.js';
import { reading } from '../core/figures.js';

const FROM = 20;
const TO = 400;
const TICKS = [20, 30, 40, 50, 60, 80, 100, 150, 200, 300, 400];
export const MEASURES = {
  level: { name: 'Réponse en fréquence', short: 'Niveau à 1 m pour 1 W, selon la note. Plus c’est plat, plus c’est fidèle ; plus ça tient à gauche, plus ça descend.', unit: 'dB', digits: 1, step: 10, range: () => [70, 112] },
  maximum: { name: 'Niveau maximum', short: 'Niveau à 1 m juste avant de dépasser la puissance ou la course du haut-parleur.', unit: 'dB', digits: 1, step: 10, range: () => [95, 142] },
  excursion: { name: 'Course membrane', short: 'De combien la membrane avance à la puissance choisie. Au-dessus du trait rouge, elle sort de sa course utile.', unit: 'mm', digits: 1, step: 5, range: (values, driver) => [0, Math.max(driver.xmax * 1.7, Math.min(driver.xmax * 3, Math.max(...values) * 1.08))] },
  impedance: { name: 'Impédance', short: 'Ce que voit l’ampli. Le creux entre deux bosses donne l’accord du caisson.', unit: 'Ω', digits: 0, step: 20, range: (values) => [0, Math.max(40, Math.max(...values) * 1.12)] },
  delay: { name: 'Retard', short: 'Temps que met le son à sortir du caisson. Sert à caler les têtes.', unit: 'ms', digits: 1, step: 10, range: (values) => [0, Math.min(60, Math.max(20, Math.max(...values) * 1.1))] },
};

const GRID = Array.from({ length: 220 }, (_, i) => FROM * (TO / FROM) ** (i / 219));
const niceStep = (span) => [1, 2, 5, 10, 20, 50, 100].find((step) => span / step <= 5.2) ?? 200;

export class Plot {
  constructor({ oncursor, onfilter }) {
    this.node = svg('svg', { class: 'plot', role: 'img', 'aria-label': 'Réponse en fréquence', tabindex: '0' });
    this.layers = {};
    for (const name of ['grid', 'limit', 'ghost', 'curve', 'filters', 'cursor']) this.node.append((this.layers[name] = svg('g', { class: name })));
    this.ghostLine = svg('path');
    this.ghostName = svg('text');
    this.layers.ghost.append(this.ghostLine, this.ghostName);
    this.line = svg('path');
    this.layers.curve.append(this.line);
    this.hair = svg('line');
    this.dot = svg('circle', { r: 5 });
    this.tag = svg('text', { class: 'tag' });
    this.layers.cursor.append(this.hair, this.dot, this.tag);
    this.measure = 'level';
    this.frequency = 45;
    this.oncursor = oncursor;
    this.onfilter = onfilter;
    this.filters = null;
    this.shown = null;
    this.bounds = null;
    this.node.addEventListener('pointerdown', (event) => this.grab(event));
    this.node.addEventListener('keydown', (event) => {
      const turn = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (!turn) return;
      event.preventDefault();
      event.stopPropagation();
      this.point(this.frequency * (event.shiftKey ? 1.08 : 1.015) ** turn);
    });
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(this.node);
  }

  resize() {
    this.width = this.node.clientWidth;
    this.height = this.node.clientHeight;
    if (this.width && this.shown) this.draw();
  }

  x(frequency) {
    return 34 + (Math.log(frequency / FROM) / Math.log(TO / FROM)) * (this.width - 50);
  }

  frequencyAt(x) {
    return FROM * (TO / FROM) ** ((x - 34) / (this.width - 50));
  }

  y(value) {
    const [low, high] = this.bounds;
    return 10 + (1 - (value - low) / (high - low)) * (this.height - 36);
  }

  show({ list, ghost, ghostName, driver, measure, filters }) {
    this.list = list;
    this.ghost = ghost;
    this.driver = driver;
    this.filters = filters ?? null;
    const switched = measure !== this.measure || !this.bounds;
    this.measure = measure;
    this.key = filters && measure === 'level' ? 'filtered' : measure;
    this.ghostName.textContent = ghost ? ghostName : '';
    const values = GRID.map((frequency) => reading(list, frequency, this.key));
    const shadow = ghost ? GRID.map((frequency) => reading(ghost, frequency, this.key)) : null;
    const bounds = MEASURES[measure].range(values, driver);
    if (switched || still() || !this.shown) {
      this.shown = values;
      this.bounds = bounds;
      this.shadow = shadow;
      if (this.width) this.draw();
      return;
    }
    const from = this.shown;
    const edges = this.bounds;
    this.shadow = shadow;
    const start = performance.now();
    cancelAnimationFrame(this.moving);
    const run = (now) => {
      const t = Math.min(1, (now - start) / 220);
      const e = easeOut(t);
      this.shown = values.map((value, i) => from[i] + (value - from[i]) * e);
      this.bounds = bounds.map((value, i) => edges[i] + (value - edges[i]) * e);
      this.draw();
      if (t < 1) this.moving = requestAnimationFrame(run);
    };
    this.moving = requestAnimationFrame(run);
  }

  path(values) {
    const floor = this.height - 26;
    let text = '';
    GRID.forEach((frequency, i) => (text += `${i ? 'L' : 'M'}${this.x(frequency).toFixed(1)} ${Math.min(floor + 60, Math.max(-20, this.y(values[i]))).toFixed(1)}`));
    return text;
  }

  draw() {
    if (!this.width) return;
    const { grid, limit } = this.layers;
    const [low, high] = this.bounds;
    const step = niceStep(high - low);
    const key = [low, high, this.width, this.height, this.measure, this.driver.xmax].join('|');
    if (key !== this.gridKey) {
      this.gridKey = key;
      const parts = [];
      for (let value = Math.ceil(low / step) * step; value <= high; value += step) {
        const y = this.y(value);
        parts.push(svg('line', { x1: 34, x2: this.width - 16, y1: y, y2: y }), Object.assign(svg('text', { x: 26, y: y + 4, 'text-anchor': 'end' }), { textContent: number(value) }));
      }
      parts.push(Object.assign(svg('text', { x: 40, y: 7, class: 'axis' }), { textContent: MEASURES[this.measure].unit }));
      for (const frequency of TICKS) parts.push(Object.assign(svg('text', { x: this.x(frequency), y: this.height - 4, 'text-anchor': frequency === TO ? 'end' : 'middle' }), { textContent: frequency === TO ? '400 Hz' : frequency }));
      grid.replaceChildren(...parts);
      limit.replaceChildren();
      if (this.measure === 'excursion') {
        const y = this.y(this.driver.xmax);
        limit.append(svg('line', { x1: 34, x2: this.width - 16, y1: y, y2: y }), Object.assign(svg('text', { x: this.width - 18, y: y - 6, 'text-anchor': 'end' }), { textContent: `Xmax ${number(this.driver.xmax, this.driver.xmax % 1 ? 1 : 0)}` }));
      }
    }
    this.node.style.setProperty('--floor', `${this.height - 24}px`);
    this.line.setAttribute('d', this.path(this.shown));
    this.ghostLine.setAttribute('d', this.shadow ? this.path(this.shadow) : '');
    if (this.shadow) {
      let place = 30;
      let widest = 0;
      for (let i = 12; i < GRID.length - 25; i++) {
        const y = this.y(this.shadow[i]);
        const gap = Math.abs(y - this.y(this.shown[i]));
        if (gap > widest && y > 24 && y < this.height - 40) {
          widest = gap;
          place = i;
        }
      }
      const y = this.y(this.shadow[place]);
      this.ghostName.setAttribute('x', this.x(GRID[place]));
      this.ghostName.setAttribute('y', y + (y > this.y(this.shown[place]) ? 18 : -9));
      this.ghostName.setAttribute('text-anchor', 'middle');
      this.ghostName.style.opacity = widest > 5 ? 1 : 0;
    }
    this.drawCursor();
    this.drawFilters();
  }

  valueAt(frequency) {
    const place = (Math.log(frequency / FROM) / Math.log(TO / FROM)) * (GRID.length - 1);
    const i = Math.min(GRID.length - 2, Math.max(0, Math.floor(place)));
    return this.shown[i] + (this.shown[i + 1] - this.shown[i]) * (place - i);
  }

  drawCursor() {
    if (!this.shown || !this.width) return;
    const x = this.x(this.frequency);
    const y = Math.min(this.height - 26, Math.max(6, this.y(this.valueAt(this.frequency))));
    for (const [name, value] of [['x1', x], ['x2', x], ['y1', 4], ['y2', this.height - 22]]) this.hair.setAttribute(name, value);
    this.dot.setAttribute('cx', x);
    this.dot.setAttribute('cy', y);
    const left = x > this.width - 90;
    this.tag.setAttribute('x', x + (left ? -9 : 9));
    this.tag.setAttribute('y', 16);
    this.tag.setAttribute('text-anchor', left ? 'end' : 'start');
    this.tag.textContent = `${number(this.frequency, this.frequency < 100 ? 1 : 0)} Hz`;
  }

  drawFilters() {
    const { filters } = this.layers;
    filters.replaceChildren();
    if (!this.filters) return;
    for (const [key, name] of [['hpf', 'Coupe-bas'], ['lpf', 'Coupe-haut']]) {
      const x = this.x(this.filters[key]);
      const y = this.height - 26;
      filters.append(
        svg('g', { class: 'filter', 'data-key': key },
          svg('line', { x1: x, x2: x, y1: 26, y2: y }),
          svg('circle', { cx: x, cy: y, r: 6 }),
          Object.assign(svg('text', { x: key === 'hpf' ? x - 12 : x + 12, y: y - 5, 'text-anchor': key === 'hpf' ? 'end' : 'start' }), { textContent: `${name} ${number(this.filters[key])}` }),
        ),
      );
    }
  }

  point(frequency) {
    this.frequency = Math.min(TO, Math.max(FROM, frequency));
    this.drawCursor();
    this.oncursor(this.frequency);
  }

  grab(event) {
    if (event.button || !this.shown) return;
    const box = this.node.getBoundingClientRect();
    const place = (next) => next.clientX - box.left;
    let filter = null;
    if (this.filters) {
      const near = ['hpf', 'lpf'].map((key) => [key, Math.abs(this.x(this.filters[key]) - place(event))]).sort((a, b) => a[1] - b[1])[0];
      if (near[1] < 14) [filter] = near;
    }
    this.node.setPointerCapture(event.pointerId);
    const move = (next) => {
      const frequency = this.frequencyAt(place(next));
      if (!filter) return this.point(frequency);
      const [low, high] = filter === 'hpf' ? [20, Math.min(80, this.filters.lpf / 1.3)] : [Math.max(60, this.filters.hpf * 1.3), 250];
      this.filters[filter] = Math.round(Math.min(high, Math.max(low, frequency)));
      this.drawFilters();
      this.onfilter({ ...this.filters }, false);
    };
    const end = () => {
      this.node.removeEventListener('pointermove', move);
      if (filter) this.onfilter({ ...this.filters }, true);
    };
    move(event);
    this.node.addEventListener('pointermove', move);
    this.node.addEventListener('pointerup', end, { once: true });
    this.node.addEventListener('pointercancel', end, { once: true });
  }
}
