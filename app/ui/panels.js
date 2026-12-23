import { closePopover, el, field, icon, number, popover } from './dom.js';
import { openClipboard, openDriver, openFiles } from './sheet.js';
import { DRIVERS, findDriver } from '../core/drivers.js';
import { KINDS, build } from '../core/templates.js';
import { section } from '../core/drawing.js';
import { leastWidth, outerWidth } from '../core/cabinet.js';

const fullName = (driver) => [driver.brand, driver.model].filter(Boolean).join(' ');
export { fullName };

export function thumbnail(cabinet, driver) {
  const { width, height, content } = section(cabinet, driver);
  const holder = el('span', { class: 'thumbnail' });
  const size = Math.max(width, height);
  holder.innerHTML = `<svg viewBox="${(width - size) / 2 - 8} ${height - size - 8} ${size + 16} ${size + 16}">${content}</svg>`;
  return holder;
}

export function filePicker(app) {
  const file = el('input', { type: 'file', accept: '.pdf,.png,.jpg,.jpeg,.webp,.wdr,.txt,.csv', multiple: true, hidden: true, onchange: async () => {
    const files = [...file.files];
    file.value = '';
    if (files.length) await openFiles(app, files);
  } });
  return file;
}

export const PENCIL = 'M4 16l1-4 8-8 3 3-8 8zM11.5 5.5l3 3';

export function openDrivers(app, anchor) {
  const list = el('div', { class: 'driver-list' });
  const search = el('input', { type: 'text', class: 'search', 'aria-label': 'Rechercher', spellcheck: false });
  const row = (driver) => {
    const own = app.custom.includes(driver);
    return el('div', { class: 'driver-row' },
      el('button', { class: 'driver', type: 'button', 'aria-pressed': String(driver.id === app.driver.id), onclick: () => {
        closePopover();
        app.setDriver(driver);
      } }, el('span', {}, fullName(driver)), el('i', {}, `Fs ${number(driver.fs)}`), el('i', {}, `Xmax ${number(driver.xmax, driver.xmax % 1 ? 1 : 0)}`), el('i', {}, `${number(driver.power)} W`)),
      el('button', { type: 'button', class: 'glyph', 'aria-label': own ? 'Modifier' : 'Modifier une copie', title: own ? 'Modifier' : 'Modifier une copie', onclick: () => openDriver(app, driver, !own) }, icon(PENCIL)),
      own && el('button', { type: 'button', class: 'glyph', 'aria-label': 'Supprimer', title: 'Supprimer', onclick: () => app.removeDriver(driver) && fill() }, icon('M4 6h12M8 6V4h4v2M6 6l.7 10h6.6L14 6')),
    );
  };
  const fill = () => {
    const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
    const match = (driver) => words.every((word) => `${fullName(driver)} ${driver.size} ${driver.size}"`.toLowerCase().includes(word));
    const own = app.custom.filter(match);
    const all = DRIVERS.filter(match);
    const sizes = [...new Set(all.map((driver) => driver.size))].sort((a, b) => a - b);
    list.replaceChildren(...(own.length ? [el('h3', {}, 'Les miens'), ...own.map(row)] : []), ...sizes.flatMap((size) => [el('h3', {}, `${size}″`), ...all.filter((driver) => driver.size === size).map(row)]));
  };
  search.addEventListener('input', fill);
  fill();
  const file = filePicker(app);
  popover(anchor, el('div', { class: 'drivers' }, search, list, el('div', { class: 'ways' },
    el('button', { type: 'button', class: 'main', onclick: () => file.click() }, 'Importer des fiches'),
    el('button', { type: 'button', class: 'plain', onclick: () => openClipboard(app) }, 'Coller un lien ou du texte'),
    el('button', { type: 'button', class: 'plain', onclick: () => openDriver(app, null) }, 'À la main'), file)));
  search.focus();
  list.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'center' });
}

export function openSearch(app, anchor) {
  const { cabinet, driver } = app;
  const limits = (app.limits ??= { height: Math.ceil(cabinet.height / 10) * 10, width: Math.ceil(outerWidth(cabinet) / 10) * 10, depth: Math.ceil(cabinet.depth / 10) * 10, from: 40 });
  limits.width = Math.max(limits.width, leastWidth(cabinet, driver) + 2 + 2 * cabinet.thickness);
  const make = (label, key, unit, low, high) => field({ label, unit, value: limits[key], low, high, onset: (value) => (limits[key] = value) });
  const go = el('button', { type: 'button', class: 'main', onclick: () => {
    if (app.searching) return app.stopSearch();
    app.startSearch({ height: limits.height, width: limits.width, depth: limits.depth }, { from: limits.from, to: 105 });
  } }, app.searching ? 'Arrêter' : 'Chercher');
  const bar = el('progress', { max: 1, value: 0 });
  app.onsearch = (progress) => {
    go.textContent = progress === null ? 'Chercher' : 'Arrêter';
    bar.value = progress ?? 0;
    bar.style.opacity = progress === null ? 0 : 1;
  };
  popover(anchor, el('div', { class: 'seek' }, make('Hauteur max', 'height', 'mm', 300, 1800), make('Largeur max', 'width', 'mm', leastWidth(cabinet, driver) + 2 + 2 * cabinet.thickness, 1800), make('Profondeur max', 'depth', 'mm', 250, 1800), make('Descendre à', 'from', 'Hz', 25, 70), go, bar), { side: 'above' });
}

export function fillDrawer(app, drawer) {
  const kinds = el('div', { class: 'kinds' }, KINDS.map(({ id, name }) => el('button', { type: 'button', onclick: () => app.create(id, name) }, thumbnail(build(id, app.driver), app.driver), el('span', {}, name))));
  const items = app.library.map((cabinet) => {
    const driver = findDriver(cabinet.driver.ref, app.custom);
    if (!driver) return null;
    const compared = app.pinned?.id === cabinet.id;
    return el('div', { class: 'item', 'aria-current': cabinet.id === app.cabinet.id ? 'true' : null },
      el('button', { type: 'button', class: 'open', onclick: () => app.open(cabinet) }, thumbnail(cabinet, driver), el('span', {}, el('b', {}, cabinet.name), el('i', {}, fullName(driver)), el('i', {}, `${number(cabinet.height)} × ${number(outerWidth(cabinet))} × ${number(cabinet.depth)}`), cabinet.source && el('i', {}, cabinet.source))),
      cabinet.id !== app.cabinet.id && el('button', { type: 'button', class: 'glyph', 'aria-pressed': String(compared), 'aria-label': 'Comparer', title: 'Comparer', onclick: () => app.pin(compared ? null : cabinet) }, icon('M3 14c3 0 3-8 7-8s4 5 7 5M3 10c3 0 4 5 7 5s4-8 7-8')),
      el('button', { type: 'button', class: 'glyph', 'aria-label': 'Dupliquer', title: 'Dupliquer', onclick: () => app.duplicate(cabinet) }, icon('M7 7h9v9H7zM4 13V4h9')),
      app.library.length > 1 && el('button', { type: 'button', class: 'glyph', 'aria-label': 'Supprimer', title: 'Supprimer', onclick: () => app.discard(cabinet) }, icon('M4 6h12M8 6V4h4v2M6 6l.7 10h6.6L14 6')),
    );
  });
  drawer.replaceChildren(el('div', { class: 'scroll' }, el('h2', {}, 'Nouveau'), kinds, el('h2', {}, 'Caissons'), el('div', { class: 'items' }, items)));
}
