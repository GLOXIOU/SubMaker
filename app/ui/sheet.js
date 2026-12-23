import { closePopover, el, field, number } from './dom.js';
import { assemble, deduce } from '../core/datasheet.js';
import { isLink, openPdf, readFile, readLink, readText } from './reader.js';

const FIELDS = {
  Moteur: [
    ['fs', 'Fs', 'Hz', 1, 8, 250], ['re', 'Re', 'Ω', 2, 0.8, 40], ['le', 'Le', 'mH', 2, 0, 12], ['qms', 'Qms', '', 2, 0.4, 40], ['qes', 'Qes', '', 2, 0.08, 5], ['qts', 'Qts', '', 2, 0.07, 4],
    ['bl', 'Bl', 'T·m', 1, 2, 80], ['mms', 'Mms', 'g', 1, 3, 1500], ['vas', 'Vas', 'L', 1, 0.5, 2500], ['sd', 'Sd', 'cm²', 0, 40, 3500], ['xmax', 'Xmax', 'mm', 1, 0.8, 60],
  ],
  Puissance: [['power', 'Puissance', 'W', 0, 10, 12000], ['impedance', 'Impédance', 'Ω', 0, 1, 32]],
  Dimensions: [
    ['outer', 'Diamètre', 'mm', 1, 90, 700], ['cutout', 'Perçage', 'mm', 1, 80, 680], ['bolts', 'Entraxe vis', 'mm', 1, 82, 698], ['depth', 'Profondeur', 'mm', 0, 30, 450], ['coil', 'Bobine', 'mm', 0, 18, 200], ['magnet', 'Aimant', 'mm', 0, 30, 400], ['weight', 'Poids', 'kg', 1, 0.3, 60],
  ],
};
const NAMES = Object.fromEntries(Object.values(FIELDS).flat().map(([key, name, unit, digits]) => [key, { name, unit, digits }]));
const RIVALS = { qts: ['qes'], qes: ['bl', 'qts'], qms: ['qts'], bl: ['qes'], mms: ['vas', 'cms', 'bl'], vas: ['mms', 'cms', 'bl'] };
const OWN = ['fs', 're', 'le', 'qms', 'qes', 'mms', 'sd', 'xmax', 'power', 'impedance', 'outer', 'cutout', 'depth', 'coil', 'weight', 'bolts', 'magnet', 'limit'];

const same = (a, b) => `${a.brand} ${a.model}`.toLowerCase().replace(/[^a-z\d]/g, '') === `${b.brand} ${b.model}`.toLowerCase().replace(/[^a-z\d]/g, '');

export async function openFiles(app, files) {
  closePopover();
  const drafts = [];
  const failed = [];
  for (const [i, file] of files.entries()) {
    const place = files.length > 1 ? ` ${i + 1} / ${files.length}` : '';
    if (files.length > 1) app.notice(`Lecture${place}`, { ms: 60000 });
    const draft = await readFile(file, () => app.notice(`Lecture de l’image${place}`, { ms: 60000 })).catch((error) => console.warn(error));
    if (draft) drafts.push(draft);
    else failed.push(file.name);
  }
  app.quiet();
  if (drafts.length) review(app, drafts);
  if (failed.length) app.notice(`Illisible : ${failed.join(', ')}`);
}

export function openText(app, text, silent) {
  if (isLink(text)) {
    openLink(app, text.trim());
    return true;
  }
  const read = readText(text);
  if (!read) {
    if (!silent) app.notice('Pas de fiche technique dans le presse-papiers');
    return false;
  }
  closePopover();
  review(app, [read]);
  return true;
}

export async function openLink(app, address) {
  closePopover();
  app.notice('Lecture du lien', { ms: 60000 });
  try {
    const draft = await readLink(address, () => app.notice('Lecture de l’image', { ms: 60000 }));
    app.quiet();
    if (draft) review(app, [draft]);
    else app.notice('Pas de fiche technique sur cette page : essaie le lien du PDF');
  } catch (error) {
    console.warn(error);
    app.notice('Page inaccessible : télécharge le PDF ou copie le tableau', { ms: 6000 });
  }
}

export async function openClipboard(app) {
  const items = await navigator.clipboard.read().catch(() => []);
  for (const item of items) {
    const type = item.types.find((kind) => kind.startsWith('image/'));
    if (type) return openFiles(app, [new File([await item.getType(type)], 'Haut-parleur.png', { type })]);
  }
  openText(app, await navigator.clipboard.readText().catch(() => ''));
}

