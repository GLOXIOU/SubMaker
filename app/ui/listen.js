import { choice, el, field, icon, number } from './dom.js';
import { LOOPS, makeLoop } from '../audio/loops.js';
import { Player, thin } from '../audio/player.js';
import { side } from '../compute.js';
import { impulse } from '../core/fourier.js';
import { highpass, lowpass } from '../core/filters.js';
import { reading } from '../core/figures.js';
import { logSpace } from '../core/air.js';
import { BANDS } from '../stage/wave.js';

const RATE = 3000;
const FPS = 60;
const FREQUENCIES = logSpace(24, 240, BANDS);
const times = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

export class Listen {
  constructor(app) {
    this.app = app;
    this.player = new Player();
    this.swing = new Float64Array(BANDS);
    this.version = 0;
    this.sources = choice({ options: LOOPS, value: null, onset: (id) => this.loop(id) });
    this.sources.classList.add('column');
    this.file = el('input', { type: 'file', accept: 'audio/*', hidden: true, onchange: () => this.file.files[0] && this.take(this.file.files[0]) });
    this.track = el('div', { class: 'songs' });
    this.left = el('div', { class: 'panel listen' }, this.sources, this.track, el('button', { type: 'button', class: 'plain', onclick: () => this.file.click() }, '+ Morceau'), this.file);
    this.songs = [];
    this.listSongs();
    this.power = field({ label: 'Puissance', unit: 'W', value: app.cabinet?.watts ?? 500, low: 1, high: 10000, onset: (value) => app.setPower(value) });
    this.route = choice({ options: [['cabinet', 'Caisson'], ['direct', 'Direct']], value: 'cabinet', onset: (key) => {
      this.route.set(key);
      this.player.direct = key === 'direct';
      this.player.apply();
    } });
    this.heads = choice({ label: 'Têtes', options: [[true, 'Oui'], [false, 'Non']], value: true, onset: (key) => {
      this.heads.set(key);
      this.player.heads = key;
      this.player.apply();
    } });
    this.volume = el('input', { type: 'range', min: 0, max: 1, step: 0.01, value: 0.8, 'aria-label': 'Volume', oninput: () => {
      this.player.volume = this.volume.valueAsNumber ** 1.6;
      this.volume.style.setProperty('--fill', this.volume.value);
      this.player.apply();
    } });
    this.volume.style.setProperty('--fill', 0.8);
    this.stats = el('dl', { class: 'facts' });
    this.right = el('div', { class: 'panel' }, this.stats, this.power, this.route, this.heads, el('label', { class: 'volume' }, el('span', {}, 'Volume'), this.volume));
    this.button = el('button', { type: 'button', class: 'play', 'aria-label': 'Lecture', onclick: () => this.toggle() }, icon('M6 4l10 6-10 6z'), icon('M6 4h3v12H6zM11 4h3v12h-3z'));
    this.canvas = el('canvas', { class: 'timeline' });
    this.time = el('span', { class: 'time' });
    this.strip = el('div', { class: 'strip' }, this.button, this.canvas, this.time);
    this.canvas.addEventListener('pointerdown', (event) => {
      if (!this.player.buffer) return;
      this.canvas.setPointerCapture(event.pointerId);
      const go = (next) => {
        const box = this.canvas.getBoundingClientRect();
        this.player.seek(Math.min(0.999, Math.max(0, (next.clientX - box.left) / box.width)) * this.player.buffer.duration);
      };
      go(event);
      this.canvas.onpointermove = go;
      this.canvas.onpointerup = () => (this.canvas.onpointermove = null);
    });
    new ResizeObserver(() => this.paint()).observe(this.canvas);
  }

  async enter() {
    this.active = true;
    this.power.set(this.app.cabinet.watts);
    this.app.digest();
    if (!this.player.buffer) await this.loop('kick');
    await this.refresh();
  }

  leave() {
    this.active = false;
    this.player.pause();
    this.sync();
    this.app.body.travel(0);
  }

  toggle() {
    if (this.player.playing) this.player.pause();
    else this.player.play();
    this.sync();
  }

  sync() {
    this.button.classList.toggle('on', this.player.playing);
    this.button.setAttribute('aria-label', this.player.playing ? 'Pause' : 'Lecture');
  }

  async loop(id) {
    this.sources.set(id);
    this.mark(null);
    await this.use(makeLoop(this.player.open(), id));
  }

  async listSongs() {
    this.songs = await window.desk.listSongs().catch(() => []);
    this.mark(this.song ?? null);
  }

