export class Player {
  constructor() {
    this.context = null;
    this.buffer = null;
    this.source = null;
    this.playing = false;
    this.start = 0;
    this.place = 0;
    this.volume = 0.8;
    this.direct = false;
    this.heads = true;
    this.cross = 100;
    this.lead = 0;
  }

  open() {
    if (this.context) return this.context;
    const context = new AudioContext({ sampleRate: 48000, latencyHint: 'playback' });
    const gainOf = (owner, value) => {
      const node = owner.createGain();
      node.gain.value = value;
      return node;
    };
    this.context = context;
    this.input = gainOf(context, 1);
    this.dry = gainOf(context, 0);
    this.wet = gainOf(context, 1);
    this.top = gainOf(context, 1);
    this.convolvers = [0, 1].map(() => {
      const node = context.createConvolver();
      node.normalize = false;
      const level = gainOf(context, 0);
      this.input.connect(node).connect(level).connect(this.wet);
      return { node, level };
    });
    this.turn = 0;
    this.high = [0, 1].map(() => Object.assign(context.createBiquadFilter(), { type: 'highpass' }));
    for (const filter of this.high) filter.Q.value = 20 * Math.log10(Math.SQRT1_2);
    this.wait = context.createDelay(0.2);
    this.input.connect(this.high[0]).connect(this.high[1]).connect(this.wait).connect(this.top).connect(this.wet);
    this.input.connect(this.dry);
    this.master = gainOf(context, this.volume);
    const guard = context.createDynamicsCompressor();
    guard.threshold.value = -3;
    guard.knee.value = 3;
    guard.ratio.value = 20;
    guard.attack.value = 0.002;
    guard.release.value = 0.12;
    this.wet.connect(this.master);
    this.dry.connect(this.master);
    this.master.connect(guard).connect(context.destination);
    this.apply();
    return context;
  }

  ease(param, value) {
    param.cancelScheduledValues(this.context.currentTime);
    param.setTargetAtTime(value, this.context.currentTime, 0.02);
  }

  apply() {
    if (!this.context) return;
    this.ease(this.master.gain, this.volume);
    this.ease(this.dry.gain, this.direct ? 1 : 0);
    this.ease(this.wet.gain, this.direct ? 0 : 1);
    this.ease(this.top.gain, this.heads ? 1 : 0);
    for (const filter of this.high) this.ease(filter.frequency, this.cross);
    this.ease(this.wait.delayTime, Math.min(0.19, Math.max(0, this.lead)));
  }

  voice({ samples, lead, cross }) {
    this.open();
    const next = this.convolvers[1 - this.turn];
    const last = this.convolvers[this.turn];
    const buffer = this.context.createBuffer(1, samples.length, 48000);
    buffer.copyToChannel(samples, 0);
    next.node.buffer = buffer;
    this.ease(next.level.gain, 1);
    this.ease(last.level.gain, 0);
    this.turn = 1 - this.turn;
    this.lead = lead;
    this.cross = cross;
    this.apply();
  }

  get time() {
    if (!this.buffer) return 0;
    if (!this.playing) return this.place;
    const elapsed = this.context.currentTime - (this.context.outputLatency || 0) - this.start;
    return ((elapsed % this.buffer.duration) + this.buffer.duration) % this.buffer.duration;
  }

  load(buffer) {
    const playing = this.playing;
    this.pause();
    this.buffer = buffer;
    this.place = 0;
    if (playing) this.play();
  }

  play(at = this.place) {
    if (!this.buffer) return;
    this.open();
    this.context.resume();
    this.stop();
    this.source = this.context.createBufferSource();
    this.source.buffer = this.buffer;
    this.source.loop = true;
    this.source.connect(this.input);
    this.source.start(0, at);
    this.start = this.context.currentTime - at;
    this.playing = true;
  }

  stop() {
    if (!this.source) return;
    this.source.stop();
    this.source.disconnect();
    this.source = null;
  }

  pause() {
    if (!this.playing) return;
    this.place = this.time;
    this.stop();
    this.playing = false;
  }

  seek(time) {
    this.place = time;
    if (this.playing) this.play(time);
  }
}

export async function thin(buffer, rate = 3000) {
  const offline = new OfflineAudioContext(1, Math.max(1, Math.ceil(buffer.duration * rate)), rate);
  const source = offline.createBufferSource();
  source.buffer = buffer;
  source.connect(offline.destination);
  source.start();
  const result = await offline.startRendering();
  return result.getChannelData(0);
}
