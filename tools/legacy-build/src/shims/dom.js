// DOM methods the panel calls that Chromium 30 lacks, filled in on the prototypes. Each one is defined only when it
// is missing, so a newer engine keeps its own. replaceChildren comes from the modern compat.js, which needs append().
// Versions: append/prepend/before/after/replaceWith 54, closest 41, matches 34 (prefixed before), isConnected 54,
// toggleAttribute 69, scrollTo/scrollBy on elements 61, classList.toggle(force) and multi-argument add/remove ~29.

function define(proto, name, value) {
  if (!proto || name in proto) return;
  Object.defineProperty(proto, name, { value, configurable: true, writable: true });
}

/** Nodes and strings (as text) in one fragment, as the DOM4 methods take them. */
function fragmentOf(args) {
  const fragment = document.createDocumentFragment();
  for (let i = 0; i < args.length; i++) {
    const item = args[i];
    fragment.appendChild(item instanceof Node ? item : document.createTextNode(String(item)));
  }
  return fragment;
}

const parentNodeProtos = [Element.prototype, Document.prototype, DocumentFragment.prototype];
parentNodeProtos.forEach((proto) => {
  define(proto, 'append', function () { this.appendChild(fragmentOf(arguments)); });
  define(proto, 'prepend', function () { this.insertBefore(fragmentOf(arguments), this.firstChild); });
});

const childNodeProtos = [Element.prototype, CharacterData.prototype, DocumentType.prototype];
childNodeProtos.forEach((proto) => {
  define(proto, 'before', function () { if (this.parentNode) this.parentNode.insertBefore(fragmentOf(arguments), this); });
  define(proto, 'after', function () { if (this.parentNode) this.parentNode.insertBefore(fragmentOf(arguments), this.nextSibling); });
  define(proto, 'replaceWith', function () { if (this.parentNode) this.parentNode.replaceChild(fragmentOf(arguments), this); });
  define(proto, 'remove', function () { if (this.parentNode) this.parentNode.removeChild(this); });
});

const ElementProto = Element.prototype;
define(ElementProto, 'matches', ElementProto.webkitMatchesSelector || ElementProto.msMatchesSelector);
define(ElementProto, 'closest', function (selector) {
  for (let el = this; el && el.nodeType === 1; el = el.parentNode) if (el.matches(selector)) return el;
  return null;
});
define(ElementProto, 'toggleAttribute', function (name, force) {
  const on = force === undefined ? !this.hasAttribute(name) : !!force;
  if (on) this.setAttribute(name, ''); else this.removeAttribute(name);
  return on;
});

if (!('isConnected' in Node.prototype)) {
  Object.defineProperty(Node.prototype, 'isConnected', {
    configurable: true,
    get() {
      const doc = this.ownerDocument || this;
      // DOCUMENT_POSITION_DISCONNECTED
      return this === doc || !(doc.compareDocumentPosition(this) & 1);
    },
  });
}

// Element.scrollTo / scrollBy, with { left, top, behavior }. "smooth" is a short eased tween, since paging
// between pages relies on it.
const SMOOTH_MS = 280;
function scrollElement(el, left, top, smooth) {
  const fromLeft = el.scrollLeft, fromTop = el.scrollTop;
  const toLeft = left === undefined ? fromLeft : left, toTop = top === undefined ? fromTop : top;
  if (el.__pbScrollTween) cancelAnimationFrame(el.__pbScrollTween);
  if (!smooth) { el.scrollLeft = toLeft; el.scrollTop = toTop; return; }
  const start = Date.now();
  const step = () => {
    const t = Math.min(1, (Date.now() - start) / SMOOTH_MS);
    const eased = 1 - (1 - t) * (1 - t) * (1 - t);
    el.scrollLeft = fromLeft + (toLeft - fromLeft) * eased;
    el.scrollTop = fromTop + (toTop - fromTop) * eased;
    el.__pbScrollTween = t < 1 ? requestAnimationFrame(step) : 0;
    // the panel waits for scroll events to settle a page; the final frame must send one even when nothing moved
    if (t >= 1 && typeof el.dispatchEvent === 'function') {
      const done = document.createEvent('Event');
      done.initEvent('scroll', false, false);
      el.dispatchEvent(done);
    }
  };
  el.__pbScrollTween = requestAnimationFrame(step);
}
function scrollArgs(args) {
  if (args[0] !== null && typeof args[0] === 'object') return { left: args[0].left, top: args[0].top, smooth: args[0].behavior === 'smooth' };
  return { left: args[0], top: args[1], smooth: false };
}
define(ElementProto, 'scrollTo', function () {
  const a = scrollArgs(arguments);
  scrollElement(this, a.left, a.top, a.smooth);
});
define(ElementProto, 'scrollBy', function () {
  const a = scrollArgs(arguments);
  scrollElement(this, this.scrollLeft + (a.left || 0), this.scrollTop + (a.top || 0), a.smooth);
});

// classList.toggle(name, force) and add/remove with several names.
(function fixClassList() {
  const probe = document.createElement('div');
  const proto = window.DOMTokenList && DOMTokenList.prototype;
  if (!proto) return;
  probe.classList.add('a', 'b');
  if (!probe.classList.contains('b')) {
    const add = proto.add, remove = proto.remove;
    proto.add = function () { for (let i = 0; i < arguments.length; i++) add.call(this, arguments[i]); };
    proto.remove = function () { for (let i = 0; i < arguments.length; i++) remove.call(this, arguments[i]); };
  }
  if (probe.classList.toggle('a', true) !== true || probe.classList.contains('a') !== true) {
    const toggle = proto.toggle;
    proto.toggle = function (name, force) {
      if (force === undefined) return toggle.call(this, name);
      if (force) this.add(name); else this.remove(name);
      return !!force;
    };
  }
})();

// CustomEvent as a constructor (the panel makes "phonebox-spectrum" with it).
(function fixCustomEvent() {
  try { new window.CustomEvent('pb-probe'); return; } catch (_) {}
  function CustomEvent(type, init) {
    const options = init || {};
    const event = document.createEvent('CustomEvent');
    event.initCustomEvent(type, !!options.bubbles, !!options.cancelable, options.detail);
    return event;
  }
  CustomEvent.prototype = window.Event.prototype;
  window.CustomEvent = CustomEvent;
})();

// Escape selector values as code points so a widget ID cannot change the selector grammar.
if (!window.CSS) window.CSS = {};
if (!window.CSS.escape) {
  window.CSS.escape = (value) => Array.from(String(value), character => {
    const point = character.codePointAt(0);
    return '\\' + (point || 0xfffd).toString(16) + ' ';
  }).join('');
}