  mark(name) {
    this.song = name;
    this.track.replaceChildren(...this.songs.map((song) => {
      const title = song.replace(/\.[^.]+$/, '');
      return el('div', { class: 'song' },
        el('button', { type: 'button', title, 'aria-pressed': String(song === name), onclick: () => this.play(song) }, title),
        el('button', { type: 'button', class: 'glyph', 'aria-label': 'Supprimer', title: 'Supprimer', onclick: () => this.drop(song) }, icon('M5.5 5.5l9 9M14.5 5.5l-9 9')));
    }));
  }

  async decode(bytes) {
    const buffer = await this.player.open().decodeAudioData(bytes);
    if (buffer.duration < 0.2) throw new Error('trop court');
    return buffer;
  }

  async play(song) {
    try {
      const buffer = await this.decode(new Uint8Array(await window.desk.readSong(song)).slice().buffer);
      this.sources.set(null);
      this.mark(song);
      await this.use(buffer);
    } catch {
      this.app.notice('Fichier audio illisible');
    }
  }

  async drop(song) {
    await window.desk.removeSong(song).catch(() => {});
    const current = song === this.song;
    await this.listSongs();
    if (current) await this.loop('kick');
  }

  async take(file) {
    this.file.value = '';
    try {
      const bytes = await file.arrayBuffer();
      const buffer = await this.decode(bytes.slice(0));
      const name = file.name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').replace(/^[\s.]+/, '').trim();
      this.sources.set(null);
      this.song = name;
      await window.desk.saveSong(name, new Uint8Array(bytes)).catch(() => this.app.notice('Le morceau n’a pas pu être gardé'));
      await this.listSongs();
      await this.use(buffer);
    } catch {
      this.app.notice('Fichier audio illisible');
    }
  }

  async use(buffer) {
    const version = ++this.version;
    this.player.load(buffer);
    this.sync();
    this.thin = null;
    this.travel = null;
    this.envelopes = null;
    this.paint();
    const track = await thin(buffer, RATE);
    if (version !== this.version) return;
    this.thin = track;
    this.frames = Math.max(1, Math.round(buffer.duration * FPS));
    const [envelopes] = await Promise.all([side.ask('envelopes', { track, rate: RATE, frequencies: Array.from(FREQUENCIES), frames: this.frames }), this.measure()]);
    if (version === this.version) this.envelopes = envelopes;
  }

  filterAt(frequency) {
    const { hpf, lpf } = this.app.cabinet.filters;
    return times(highpass(frequency, hpf, '24'), lowpass(frequency, lpf, 'LR24'));
  }

  async refresh() {
    if (!this.active) return;
    const { app } = this;
    const { cabinet, driver } = app;
    const key = JSON.stringify([cabinet.boards, cabinet.driver, cabinet.width, cabinet.height, cabinet.depth, cabinet.recess, cabinet.braces, cabinet.count, driver.id]);
    if (key !== this.bandKey) {
      this.bandKey = key;
      const bands = await side.ask('bands', { cabinet, driver, count: cabinet.count, frequencies: Array.from(FREQUENCIES) });
      if (!bands || key !== this.bandKey) return;
      this.bands = bands;
      this.shown = null;
    }
    if (this.active && this.shown !== this.bands) {
      this.shown = this.bands;
      app.wave.shape(this.bands, app.geometry);
      app.wave.group.position.x = app.body.offset / 1000;
      app.wave.load(this.bands.field, BANDS);
      const inside = this.bands.nodes.length / 2;
      const total = this.bands.field.length / 2 / BANDS;
      const sizes = Array.from({ length: BANDS }, (_, b) => {
        let sum = 0;
        for (let i = 0; i < inside; i += 3) sum += Math.hypot(this.bands.field[2 * (b * total + i)], this.bands.field[2 * (b * total + i) + 1]);
        return sum / Math.ceil(inside / 3);
      });
      this.reference = sizes.reduce((a, b) => a + b, 0) / BANDS;
    }
    this.renew();
  }

