import { choice, el, number } from './dom.js';
import { fullName } from './panels.js';
import { SHEETS, nest, partsOf, weightOf } from '../core/cutting.js';
import { bevelText, dxf, plan } from '../core/drawing.js';

export class Cut {
  constructor(app) {
    this.app = app;
    this.sheet = SHEETS[0];
    this.format = choice({ label: 'Panneau', options: SHEETS.map(({ id, name }) => [id, name]), value: this.sheet.id, onset: (id) => {
      this.sheet = SHEETS.find((sheet) => sheet.id === id);
      this.format.set(id);
      app.saveSettings();
      this.refresh(true);
    } });
    this.format.classList.add('column');
    this.copies = choice({ label: 'Caissons', options: [1, 2, 4, 8].map((n) => [n, `×${n}`]), value: 1, onset: (n) => app.setCount(n) });
    this.stats = el('dl', { class: 'facts' });
    this.left = el('div', { class: 'panel' }, this.stats, this.copies, this.format);
    this.table = el('div', { class: 'parts' });
    this.right = el('div', { class: 'panel cutting' }, this.table, el('div', { class: 'actions' }, el('button', { type: 'button', class: 'main', onclick: () => this.pdf() }, 'PDF'), el('button', { type: 'button', class: 'main', onclick: () => this.dxf() }, 'DXF')));
    this.labels = el('div', { class: 'labels' });
    document.body.append(this.labels);
  }

  compute() {
    const { app } = this;
    this.parts = partsOf(app.cabinet, app.driver, app.geometry);
    this.nest = nest(this.parts, this.sheet, app.cabinet.count);
    this.weight = weightOf(this.parts, app.driver);
    return this.nest;
  }

  refresh(flying) {
    const { app } = this;
    const result = this.compute();
    this.copies.set(app.cabinet.count);
    const used = result.sheets.reduce((sum, sheet) => sum + sheet.used, 0) / Math.max(1, result.sheets.length);
    const row = (name, value, unit) => el('div', {}, el('dt', {}, name), el('dd', {}, value, el('i', {}, unit)));
    this.stats.replaceChildren(...[...new Set(result.sheets.map(({ t }) => t))].map((t) => row(`Panneaux ${number(t)} mm`, number(result.sheets.filter((sheet) => sheet.t === t).length), '')), row('Utilisé', number(used * 100), '%'), row(`Poids${app.cabinet.count > 1 ? ' unitaire' : ''}${this.weight.driver ? '' : ' sans HP'}`, number(this.weight.total), 'kg'));
    this.table.replaceChildren(
      ...this.parts.map((part) =>
        el('div', { class: 'part', onpointerenter: () => this.light(part, true), onpointerleave: () => this.light(part, false) },
          el('b', {}, part.name), el('span', {}, `${part.count * app.cabinet.count} ×`), el('span', {}, `${number(part.length, part.length % 1 ? 1 : 0)} × ${number(part.width, part.width % 1 ? 1 : 0)}`), el('i', {}, [bevelText(part), part.holes.length && `${part.holes.length > 1 ? `${part.holes.length} × ` : ''}Ø ${number(part.holes[0].diameter)}`].filter(Boolean).join(' · '))),
      ),
    );
    if (result.missing.length) app.notice(`${result.missing.map(({ name }) => name).join(', ')} : trop grand pour ce panneau`);
    if (flying && result.sheets.length) {
      app.flight.prepare(result.sheets);
      app.flight.update(app.pose.flight);
      app.frameSheets();
    }
    this.names = app.flight.labels.map((label) => el('span', { 'data-part': label.part.name }, el('b', {}, label.part.name), el('i', {}, `${number(label.part.length)} × ${number(label.part.width)}`)));
    this.labels.replaceChildren(...this.names);
  }

  light(part, on) {
    for (const node of this.names) node.classList.toggle('lit', on && node.dataset.part === part.name);
  }

  frame(shown) {
    this.labels.style.opacity = shown;
    if (shown <= 0) return;
    this.app.flight.labels.forEach((label, i) => {
      const [x, y] = this.app.stage.project(label.x, label.y, label.z);
      const [far] = this.app.stage.project(label.x + label.w / 2, label.y, label.z);
      const node = this.names[i];
      node.style.transform = `translate(-50%, -50%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      node.classList.toggle('tight', (far - x) * 2 < 74);
    });
  }

  async pdf() {
    const { app } = this;
    const { summary, driver, cabinet } = app;
    this.compute();
    const facts = [];
    if (app.advice) facts.push(['Coupe-bas', `${cabinet.filters.hpf} Hz, 24 dB`], ['Coupe-haut', `${cabinet.filters.lpf} Hz, LR 24 dB`], ['Limiteur', `${number(app.advice.volts)} V`]);
    facts.push(['−3 dB', summary.low ? `${number(summary.low)} Hz` : '–'], ['Sensibilité', `${number(summary.sensitivity)} dB`]);
    const html = plan({ cabinet, driver, geometry: app.geometry, parts: this.parts, nest: this.nest, weight: this.weight, facts, count: cabinet.count, guide: app.building.compute() });
    this.done(await window.desk.exportPdf(`${cabinet.name}, ${fullName(driver)}`, html));
  }

  async dxf() {
    this.done(await window.desk.exportText(this.app.cabinet.name, 'dxf', dxf(this.nest.sheets)));
  }

  done(path) {
    if (path) this.app.notice(path.split(/[\\/]/).pop(), { action: 'Afficher', run: () => window.desk.reveal(path) });
  }
}
