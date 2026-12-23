import { choice, el, field, icon, number } from './dom.js';
import { PENCIL, filePicker, fullName, thumbnail } from './panels.js';
import { openClipboard, openDriver } from './sheet.js';
import { helpers } from '../compute.js';
import { DRIVERS, findDriver } from '../core/drivers.js';
import { KINDS } from '../core/templates.js';
import { pairsOf, shortlist, verdict } from '../core/design.js';
import { outerWidth } from '../core/cabinet.js';

const ROUNDS = [[0.35, 20], [0.2, 20], [0.1, 24]];
const kindName = (kind) => KINDS.find(({ id }) => id === kind).name;

export class Design {
  constructor(app) {
    this.app = app;
    this.wish = { from: 40, to: 110, fb: null, level: null, kind: '', pool: '', drivers: 1, count: 1 };
    this.limits = { height: 900, width: 700, depth: 900 };
    this.found = [];
  }

  get running() {
    return !!this.token;
  }

  pool() {
    const { pool } = this.wish;
    const all = [...this.app.custom, ...DRIVERS];
    if (!pool) return all;
    if (pool === 'own') return this.app.custom;
    return pool.startsWith('size:') ? all.filter(({ size }) => size === Number(pool.slice(5))) : all.filter(({ id }) => id === pool);
  }

  fillPool() {
    const { wish, app: { custom } } = this;
    const sizesOf = (list) => [...new Set(list.map(({ size }) => size))].sort((a, b) => a - b);
    const option = (value, text) => el('option', { value, selected: wish.pool === value }, text);
    const group = (label, list) => el('optgroup', { label }, list.map((driver) => option(driver.id, fullName(driver))));
    if (!this.pool().length) wish.pool = '';
    this.speakers.replaceChildren(
      option('', 'Tous'),
      ...(custom.length ? [option('own', 'Tous les miens')] : []),
      ...sizesOf([...custom, ...DRIVERS]).map((size) => option(`size:${size}`, `Tous les ${size}″`)),
      ...(custom.length ? [group('Les miens', custom)] : []),
      ...sizesOf(DRIVERS).map((size) => group(`${size}″`, DRIVERS.filter((driver) => driver.size === size))),
    );
    this.showPencil();
  }

  showPencil() {
    const { custom } = this.app;
    const driver = findDriver(this.wish.pool, custom);
    const label = custom.includes(driver) ? 'Modifier' : 'Modifier une copie';
    this.pencil.hidden = !driver;
    this.pencil.title = label;
    this.pencil.setAttribute('aria-label', label);
  }

  take(driver, several) {
    this.wish.pool = several ? 'own' : driver.id;
    this.fillPool();
    if (!several) this.run();
  }

  open() {
    if (this.dialog) return;
    const { wish, limits } = this;
    const make = (label, target, key, unit, low, high, optional) => field({ label, unit, low, high, optional, value: target[key], onset: (value) => (target[key] = value) });
    const pick = (label, key, options) => el('label', { class: 'field' }, el('span', {}, label), el('select', { onchange: ({ target }) => (wish[key] = target.value) }, options));
    const option = (value, text, key) => el('option', { value, selected: wish[key] === value }, text);
    const { app } = this;
    const known = [...app.custom, ...DRIVERS];
    this.found = this.found.filter(({ driver }) => known.includes(driver));
    this.speakers = el('select', { 'aria-label': 'Haut-parleur', onchange: ({ target }) => {
      wish.pool = target.value;
      this.showPencil();
    } });
    this.pencil = el('button', { type: 'button', class: 'glyph', onclick: () => {
      const driver = findDriver(wish.pool, app.custom);
      openDriver(app, driver, !app.custom.includes(driver));
    } }, icon(PENCIL));
    this.fillPool();
    const file = filePicker(app);
    const way = (text, onclick) => el('button', { type: 'button', onclick }, text);
    const pair = (key, label, values) => {
      const node = choice({ label, options: values, value: wish[key], onset: (value) => {
        wish[key] = value;
        node.set(value);
      } });
      return node;
    };
    this.go = el('button', { type: 'button', class: 'main', onclick: () => (this.running ? this.stop() : this.run()) });
    this.bar = el('progress', { max: 1, value: 0 });
    this.grid = el('div', { class: 'offers' });
    this.dialog = el('dialog', { class: 'sheet design', onclose: () => {
      this.stop();
      this.dialog.remove();
      this.dialog = null;
    }, onkeydown: (event) => event.stopPropagation() },
      el('div', { class: 'asks' },
        el('h2', {}, 'Concevoir'),
        el('section', {}, make('Descend à', wish, 'from', 'Hz', 20, 90), make('Monte à', wish, 'to', 'Hz', 60, 250), make('Accord (Fb)', wish, 'fb', 'Hz', 18, 120, 'libre'), make('Niveau maximum', wish, 'level', 'dB', 90, 160, 'libre')),
        el('section', {}, el('div', { class: 'field' }, el('span', {}, 'Haut-parleur'), el('div', { class: 'speaker-pick' }, this.pencil, this.speakers)), el('div', { class: 'intake' }, way('Importer', () => file.click()), way('Coller', () => openClipboard(app)), way('À la main', () => openDriver(app, null)), file), pick('Type', 'kind', [option('', 'Tous', 'kind'), ...KINDS.filter(({ id }) => id !== 'blank').map(({ id, name }) => option(id, name, 'kind'))]), pair('drivers', 'HP par caisson', [[1, '1'], [2, '2']]), pair('count', 'Caissons', [1, 2, 4, 8].map((n) => [n, `×${n}`]))),
        el('section', {}, make('Hauteur max', limits, 'height', 'mm', 300, 2000), make('Largeur max', limits, 'width', 'mm', 250, 2000), make('Profondeur max', limits, 'depth', 'mm', 250, 2000)),
        this.go, this.bar),
      el('div', { class: 'results' }, el('button', { type: 'button', class: 'glyph close', 'aria-label': 'Fermer', onclick: () => this.dialog.close() }, icon('M5 5l10 10M15 5L5 15')), this.grid));
    document.body.append(this.dialog);
    this.dialog.showModal();
    document.activeElement?.blur();
    if (this.found.length) this.show();
    else this.run();
  }

