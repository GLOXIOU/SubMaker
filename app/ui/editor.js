import { clone, moveEnd, rayTo, resolve, shiftBoard } from '../core/cabinet.js';
import { number, parse, svg } from './dom.js';

const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const minus = (a, b) => [a[0] - b[0], a[1] - b[1]];
const along = (p, d, s) => [p[0] + d[0] * s, p[1] + d[1] * s];
const round = (value, unit) => Math.round(value / unit) * unit;
const freshId = () => `p${Math.random().toString(36).slice(2, 7)}`;

function away(board, point) {
  const s = Math.min(board.length, Math.max(0, dot(minus(point, board.a), board.dir)));
  const foot = along(board.a, board.dir, s);
  return { s, foot, distance: Math.hypot(point[0] - foot[0], point[1] - foot[1]) };
}

export class Editor {
  constructor({ canvas, overlay, stage, app }) {
    Object.assign(this, { canvas, overlay, stage, app });
    this.hover = null;
    this.drawing = false;
    this.busy = false;
    this.layers = {};
    for (const name of ['issues', 'highlight', 'sizes', 'handles']) overlay.append((this.layers[name] = svg('g', { class: name })));
    canvas.addEventListener('pointermove', (event) => !this.busy && this.look(event));
    canvas.addEventListener('pointerleave', () => !this.busy && this.setHover(null));
    canvas.addEventListener('pointerdown', (event) => this.press(event));
  }

  get active() {
    return this.app.mode === 'atelier' && this.app.view === 'section';
  }

  screen([x, y]) {
    const { body } = this.app;
    return this.stage.project((x + body.offset) / 1000, y / 1000, body.cut / 1000);
  }

  section(event) {
    const { body } = this.app;
    const [x, y] = this.stage.unproject(event.clientX, event.clientY, body.cut / 1000);
    return [x * 1000 - body.offset, y * 1000];
  }

  get scale() {
    const [a] = this.screen([0, 0]);
    const [b] = this.screen([100, 0]);
    return (b - a) / 100;
  }

  find(point) {
    const { geometry, driver, selection } = this.app;
    const reach = 9 / this.scale;
    if (selection && selection !== 'driver') {
      const board = geometry.board(selection);
      if (board?.role === 'inner') for (const key of ['a', 'b']) if (Math.hypot(...minus(point, board[key])) < 13 / this.scale) return { kind: 'end', id: board.id, key };
    }
    const { mount } = geometry;
    if (mount) {
      const delta = minus(point, mount.center);
      const deep = dot(delta, mount.axis);
      const lateral = Math.abs(dot(delta, mount.board.dir));
      const flat = mount.board.t / 2;
      const magnet = deep > driver.depth * 0.5 && lateral < driver.cutout * 0.28;
      const cone = deep > flat && lateral < (driver.cutout / 2) * (1 - (deep / driver.depth) * 0.75);
      if (deep < driver.depth + 6 && (magnet || cone)) return { kind: 'driver' };
    }
    let best = null;
    for (const board of geometry.boards) {
      if (board.id === 'bottom') continue;
      const { distance } = away(board, point);
      const gap = distance - board.t / 2;
      if (gap < reach && (!best || gap < best.gap)) best = { gap, board };
    }
    if (!best) return null;
    const { board } = best;
    if (board.id === 'top' || board.id === 'back') return { kind: board.id, id: board.id };
    return { kind: 'board', id: board.id };
  }

  setHover(hover) {
    const same = hover?.kind === this.hover?.kind && hover?.id === this.hover?.id && hover?.key === this.hover?.key;
    this.hover = hover;
    if (this.drawing) this.canvas.style.cursor = 'crosshair';
    else if (!hover) this.canvas.style.cursor = '';
    else if (hover.kind === 'top') this.canvas.style.cursor = 'ns-resize';
    else if (hover.kind === 'back') this.canvas.style.cursor = 'ew-resize';
    else if (hover.kind === 'board') {
      const { dir } = this.app.geometry.board(hover.id);
      this.canvas.style.cursor = Math.abs(dir[0]) > 0.92 ? 'ns-resize' : Math.abs(dir[1]) > 0.92 ? 'ew-resize' : 'move';
    } else this.canvas.style.cursor = 'grab';
    if (!same) this.draw();
  }

  look(event) {
    if (this.active) this.setHover(this.drawing ? null : this.find(this.section(event)));
    else this.canvas.style.cursor = this.app.view === 'space' && this.app.mode !== 'decoupe' ? 'grab' : '';
  }

