// addEventListener(type, fn, { capture, once, passive }) — Chromium 49/55. An older engine reads the options object
// as useCapture = true, so a { passive: true } listener would run in the capture phase and { once: true } would
// stay. This turns the object into the capture flag and does "once" itself; passive has no meaning there.

function supportsOptions() {
  let read = false;
  try {
    const probe = Object.defineProperty({}, 'once', { get() { read = true; return false; } });
    window.addEventListener('pb-probe', null, probe);
    window.removeEventListener('pb-probe', null, probe);
  } catch (_) {}
  return read;
}

/** The prototypes that define addEventListener in an old engine (it is not always on EventTarget.prototype). */
function listenerOwners() {
  const owners = [];
  const samples = [window, document, document.createElement('div'), new XMLHttpRequest()];
  samples.forEach((sample) => {
    let proto = sample;
    while (proto && !Object.prototype.hasOwnProperty.call(proto, 'addEventListener')) proto = Object.getPrototypeOf(proto);
    if (proto && owners.indexOf(proto) < 0) owners.push(proto);
  });
  return owners;
}

const onceWrappers = []; // { target, type, capture, listener, wrapper }

function findOnce(target, type, capture, listener) {
  for (let i = 0; i < onceWrappers.length; i++) {
    const w = onceWrappers[i];
    if (w.target === target && w.type === type && w.capture === capture && w.listener === listener) return i;
  }
  return -1;
}

function patch(owner) {
  const add = owner.addEventListener;
  const remove = owner.removeEventListener;
  owner.addEventListener = function (type, listener, options) {
    if (options === null || typeof options !== 'object') return add.call(this, type, listener, options);
    const capture = !!options.capture;
    if (!options.once || !listener) return add.call(this, type, listener, capture);
    if (findOnce(this, type, capture, listener) >= 0) return undefined;
    const target = this;
    const entry = { target, type, capture, listener, wrapper: null };
    entry.wrapper = function (event) {
      const at = onceWrappers.indexOf(entry);
      if (at >= 0) onceWrappers.splice(at, 1);
      remove.call(target, type, entry.wrapper, capture);
      return typeof listener === 'function' ? listener.call(this, event) : listener.handleEvent(event);
    };
    onceWrappers.push(entry);
    return add.call(this, type, entry.wrapper, capture);
  };
  owner.removeEventListener = function (type, listener, options) {
    const capture = options !== null && typeof options === 'object' ? !!options.capture : !!options;
    const at = findOnce(this, type, capture, listener);
    if (at >= 0) {
      const entry = onceWrappers.splice(at, 1)[0];
      return remove.call(this, type, entry.wrapper, capture);
    }
    return remove.call(this, type, listener, capture);
  };
}

if (!supportsOptions()) listenerOwners().forEach(patch);
