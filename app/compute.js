class Channel {
  constructor() {
    this.worker = new Worker(new URL('./core/worker.js', import.meta.url), { type: 'module' });
    this.waiting = new Map();
    this.next = 1;
    this.worker.onmessage = ({ data: { id, result, error } }) => {
      const entry = this.waiting.get(id);
      this.waiting.delete(id);
      if (error) entry.reject(new Error(error));
      else entry.resolve(result);
    };
    this.worker.onerror = (event) => {
      for (const entry of this.waiting.values()) entry.reject(new Error(event.message || 'calcul interrompu'));
      this.waiting.clear();
    };
  }

  ask(task, payload) {
    return new Promise((resolve, reject) => {
      const id = this.next++;
      this.waiting.set(id, { resolve, reject });
      this.worker.postMessage({ id, task, payload });
    });
  }
}

export const main = new Channel();
export const side = new Channel();

const crowd = [];
export function helpers() {
  const wanted = Math.max(1, Math.min(4, Math.floor((navigator.hardwareConcurrency || 4) / 3)));
  while (crowd.length < wanted) crowd.push(new Channel());
  return crowd;
}

export function latest(channel, task, deliver) {
  let busy = false;
  let queued = null;
  const run = async (payload) => {
    busy = true;
    try {
      deliver(await channel.ask(task, payload), payload);
    } catch (error) {
      console.error(error);
    }
    busy = false;
    if (queued) {
      const next = queued;
      queued = null;
      run(next);
    }
  };
  return (payload) => {
    if (busy) queued = payload;
    else run(payload);
  };
}