  startDrawing(on) {
    this.drawing = on;
    this.canvas.style.cursor = on ? 'crosshair' : '';
    this.app.select(null);
  }

  land(cabinet, id, fixed, point, precise) {
    const geometry = resolve(cabinet);
    let target = point;
    if (fixed) {
      const delta = minus(point, fixed);
      const size = Math.hypot(...delta);
      if (size > 10 && !precise) {
        const angle = Math.atan2(delta[1], delta[0]);
        for (const [unit, slack] of [[Math.PI / 2, 0.075], [Math.PI / 4, 0.05]]) {
          const nearest = Math.round(angle / unit) * unit;
          if (Math.abs(angle - nearest) > slack) continue;
          const dir = [Math.cos(nearest), Math.sin(nearest)];
          target = along(fixed, dir, dot(delta, dir));
          break;
        }
      }
    }
    const slope = fixed ? Math.abs(target[0] - fixed[0]) / Math.max(1, Math.hypot(...minus(target, fixed))) : 1;
    let parent = null;
    for (const board of geometry.boards) {
      if (board.id === id || board.aOn === id || board.bOn === id) continue;
      const { distance } = away(board, target);
      const cross = fixed ? Math.abs((target[0] - fixed[0]) * board.dir[1] - (target[1] - fixed[1]) * board.dir[0]) / Math.max(1, Math.hypot(...minus(target, fixed))) : 1;
      if (cross > 0.25 && distance < board.t / 2 + 11 / this.scale && (!parent || distance < parent.distance)) parent = { distance, board };
    }
    if (parent) return { point: fixed ? target : away(parent.board, target).foot, on: parent.board.id };
    if (target[0] < 14 && slope > 0.4) return { point: [0, target[1]], on: 'face' };
    const unit = precise ? 1 : 5;
    if (!fixed) return { point: [round(target[0], unit), round(target[1], unit)] };
    const delta = minus(target, fixed);
    const size = Math.max(1, Math.hypot(...delta));
    return { point: along(fixed, [delta[0] / size, delta[1] / size], Math.max(30, round(size, unit))) };
  }