  renew() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.voice();
      this.measure();
    }, 40);
  }

  voice() {
    const { app } = this;
    const { points } = app.answer;
    const { lpf } = app.cabinet.filters;
    const scale = 1 / (20e-6 * 10 ** ((app.summary.sensitivity - 10 * Math.log10(app.driver.impedance ?? 8)) / 20));
    const frequencies = points.map(({ frequency }) => frequency);
    const values = points.map(({ frequency, pressure }) => times(pressure, this.filterAt(frequency)).map((value) => value * scale));
    const { samples, lead } = impulse(frequencies, values, { top: 420 });
    const delay = reading(app.list, lpf, 'delay') / 1000;
    this.player.voice({ samples, lead: lead + Math.max(0, delay), cross: lpf });
  }

  async measure() {
    if (!this.thin || !this.app.answer) return;
    const { app } = this;
    const volts = Math.sqrt(2 * app.cabinet.watts * (app.driver.impedance ?? 8));
    const { points } = app.answer;
    const ticket = (this.ticket = {});
    const travel = await side.ask('excursion', {
      track: this.thin,
      rate: RATE,
      frequencies: points.map(({ frequency }) => frequency),
      values: points.map(({ frequency, excursion }) => times(excursion, this.filterAt(frequency)).map((value) => value * volts * 1000)),
    });
    if (ticket !== this.ticket) return;
    this.travel = travel;
    const { xmax } = app.driver;
    let peak = 0;
    let over = 0;
    for (const value of travel) {
      const size = Math.abs(value);
      if (size > peak) peak = size;
      if (size > xmax) over++;
    }
    const level = app.summary.sensitivity + 10 * Math.log10(app.cabinet.watts);
    const row = (name, value, unit, bad) => el('div', { class: bad ? 'bad' : '' }, el('dt', {}, name), el('dd', {}, value, el('i', {}, unit)));
    this.stats.replaceChildren(
      row('Niveau à 1 m', number(level), 'dB'),
      row('Excursion', number(peak, 1), `/ ${number(xmax, xmax % 1 ? 1 : 0)} mm`, peak > xmax),
      ...(over ? [row('Au-delà', number((over / travel.length) * 100, 1), '%', true)] : []),
    );
    this.paint();
  }

  paint() {
    const { canvas, travel, app } = this;
    const ratio = devicePixelRatio || 1;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !app.driver) return;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    const context = canvas.getContext('2d');
    context.scale(ratio, ratio);
    const { xmax } = app.driver;
    const middle = height / 2;
    const scale = (height * 0.5) / (xmax * 1.55);
    this.wide = width;
    context.strokeStyle = 'rgba(241,238,234,0.2)';
    context.lineWidth = 1;
    for (const sign of [-1, 1]) {
      const y = Math.round(middle + sign * xmax * scale) + 0.5;
      context.beginPath();
      context.moveTo(0, y);
      context.lineTo(width, y);
      context.stroke();
    }
    if (!travel) return;
    const step = travel.length / width;
    for (let x = 0; x < width; x++) {
      let low = 0;
      let high = 0;
      for (let i = Math.floor(x * step); i < (x + 1) * step; i++) {
        if (travel[i] < low) low = travel[i];
        if (travel[i] > high) high = travel[i];
      }
      const clip = (value) => Math.max(-xmax, Math.min(xmax, value));
      context.fillStyle = 'rgba(241,238,234,0.62)';
      context.fillRect(x, middle - clip(high) * scale, 1, Math.max(1, (clip(high) - clip(low)) * scale));
      context.fillStyle = '#ff5b3a';
      if (high > xmax) context.fillRect(x, Math.max(0, middle - high * scale), 1, Math.min(middle, high * scale) - xmax * scale);
      if (low < -xmax) context.fillRect(x, middle + xmax * scale, 1, Math.min(middle, -low * scale) - xmax * scale);
    }
  }

  frame(dt) {
    const { app, player } = this;
    const time = player.time;
    const duration = player.buffer?.duration ?? 0;
    this.canvas.style.setProperty('--at', duration ? `${(time / duration) * 100}%` : '0%');
    this.time.textContent = duration ? `${clock(time)} / ${clock(duration)}` : '';
    if (!this.bands || this.shown !== this.bands) return;
    const waves = [];
    let travel = 0;
    let energy = 1e-9;
    let pitch = 0;
    const row = this.envelopes && player.playing ? Math.min(this.frames - 1, Math.floor(time * FPS)) * BANDS : -1;
    for (let b = 0; b < BANDS; b++) {
      const target = row >= 0 ? this.envelopes[row + b] * Math.hypot(...this.filterAt(FREQUENCIES[b])) : 0;
      this.swing[b] += (target - this.swing[b]) * (target > this.swing[b] ? 0.6 : 0.2);
      const power = this.swing[b] ** 2;
      energy += power;
      pitch += power * FREQUENCIES[b];
    }
    this.phase = (this.phase ?? 0) + dt * 2 * Math.PI * (0.7 + 0.9 * (pitch / energy / 60));
    const c = Math.cos(this.phase);
    const s = Math.sin(this.phase);
    const share = 0.34 / Math.sqrt(energy);
    const color = (3.2 * (app.cabinet.watts / app.driver.power) ** 0.3) / this.reference;
    const volts = Math.sqrt(2 * app.cabinet.watts * (app.driver.impedance ?? 8)) * 1000;
    for (let b = 0; b < BANDS; b++) {
      const size = this.swing[b] ** 2 * share;
      waves.push([size * color * c, size * color * s]);
      const [re, im] = this.bands.excursions[b];
      travel += (re * c - im * s) * size * volts;
    }
    app.wave.drive(waves);
    app.body.travel(Math.max(-1.4, Math.min(1.4, travel / app.driver.xmax)) * app.driver.xmax);
  }
}
