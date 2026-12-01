// AbortController and AbortSignal (Chromium 66), as far as the panel uses them: abort(), signal.aborted and the
// "abort" event, which the fetch shim listens to.
if (typeof window.AbortController !== 'function') {
  class LegacyAbortSignal {
    constructor() {
      this.aborted = false;
      this.onabort = null;
      this.listeners = [];
    }

    addEventListener(type, listener) {
      if (type === 'abort' && this.listeners.indexOf(listener) < 0) this.listeners.push(listener);
    }

    removeEventListener(type, listener) {
      if (type === 'abort') this.listeners = this.listeners.filter((l) => l !== listener);
    }

    dispatchAbort() {
      const event = { type: 'abort', target: this };
      if (typeof this.onabort === 'function') this.onabort(event);
      this.listeners.slice().forEach((listener) => {
        try { listener.call(this, event); } catch (e) { setTimeout(() => { throw e; }, 0); }
      });
    }
  }

  class LegacyAbortController {
    constructor() { this.signal = new LegacyAbortSignal(); }

    abort() {
      if (this.signal.aborted) return;
      this.signal.aborted = true;
      this.signal.dispatchAbort();
    }
  }

  window.AbortController = LegacyAbortController;
  window.AbortSignal = LegacyAbortSignal;
}