  show(progress = null) {
    if (!this.dialog) return;
    this.go.textContent = this.running ? 'Arrêter' : 'Chercher';
    this.bar.style.opacity = this.running ? 1 : 0;
    if (progress !== null) this.bar.value = progress;
    const asked = this.asked;
    const seen = new Set();
    const offers = this.found.filter(({ report }) => report).map((offer) => ({ offer, checks: verdict(offer.report, asked) })).sort((a, b) => b.checks.good - a.checks.good || a.offer.cost - b.offer.cost).filter(({ offer }) => {
      const key = `${offer.kind}|${offer.driver.id}`;
      return !seen.has(key) && seen.add(key);
    });
    const value = (name, text, good) => el('div', { class: good ? null : 'bad' }, el('dt', {}, name), el('dd', {}, text));
    this.grid.replaceChildren(...offers.map(({ offer, checks }) => {
      const { report, cabinet, driver, kind } = offer;
      return el('button', { type: 'button', class: 'offer', onclick: () => this.adopt(offer) },
        thumbnail(cabinet, driver),
        el('span', { class: 'who' }, el('b', {}, kindName(kind)), el('i', {}, `${cabinet.driver.n > 1 ? `${cabinet.driver.n} × ` : ''}${fullName(driver)}`)),
        el('dl', {},
          value('−3 dB', `${report.low ? number(report.low) : '< 15'} – ${report.high ? number(report.high) : '> 400'} Hz`, checks.low && checks.high),
          value('Fb', report.fb ? `${number(report.fb, 1)} Hz` : '–', checks.fb),
          value('Maximum', `${number(report.level)} dB`, checks.level),
          value('Taille', `${number(cabinet.height)} × ${number(outerWidth(cabinet))} × ${number(cabinet.depth)}`, true)));
    }), ...(this.empty ? [el('p', { class: 'empty' }, this.empty)] : []));
  }

  stop() {
    this.token = null;
    this.show();
  }

  async run() {
    const { app } = this;
    if (app.searching) app.stopSearch();
    if (this.wish.to < this.wish.from * 1.3) {
      this.found = [];
      this.empty = 'La plage est trop étroite';
      return this.show();
    }
    const token = (this.token = {});
    const wish = { ...this.wish };
    const limits = { ...this.limits };
    const crew = helpers();
    this.asked = wish;
    this.found = [];
    this.empty = '';
    this.show(0);
    const alive = () => this.token === token;
    const pairs = pairsOf(this.pool(), wish);
    const drafts = [];
    const chunks = [];
    for (let i = 0; i < pairs.length; i += 8) chunks.push(pairs.slice(i, i + 8));
    const work = (jobs, act) => Promise.all(crew.map(async (channel) => {
      while (jobs.length && alive()) await act(channel, jobs.shift());
    }));
    try {
      const total = chunks.length;
      await work(chunks, async (channel, list) => {
        const answers = await channel.ask('drafts', { pairs: list, limits, wish });
        answers.forEach((answer, i) => answer && drafts.push({ ...answer, driver: list[i].driver }));
        if (alive()) this.show((0.3 * (total - chunks.length)) / total);
      });
      if (!alive()) return;
      this.found = shortlist(drafts);
      let done = 0;
      for (const [round, [sigma, generations]] of ROUNDS.entries()) {
        await work([...this.found], async (channel, offer) => {
          const answer = await channel.ask('refine', { cabinet: offer.cabinet, driver: offer.driver, limits, wish, sigma, generations, seed: 7 + round });
          if (!alive()) return;
          Object.assign(offer, answer);
          this.show(0.3 + (0.7 * ++done) / (this.found.length * ROUNDS.length));
        });
        if (!alive()) return;
      }
      if (!this.found.some(({ report }) => report)) this.empty = 'Rien de constructible dans ces dimensions';
    } catch (error) {
      console.error(error);
      this.empty = 'Calcul interrompu';
    }
    if (alive()) this.stop();
  }

  adopt({ kind, cabinet, driver, report }) {
    const wish = this.asked;
    this.dialog.close();
    this.app.adopt({ ...structuredClone(cabinet), kind, count: wish.count, watts: driver.power, filters: { hpf: Math.max(20, Math.round((report.fb ?? report.low ?? wish.from) * 0.92)), lpf: wish.to } }, `${kindName(kind)} ${number(report.low ?? wish.from)}–${number(Math.min(report.high ?? 400, wish.to))} Hz`);
  }
}
