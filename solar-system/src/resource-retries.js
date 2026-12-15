// Failed jobs stay registered until the loader confirms success. Being out of
// view only suspends them. Each resource has its own clock and in-flight lock.
export class ResourceRetries {
  constructor(now = () => performance.now()) {
    this.now = now;
    this.entries = new Map();
  }

  record(key, retry, needed) {
    const existing = this.entries.get(key);
    if (existing) {
      Object.assign(existing, { retry, needed });
      return;
    }
    this.entries.set(key, { retry, needed, due: this.now() + 2000, delay: 2000, running: null });
  }

  clear(key) { this.entries.delete(key); }
  running(key) { return !!this.entries.get(key)?.running; }

  current() {
    return [...this.entries.values()].filter(entry => entry.needed());
  }

  run(manual = false) {
    const now = this.now();
    const jobs = [];
    for (const entry of this.current().sort((a, b) => a.due - b.due)) {
      if (entry.running) {
        if (manual) jobs.push(entry.running);
        continue;
      }
      if (!manual && now < entry.due) continue;
      entry.running = Promise.resolve().then(entry.retry).finally(() => {
        entry.running = null;
        entry.delay = Math.min(60000, entry.delay * 2);
        entry.due = this.now() + entry.delay;
      });
      jobs.push(entry.running);
      // Admit only one extra job per tick. The underlying queues share requests.
      if (!manual) break;
    }
    return Promise.allSettled(jobs);
  }
}
