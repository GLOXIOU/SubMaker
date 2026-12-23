import { readSheet, readWinisd, rowsOf } from '../core/datasheet.js';

const IMAGES = ['png', 'jpg', 'jpeg', 'webp'];
const TEXTS = ['wdr', 'txt', 'csv'];
const TYPES = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
const here = (path) => new URL(path, import.meta.url).href;
const extensionOf = (file) => TYPES[file.type] ?? file.name.split('.').pop().toLowerCase();
const blank = () => ({ values: {}, brand: '', model: '', count: 0, drawn: [] });

export const isSheet = (file) => ['pdf', ...IMAGES, ...TEXTS].includes(extensionOf(file));
export const isLink = (text) => /^https?:\/\/\S+$/i.test(text.trim());

let engine = null;
export async function openPdf(bytes) {
  if (!engine) {
    engine = await import('../lib/pdf/pdf.min.mjs');
    engine.GlobalWorkerOptions.workerSrc = here('../lib/pdf/pdf.worker.min.mjs');
  }
  return engine.getDocument({ data: bytes.slice(), isEvalSupported: false, useWasm: false, standardFontDataUrl: here('../lib/pdf/fonts/') }).promise;
}

async function printed(pdf) {
  const rows = [];
  for (let n = 1; n <= Math.min(6, pdf.numPages); n++) {
    const { items } = await (await pdf.getPage(n)).getTextContent();
    rows.push(...rowsOf(items.filter(({ str }) => str !== undefined).map(({ str, transform, width, height }) => ({ text: str, x: transform[4], y: transform[5], width, size: Math.hypot(transform[2], transform[3]) || height }))));
  }
  return rows;
}

async function pictures({ pdf, bytes, extension }) {
  const paint = async (width, height, draw) => {
    const scale = Math.min(6, Math.max(width > 2700 ? 0.4 : 1, 2700 / width));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    await draw(context, scale, canvas);
    return canvas;
  };
  if (!pdf) {
    const image = await createImageBitmap(new Blob([bytes], { type: `image/${extension === 'jpg' ? 'jpeg' : extension}` }));
    return [await paint(image.width, image.height, (context, scale, canvas) => context.drawImage(image, 0, 0, canvas.width, canvas.height))];
  }
  const list = [];
  for (let n = 1; n <= Math.min(3, pdf.numPages); n++) {
    const page = await pdf.getPage(n);
    const { width, height } = page.getViewport({ scale: 1 });
    list.push(await paint(width, height, (context, scale, canvas) => page.render({ canvas, canvasContext: context, viewport: page.getViewport({ scale }) }).promise));
  }
  return list;
}

async function recognised(source) {
  const { default: tesseract } = await import('../lib/ocr/tesseract.esm.min.js');
  const worker = await tesseract.createWorker('eng', 1, { workerPath: here('../lib/ocr/worker.min.js'), corePath: here('../lib/ocr/core.wasm.js'), langPath: here('../lib/ocr').replace(/\/$/, ''), workerBlobURL: false, cacheMethod: 'none', gzip: true });
  try {
    const rows = [];
    for (const canvas of await pictures(source)) {
      const { data } = await worker.recognize(canvas, {}, { blocks: true, text: false });
      const words = (data.blocks ?? []).flatMap(({ paragraphs }) => paragraphs.flatMap(({ lines }) => lines.flatMap((line) => line.words.map((word) => ({ ...word, tall: line.bbox.y1 - line.bbox.y0 })))));
      rows.push(...rowsOf(words.filter(({ text, confidence }) => confidence > 25 || /[a-z0-9]{2}/i.test(text)).map(({ text, bbox, tall }) => ({ text, x: bbox.x0, y: -bbox.y1, width: bbox.x1 - bbox.x0, size: tall }))));
    }
    return rows;
  } finally {
    worker.terminate();
  }
}

export async function readFile(file, onscan = () => {}) {
  const extension = extensionOf(file);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const bare = file.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ');
  if (TEXTS.includes(extension)) {
    const text = decode(bytes);
    const read = readWinisd(text) ?? readSheet(text.split(/\r?\n/), file.name);
    return read.count < 3 ? null : { ...read, model: read.model || bare };
  }
  if (extension !== 'pdf' && !IMAGES.includes(extension)) return null;
  const source = { extension, bytes };
  let read = blank();
  if (extension === 'pdf') {
    source.pdf = await openPdf(bytes);
    read = readSheet(await printed(source.pdf), file.name);
  }
  if (read.count < 4) {
    onscan();
    const seen = await recognised(source).then((rows) => readSheet(rows, file.name, { image: true })).catch((error) => {
      console.warn(error);
      return blank();
    });
    if (seen.count > read.count) read = { ...seen, image: true };
  }
  return { ...read, source, model: read.model || bare };
}

function decode(bytes) {
  if (bytes[0] === 255 && bytes[1] === 254) return new TextDecoder('utf-16le').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

export function readText(text) {
  const read = readWinisd(text) ?? readSheet(text.split(/\r?\n/));
  return read.count < 4 ? null : read;
}

const WHOLE = 'tr, dt, dd, li, p, h1, h2, h3, h4, td, th, div, span, section, table, ul, dl';
export function readPage(html, address) {
  const page = new DOMParser().parseFromString(html, 'text/html');
  for (const node of page.querySelectorAll('script, style, noscript, svg, template')) node.remove();
  const clean = (node) => node.textContent.replace(/\s+/g, ' ').trim();
  const rows = [page.title];
  for (const node of page.body.querySelectorAll('tr, dt, li, p, h1, h2, h3, h4, div, span')) {
    if (node.matches('tr')) rows.push([...node.cells].map(clean).join(' | '));
    else if (node.matches('dt')) rows.push(`${clean(node)} | ${node.nextElementSibling?.matches('dd') ? clean(node.nextElementSibling) : ''}`);
    else if (!node.closest('tr, dl') && !node.querySelector(WHOLE)) rows.push(clean(node));
    else if (!node.closest('tr, dl') && node.children.length > 1 && node.children.length < 5 && node.textContent.length < 90) rows.push([...node.children].map(clean).join(' | '));
  }
  const read = readSheet(rows.filter((row) => row && row.length < 400));
  const papers = [...page.querySelectorAll('a[href]')]
    .map((link) => ({ text: `${clean(link)} ${link.getAttribute('href')}`, href: URL.canParse(link.getAttribute('href'), address) ? new URL(link.getAttribute('href'), address).href : '' }))
    .filter(({ href }) => /^https?:.*\.pdf(?:$|[?#])/i.test(href))
    .sort((a, b) => /data|spec|fiche|sheet|techni/i.test(b.text) - /data|spec|fiche|sheet|techni/i.test(a.text));
  return { read, paper: papers[0]?.href ?? null };
}

export async function readLink(address, onscan, hop = true) {
  const { type, bytes, url } = await window.desk.fetchLink(address);
  const name = decodeURIComponent(new URL(url).pathname.split('/').pop() || 'fiche');
  const kind = TYPES[type] ?? (new TextDecoder().decode(bytes.slice(0, 5)) === '%PDF-' ? 'pdf' : null);
  if (kind) return readFile(new File([bytes], name.includes('.') ? name : `${name}.${kind}`, { type: kind === 'pdf' ? 'application/pdf' : type }), onscan);
  if (type !== 'text/html') return readText(decode(bytes));
  const { read, paper } = readPage(decode(bytes), url);
  if (read.count >= 6) return read;
  const found = paper && hop ? await readLink(paper, onscan, false).catch(() => null) : null;
  if (found && found.count > read.count) return found;
  return read.count >= 4 ? read : null;
}
