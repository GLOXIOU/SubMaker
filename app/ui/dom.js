export function el(tag, properties = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(properties)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key === 'class') node.className = value;
    else if (key in node && key !== 'list' && key !== 'form') node[key] = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
  return node;
}

export function svg(tag, attributes = {}, ...children) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attributes)) if (value !== undefined && value !== null) node.setAttribute(key, value);
  node.append(...children);
  return node;
}

export const icon = (path) => svg('svg', { viewBox: '0 0 20 20' }, svg('path', { d: path }));

const formats = new Map();
export function number(value, digits = 0) {
  if (!Number.isFinite(value)) return '–';
  if (!formats.has(digits)) formats.set(digits, new Intl.NumberFormat('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits }));
  return formats.get(digits).format(value);
}

export const parse = (text) => Number.parseFloat(String(text).replace(/[\s\u00a0\u202f]/g, '').replace(',', '.'));

export const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const easeOut = (t) => 1 - (1 - t) ** 4;
export const easeBoth = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

let opened = null;
export function closePopover() {
  if (!opened) return;
  const { node, stop } = opened;
  opened = null;
  stop();
  node.classList.add('leaving');
  node.inert = true;
  setTimeout(() => node.remove(), 160);
}

export function popover(anchor, content, { side = 'below', onclose } = {}) {
  const again = opened?.anchor === anchor;
  closePopover();
  if (again) return null;
  const node = el('div', { class: 'popover' }, content);
  document.body.append(node);
  const box = anchor.getBoundingClientRect();
  const size = { width: node.offsetWidth, height: node.offsetHeight };
  const left = Math.min(innerWidth - size.width - 16, Math.max(16, box.left - 14));
  const above = side === 'above' || box.bottom + size.height + 12 > innerHeight;
  const top = above ? Math.max(56, box.top - size.height - 10) : box.bottom + 10;
  node.style.left = `${left}px`;
  node.style.top = `${top}px`;
  node.style.transformOrigin = `${box.left + 20 - left}px ${above ? '100%' : '0'}`;
  const outside = (event) => {
    if (!node.contains(event.target) && !anchor.contains(event.target)) closePopover();
  };
  const escape = (event) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      closePopover();
    }
  };
  addEventListener('pointerdown', outside, true);
  addEventListener('keydown', escape, true);
  opened = {
    node,
    anchor,
    stop: () => {
      removeEventListener('pointerdown', outside, true);
      removeEventListener('keydown', escape, true);
      onclose?.();
    },
  };
  requestAnimationFrame(() => node.classList.add('shown'));
  return node;
}

export function field({ label, value, unit = '', digits = 0, low = 0, high = 99999, optional = '', onset }) {
  const show = () => (optional && (value === null || value === undefined) ? '' : number(value, digits));
  const input = el('input', { type: 'text', inputMode: 'decimal', value: show(), placeholder: optional, 'aria-label': label });
  const fit = () => (input.style.width = `${Math.max(2, (input.value || optional).length) + 1.7}ch`);
  const commit = () => {
    if (optional && !input.value.trim()) {
      const changed = value !== null;
      value = null;
      fit();
      if (changed) onset(null);
      return;
    }
    const wanted = parse(input.value);
    const kept = Number.isFinite(wanted) ? Math.min(high, Math.max(low, wanted)) : value;
    const changed = Number.isFinite(kept) && !(value !== null && Math.abs(kept - value) <= 1e-9);
    value = kept;
    input.value = show();
    fit();
    if (changed) onset(value);
  };
  input.addEventListener('focus', () => input.select());
  input.addEventListener('input', fit);
  input.addEventListener('change', commit);
  input.addEventListener('keydown', (event) => {
    event.stopPropagation();
    if (event.key === 'Enter') input.blur();
    if (event.key === 'Escape') {
      input.value = show();
      input.blur();
    }
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      const step = (event.shiftKey ? 10 : 1) * 10 ** -digits * (event.key === 'ArrowUp' ? 1 : -1);
      input.value = String((parse(input.value) || low) + step);
      commit();
      input.select();
    }
  });
  fit();
  const node = el('label', { class: 'field' }, el('span', {}, label), el('b', {}, input, unit && el('i', {}, unit)));
  node.set = (next) => {
    value = next;
    if (document.activeElement !== input) {
      input.value = show();
      fit();
    }
  };
  return node;
}

export function choice({ label, options, value, onset }) {
  const buttons = options.map(([key, text]) => el('button', { type: 'button', onclick: () => key !== value && onset(key) }, text));
  const node = el('div', { class: 'choice', role: 'group', 'aria-label': label ?? '' }, label && el('span', {}, label), el('div', {}, buttons));
  node.set = (next) => {
    value = next;
    buttons.forEach((button, i) => button.setAttribute('aria-pressed', options[i][0] === next));
  };
  node.set(value);
  return node;
}