  press(event) {
    if (event.button) return;
    if (!this.active) return this.app.orbit(event);
    const start = this.section(event);
    const hit = this.drawing ? { kind: 'draw' } : this.find(start);
    if (!hit) return this.app.select(null);
    const { app, canvas } = this;
    const base = clone(app.cabinet);
    const geometry = resolve(base);
    const { offset } = app.body;
    const { scale } = this;
    if (hit.kind === 'driver') app.select('driver');
    else if (hit.kind !== 'draw' && hit.kind !== 'end') app.select(hit.id);
    canvas.setPointerCapture(event.pointerId);
    this.busy = true;
    if (hit.kind === 'driver') canvas.style.cursor = 'grabbing';
    let moved = false;
    let next = null;
    const drawn = hit.kind === 'draw' ? { id: freshId(), ...this.land(base, null, null, start, event.altKey) } : null;

    const move = (now) => {
      const pixels = [now.clientX - event.clientX, now.clientY - event.clientY];
      if (!moved && Math.hypot(...pixels) < 3) return;
      if (!moved) {
        moved = true;
        app.hold(true);
      }
      const precise = now.altKey;
      const unit = precise ? 1 : 5;
      const delta = [pixels[0] / scale, -pixels[1] / scale];
      const point = [start[0] + delta[0], start[1] + delta[1]];
      next = clone(base);
      if (hit.kind === 'top') next.height = Math.min(1800, Math.max(250, round(base.height + delta[1], unit)));
      else if (hit.kind === 'back') next.depth = Math.min(1800, Math.max(200, round(base.depth + delta[0], unit)));
      else if (hit.kind === 'board') {
        const board = geometry.board(hit.id);
        shiftBoard(next, hit.id, round(dot(delta, board.normal), unit));
        if (!board.aOn && !board.bOn) {
          const slide = round(dot(delta, board.dir), unit);
          const target = next.boards.find((item) => item.id === hit.id);
          target.a = along(target.a, board.dir, slide);
          target.b = along(target.b, board.dir, slide);
          if (next.driver.on === hit.id) next.driver.at = along(next.driver.at, board.dir, slide);
        }
      } else if (hit.kind === 'end') {
        const fixed = geometry.board(hit.id)[hit.key === 'a' ? 'b' : 'a'];
        const landing = this.land(base, hit.id, fixed, point, precise);
        moveEnd(next, hit.id, hit.key, landing.point);
        const board = next.boards.find((item) => item.id === hit.id);
        if (landing.on) board[`${hit.key}On`] = landing.on;
        else delete board[`${hit.key}On`];
      } else if (hit.kind === 'driver') {
        const center = along(geometry.mount.center, minus(point, start), 1);
        const magnet = along(center, geometry.mount.axis, app.driver.depth * 0.5);
        let best = null;
        for (const board of geometry.boards) {
          if (board.role !== 'inner' || board.length < app.driver.cutout) continue;
          const { distance, s } = away(board, center);
          const cost = board === geometry.mount.board ? distance - 40 : distance;
          if (!best || cost < best.cost) best = { cost, board, s };
        }
        if (best) {
          const { board } = best;
          const half = app.driver.outer / 2 + 6;
          const s = Math.min(Math.max(board.length - half, board.length / 2), Math.max(Math.min(half, board.length / 2), round(best.s, unit)));
          const lean = dot(minus(magnet, board.a), board.normal);
          const pointer = dot(minus(point, board.a), board.normal);
          const side = Math.sign(Math.abs(pointer) > 30 ? pointer : lean) || base.driver.side;
          next.driver = { ...base.driver, on: board.id, at: along(board.a, board.dir, s), side };
        }
      } else if (hit.kind === 'draw') {
        const landing = this.land(base, null, drawn.point, point, precise);
        next.boards.push({ id: drawn.id, a: drawn.point, b: landing.point, ...(drawn.on && { aOn: drawn.on }), ...(landing.on && { bOn: landing.on }) });
        app.selection = drawn.id;
      }
      app.body.anchor = -offset * 2;
      app.change(next, { final: false });
    };
    const end = () => {
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', end);
      canvas.removeEventListener('pointercancel', end);
      this.busy = false;
      if (hit.kind === 'draw') app.draw(false);
      if (moved && next) {
        if (hit.kind === 'draw' && resolve(next).board(drawn.id).length < 40) app.change(base, { final: false });
        else app.change(next, { final: true });
        app.hold(false);
      }
      canvas.style.cursor = '';
      this.draw();
    };
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
  }

  remove() {
    const { app } = this;
    const id = app.selection;
    if (!id || id === 'driver' || !app.cabinet.boards.some((board) => board.id === id)) return;
    if (app.cabinet.driver.on === id) return app.notice('Cette planche porte le haut-parleur');
    const next = clone(app.cabinet);
    const geometry = resolve(next);
    next.boards = next.boards.filter((board) => board.id !== id);
    for (const board of next.boards) {
      for (const key of ['a', 'b']) {
        if (board[`${key}On`] !== id) continue;
        board[key] = [...geometry.board(board.id)[key]];
        delete board[`${key}On`];
      }
    }
    app.select(null);
    app.change(next, { final: true });
  }

  nudge(dx, dy, unit) {
    const { app } = this;
    const board = app.geometry.board(app.selection);
    if (board?.role !== 'inner') return;
    const distance = dot([dx, dy], board.normal) * unit;
    if (Math.abs(distance) > 0.1) app.change(shiftBoard(clone(app.cabinet), board.id, distance), { final: true });
  }

  gaps(board) {
    const { geometry } = this.app;
    const list = [];
    for (const side of [-1, 1]) {
      const normal = [board.normal[0] * side, board.normal[1] * side];
      let best = null;
      for (const share of [0.5, 0.3, 0.7, 0.15, 0.85]) {
        const start = along(along(board.a, board.dir, board.length * share), normal, board.t / 2);
        const hit = rayTo(geometry, along(start, normal, 0.02), normal, board.id);
        if (hit && hit.distance > 12 && (!best || (hit.distance < best.distance - 1 && share === 0.5))) best = { start, end: along(start, normal, hit.distance), distance: hit.distance, side };
        if (best) break;
      }
      if (best) list.push(best);
    }
    return list;
  }

