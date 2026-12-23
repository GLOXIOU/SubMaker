import { el, number } from './dom.js';
import { nest, partsOf, weightOf } from '../core/cutting.js';
import { dossier } from '../core/dossier.js';

export class Build {
  constructor(app) {
    this.app = app;
    this.page = el('div', { class: 'page' });
    this.links = el('nav', {});
    this.node = el('section', { id: 'build' }, el('div', { class: 'head' }, this.links, el('button', { type: 'button', class: 'main', onclick: () => app.cutting.pdf() }, 'PDF')), this.page);
    document.body.append(this.node);
    this.page.addEventListener('scroll', () => this.mark(), { passive: true });
  }

  compute() {
    const { app } = this;
    if (!app.answer || !app.advice) return null;
    const parts = partsOf(app.cabinet, app.driver, app.geometry);
    return dossier({ cabinet: app.cabinet, driver: app.driver, geometry: app.geometry, parts, nest: nest(parts, app.cutting.sheet, app.cabinet.count), weight: weightOf(parts, app.driver), list: app.list, summary: app.summary, advice: app.advice, volumes: app.answer.volumes });
  }

  refresh() {
    const data = this.compute();
    if (!data) return;
    const { app } = this;
    const facts = (rows) => el('dl', { class: 'notes' }, rows.map(([name, value, text]) => el('div', {}, el('dt', {}, name), el('dd', {}, value), el('p', {}, text))));
    const tick = (group, rows, numbered) => el('div', { class: 'ticks' }, rows.map(([key, ...cells], i) => {
      const id = `${group}:${key}`;
      const box = el('input', { type: 'checkbox', checked: !!app.cabinet.done?.includes(id), onchange: () => app.tick(id, box.checked) });
      return el('label', {}, box, numbered && el('b', {}, String(i + 1)), cells.length > 1 && el('b', {}, cells[0]), el('span', {}, cells[cells.length - 1]));
    }));
    const { wires } = data;
    const cables = el('div', {},
      wires.series !== undefined && app.geometry.drivers > 1 && el('p', { class: 'lead' }, `Dans le caisson, les deux haut-parleurs ${wires.series ? 'en série' : 'en parallèle'} : ${number(wires.box, wires.box % 1 ? 1 : 0)} Ω.`),
      el('table', {}, el('thead', {}, el('tr', {}, ['Caissons par canal', 'Charge', 'Ampli par canal', 'Câble, 10 m'].map((text) => el('th', {}, text)))), el('tbody', {}, wires.rows.map(({ boxes, ohms, watts, cable }) => el('tr', { class: boxes === app.cabinet.count ? 'now' : null }, el('td', {}, String(boxes)), el('td', {}, `${number(ohms, ohms % 1 ? 1 : 0)} Ω`), el('td', {}, `${number(watts)} W`), el('td', {}, `2 × ${number(cable, cable % 1 ? 1 : 0)} mm²`))))),
      el('p', { class: 'lead' }, `En parallèle, 1+ sur 1+ et 1− sur 1−. L’ampli doit tenir la charge indiquée.${wires.channels > 1 ? ` Pour ${app.cabinet.count} caissons : ${wires.channels} canaux.` : ''}`));
    const sections = [
      ['Caisson', facts(data.box)],
      ['Haut-parleur', facts(data.speaker)],
      ['Matériel', tick('goods', data.goods)],
      ['Montage', tick('steps', data.steps, true)],
      ['Câblage', cables],
      ['Réglages', facts(data.settings)],
      ['Contrôles', tick('checks', data.checks, true)],
    ];
    const at = this.page.scrollTop;
    this.sections = sections.map(([name, content]) => el('section', {}, el('h2', {}, name), content));
    this.page.replaceChildren(...this.sections);
    this.links.replaceChildren(...sections.map(([name], i) => el('button', { type: 'button', onclick: () => this.page.scrollTo({ top: this.sections[i].offsetTop - 8, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }) }, name)));
    this.page.scrollTop = at;
    this.mark();
  }

  mark() {
    if (!this.sections) return;
    const end = this.page.scrollTop + this.page.clientHeight >= this.page.scrollHeight - 4;
    const now = end ? this.sections.length - 1 : this.sections.findLastIndex((section) => section.offsetTop <= this.page.scrollTop + 90);
    [...this.links.children].forEach((link, i) => link.setAttribute('aria-pressed', String(i === Math.max(0, now))));
  }
}