const sound = (draft) => {
  const { missing, doubts, guessed } = deduce(draft.values);
  return !draft.image && !['outer', 'cutout', 'depth', 'sd'].some((key) => guessed.has(key)) && !draft.drawn?.length && !missing.length && !doubts.length;
};

async function keep(app, draft, values) {
  const twin = draft.id ? null : app.custom.find((item) => same(item, draft));
  const driver = assemble({ id: draft.id ?? twin?.id ?? `perso-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, brand: draft.brand, model: draft.model, values });
  const place = app.custom.findIndex((item) => item.id === driver.id);
  if (place < 0) app.custom.unshift(driver);
  else app.custom[place] = driver;
  app.saveSettings();
  const { source } = draft;
  if (source && !source.stored) await window.desk.saveSheet(driver.id, source.extension, source.bytes).catch(() => app.notice('La fiche n’a pas pu être gardée'));
  return driver;
}

function deliver(app, driver, several) {
  const own = driver.id === app.driver.id;
  if (own || (!several && !app.design.dialog)) app.setDriver(driver, true);
  if (app.design.dialog) app.design.take(driver, several);
}

async function review(app, drafts, place = 0, added = 0) {
  const total = drafts.length;
  if (place >= total) {
    if (total > 1) app.notice(added ? `${added} ${added > 1 ? 'haut-parleurs ajoutés' : 'haut-parleur ajouté'}` : 'Aucun ajout');
    if (added && total > 1 && app.design.dialog) app.design.run();
    return;
  }
  const next = (count) => review(app, drafts, place + 1, added + count);
  const finish = (driver) => {
    deliver(app, driver, total > 1);
    if (total > 1) next(1);
  };
  const rest = drafts.slice(place);
  const all = total > 1 && rest.filter(sound).length > 1 ? async () => {
    let count = 0;
    const left = [];
    for (const draft of rest) {
      if (!sound(draft)) {
        left.push(draft);
        continue;
      }
      const driver = await keep(app, draft, deduce(draft.values).values);
      draft.source?.pdf?.loadingTask?.destroy();
      deliver(app, driver, true);
      count++;
    }
    drafts.splice(place, rest.length, ...rest.filter((draft) => !left.includes(draft)), ...left);
    review(app, drafts, place + count, added + count);
  } : null;
  edit(app, drafts[place], { finish, skip: total > 1 ? () => next(0) : null, all, step: total > 1 ? `${place + 1} / ${total}` : '' });
}

export async function openDriver(app, driver, copy) {
  const values = driver ? Object.fromEntries(OWN.filter((key) => driver[key] !== undefined).map((key) => [key, driver[key]])) : {};
  const stored = driver && !copy ? await window.desk.readSheet(driver.id).catch(() => null) : null;
  let source = null;
  if (stored) {
    source = { extension: stored.extension, bytes: new Uint8Array(stored.bytes), stored: true };
    if (stored.extension === 'pdf') source.pdf = await openPdf(source.bytes).catch(() => null);
  }
  closePopover();
  edit(app, { id: copy ? null : driver?.id, brand: driver?.brand ?? '', model: driver ? `${driver.model}${copy ? ' modifié' : ''}` : '', values, source }, { finish: (saved) => deliver(app, saved) });
}

async function show(source, viewer) {
  if (source.pdf?.loadingTask.destroyed) source.pdf = await openPdf(source.bytes);
  if (source.pdf) {
    const width = Math.max(420, viewer.clientWidth - 24);
    for (let n = 1; n <= Math.min(8, source.pdf.numPages); n++) {
      const page = await source.pdf.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: (width / base.width) * Math.min(2, devicePixelRatio || 1) * 1.25 });
      const canvas = el('canvas', { width: Math.round(viewport.width), height: Math.round(viewport.height) });
      viewer.append(canvas);
      await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport }).promise;
    }
  } else if (source.extension !== 'pdf') {
    const link = URL.createObjectURL(new Blob([source.bytes], { type: `image/${source.extension === 'jpg' ? 'jpeg' : source.extension}` }));
    viewer.append(el('img', { src: link, alt: '', onload: () => URL.revokeObjectURL(link) }));
  }
}

function edit(app, { id = null, brand, model, values, source = null, image = false, drawn = [], count }, { finish, skip = null, all = null, step = '' }) {
  const faint = new Set(drawn);
  const message = image ? 'Lu sur une image : vérifie chaque valeur.' : source && count < 4 ? 'Valeurs introuvables sur cette fiche : recopie-les.' : '';
  document.querySelector('dialog.sheet:not(.design)')?.remove();
  const given = { ...values };
  let result = deduce(given);
  const nodes = {};
  const status = el('div', { class: 'status', role: 'status' });
  const title = el('input', { type: 'text', value: model, spellcheck: false, 'aria-label': 'Modèle', placeholder: 'Modèle' });
  const maker = el('input', { type: 'text', value: brand, spellcheck: false, 'aria-label': 'Marque', placeholder: 'Marque' });

  const refresh = (warned) => {
    result = deduce(given);
    for (const [key, node] of Object.entries(nodes)) {
      node.set(result.values[key]);
      node.dataset.state = result.missing.includes(key) ? 'missing' : result.guessed.has(key) || faint.has(key) ? 'guessed' : result.derived.has(key) ? 'derived' : '';
    }
    const twin = !id && app.custom.some((item) => same(item, { brand: maker.value, model: title.value }));
    status.replaceChildren(
      ...(twin ? [el('p', {}, 'Déjà dans ta liste : il sera remplacé.')] : []),
      ...(message ? [el('p', {}, message)] : []),
      ...result.doubts.map(({ key, given: found, expected }) => {
        const { name, digits } = NAMES[key];
        if (!Number.isFinite(expected)) return el('p', { class: 'bad' }, 'Le perçage doit être plus petit que le diamètre.');
        return el('p', { class: 'bad' }, `${name} : ${number(found, digits)} indiqué, ${number(expected, digits)} d’après le reste.`, el('button', { type: 'button', onclick: () => {
          delete given[key];
          refresh();
        } }, 'Prendre le calcul'));
      }),
      ...(warned && result.missing.length ? [el('p', { class: 'bad' }, `Il manque : ${result.missing.map((key) => NAMES[key].name).join(', ')}.`)] : []),
      ...(result.guessed.size || faint.size ? [el('p', {}, '≈ estimé ou lu sur un dessin : à vérifier avant de percer.')] : []),
    );
  };

  const groups = Object.entries(FIELDS).map(([group, list]) =>
    el('section', {}, el('h3', {}, group), el('div', {}, list.map(([key, label, unit, digits, low, high]) =>
      (nodes[key] = field({ label, unit, digits, low, high, value: result.values[key], onset: (value) => {
        for (const rival of RIVALS[key] ?? []) delete given[rival];
        given[key] = value;
        faint.delete(key);
        refresh();
      } }))))),
  );

  const save = async () => {
    refresh(true);
    if (result.missing.length || result.values.cutout >= result.values.outer) return;
    const driver = await keep(app, { id, brand: maker.value.trim(), model: title.value.trim(), source }, result.values);
    dialog.close();
    finish(driver);
  };

  const viewer = source && el('div', { class: 'viewer' });
  const dialog = el('dialog', { class: `sheet${source ? ' wide' : ''}`, onclose: () => {
    source?.pdf?.loadingTask?.destroy();
    dialog.remove();
  }, onkeydown: (event) => event.stopPropagation() },
    viewer,
    el('div', { class: 'form' },
      el('header', {}, maker, step && el('span', { class: 'step' }, step), title),
      status,
      el('div', { class: 'groups' }, groups),
      el('footer', {}, all && el('button', { type: 'button', class: 'plain first', onclick: () => {
        dialog.close();
        all();
      } }, 'Tout ajouter'), skip && el('button', { type: 'button', class: 'plain', onclick: () => {
        dialog.close();
        skip();
      } }, 'Passer'), el('button', { type: 'button', class: 'plain', onclick: () => dialog.close() }, 'Annuler'), el('button', { type: 'button', class: 'main', onclick: save }, id ? 'Enregistrer' : 'Ajouter')),
    ),
  );
  for (const input of [maker, title]) input.addEventListener('change', () => refresh());
  document.body.append(dialog);
  dialog.showModal();
  refresh();
  if (source) show(source, viewer).catch((error) => console.warn(error));
  if (!model) title.focus();
  else document.activeElement?.blur();
}