  size(from, to, value, onset, away = [0, 0]) {
    const a = this.screen(from);
    const b = this.screen(to);
    const p = [a[0] + away[0], a[1] + away[1]];
    const q = [b[0] + away[0], b[1] + away[1]];
    const upright = Math.abs(q[1] - p[1]) > Math.abs(q[0] - p[0]);
    const middle = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const length = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const tick = [(-(q[1] - p[1]) / length) * 4, ((q[0] - p[0]) / length) * 4];
    const text = number(value);
    const wide = text.length * 8.2 + 14;
    const group = svg('g', { class: onset ? 'size live' : 'size' },
      svg('path', { d: `M${p} L${q} M${p[0] - tick[0]} ${p[1] - tick[1]} L${p[0] + tick[0]} ${p[1] + tick[1]} M${q[0] - tick[0]} ${q[1] - tick[1]} L${q[0] + tick[0]} ${q[1] + tick[1]}` }),
      svg('rect', { x: middle[0] - wide / 2, y: middle[1] - 11, width: wide, height: 22, rx: 11 }),
      Object.assign(svg('text', { x: middle[0], y: middle[1] + 5, 'text-anchor': 'middle' }), { textContent: text }),
    );
    if (onset) group.addEventListener('pointerdown', (event) => {
      event.stopPropagation();
      event.preventDefault();
      this.type(middle, value, onset);
    });
    group.dataset.upright = upright;
    return group;
  }

  type([x, y], value, onset) {
    document.querySelector('.typing')?.remove();
    const input = Object.assign(document.createElement('input'), { className: 'typing', value: number(value) });
    input.style.left = `${x}px`;
    input.style.top = `${y}px`;
    let done = false;
    const close = (keep) => {
      if (done) return;
      done = true;
      const next = parse(input.value);
      input.remove();
      if (keep && Number.isFinite(next) && Math.round(next) !== Math.round(value)) onset(next);
    };
    input.addEventListener('keydown', (event) => {
      event.stopPropagation();
      if (event.key === 'Enter') close(true);
      if (event.key === 'Escape') close(false);
    });
    input.addEventListener('blur', () => close(true));
    document.body.append(input);
    input.focus();
    input.select();
  }

  draw() {
    const { layers, app } = this;
    for (const layer of Object.values(layers)) layer.replaceChildren();
    this.overlay.classList.toggle('off', !this.active || app.settling);
    if (!this.active || !app.geometry || app.settling) return;
    const { geometry, issues, selection, driver } = app;
    const outline = (quad) => svg('polygon', { points: quad.map((p) => this.screen(p).join()).join(' ') });
    const wrong = new Set(issues.map((issue) => issue.id));
    for (const id of wrong) if (geometry.board(id)) layers.issues.append(outline(geometry.board(id).quad));
    for (const id of new Set([selection, this.hover?.id])) {
      const board = id && geometry.board(id);
      if (!board) continue;
      const shape = outline(board.quad);
      if (id === selection) shape.classList.add('selected');
      layers.highlight.append(shape);
    }
    const change = (edit) => {
      const next = clone(app.cabinet);
      edit(next);
      app.change(next, { final: true });
    };
    const { depth, height } = geometry;
    layers.sizes.append(
      this.size([depth, 0], [depth, height], height, (value) => change((next) => (next.height = Math.min(1800, Math.max(250, value)))), [34, 0]),
      this.size([0, 0], [depth, 0], depth, (value) => change((next) => (next.depth = Math.min(1800, Math.max(200, value)))), [0, 30]),
    );
    const board = geometry.board(selection);
    if (board?.role === 'inner') {
      for (const gap of this.gaps(board)) layers.sizes.append(this.size(gap.start, gap.end, gap.distance, (value) => change((next) => shiftBoard(next, board.id, (gap.distance - Math.max(15, value)) * gap.side))));
      for (const key of ['a', 'b']) {
        const [x, y] = this.screen(board[key]);
        layers.handles.append(svg('circle', { cx: x, cy: y, r: 6, class: board[`${key}On`] ? 'joined' : '' }));
      }
    }
    if (selection === 'driver' && geometry.mount && !this.busy) {
      const { mount } = geometry;
      const [x, y] = this.screen(along(mount.center, mount.axis, driver.depth + 34));
      const flip = svg('g', { class: 'flip', transform: `translate(${x} ${y})` }, svg('circle', { r: 14 }), svg('path', { d: 'M-6 -2.5h11l-3 -3M6 2.5h-11l3 3' }));
      flip.addEventListener('pointerdown', (event) => {
        event.stopPropagation();
        change((next) => (next.driver.side *= -1));
      });
      layers.handles.append(flip);
    }
  }
}
