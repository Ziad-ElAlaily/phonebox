// Pointer Events (Chromium 55) made from touch and mouse events, for an engine without them. The panel's knobs,
// sliders, scrubbers, trackpad and long presses all listen for pointer events, through addEventListener and through
// on<type> properties alike.
//
// What it does: every changed touch becomes a pointer with its own id (pointerType "touch"); the mouse is pointer 1
// (pointerType "mouse"), ignored right after a touch, when the engine sends its compatibility mouse events.
// A touch keeps its target from start to end, as touch pointers are implicitly captured; setPointerCapture moves the
// events to another element. pointerleave follows pointerup/pointercancel, as for a real touch. preventDefault() on a
// pointerdown or pointermove is passed on to the touch event, which is the only way to stop the page from scrolling
// here (the touch-action property arrived in Chromium 36).

const TYPES = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'pointerover', 'pointerout', 'pointerenter',
  'pointerleave', 'gotpointercapture', 'lostpointercapture'];
const MOUSE_ID = 1;
const TOUCH_ID_BASE = 2;
const MOUSE_AFTER_TOUCH_MS = 1000;
const BUBBLES = { pointerenter: false, pointerleave: false, gotpointercapture: false, lostpointercapture: false };

const capture = {};   // pointerId -> element that captured it
const touchTarget = {}; // pointerId -> element the touch started on
let lastTouchAt = 0;
let mouseDown = false;

function dispatch(type, target, source, point, pointer) {
  if (!target || typeof target.dispatchEvent !== 'function') return true;
  const event = document.createEvent('Event');
  event.initEvent(type, BUBBLES[type] !== false, type !== 'pointerenter' && type !== 'pointerleave' && type !== 'lostpointercapture' && type !== 'gotpointercapture');
  const props = {
    pointerId: pointer.id,
    pointerType: pointer.type,
    isPrimary: pointer.primary,
    clientX: point.clientX, clientY: point.clientY,
    pageX: point.pageX, pageY: point.pageY,
    screenX: point.screenX, screenY: point.screenY,
    button: pointer.button, buttons: pointer.buttons,
    width: point.radiusX ? point.radiusX * 2 : 1,
    height: point.radiusY ? point.radiusY * 2 : 1,
    pressure: pointer.buttons ? 0.5 : 0,
    altKey: !!source.altKey, ctrlKey: !!source.ctrlKey, shiftKey: !!source.shiftKey, metaKey: !!source.metaKey,
    detail: 0,
  };
  Object.keys(props).forEach((name) => { Object.defineProperty(event, name, { value: props[name], configurable: true }); });
  return target.dispatchEvent(event);
}

function routeTarget(id, fallback) {
  return capture[id] || touchTarget[id] || fallback;
}

function releaseCapture(id, source, point, pointer) {
  const holder = capture[id];
  if (!holder) return;
  delete capture[id];
  dispatch('lostpointercapture', holder, source, point, pointer);
}

function onTouch(event) {
  lastTouchAt = Date.now();
  const phase = event.type;
  const list = event.changedTouches;
  for (let i = 0; i < list.length; i++) {
    const touch = list[i];
    const id = TOUCH_ID_BASE + touch.identifier;
    const primary = event.touches.length <= 1 && (phase !== 'touchstart' || event.touches.length === 1);
    if (phase === 'touchstart') {
      touchTarget[id] = touch.target;
      const pointer = { id, type: 'touch', primary, button: 0, buttons: 1 };
      dispatch('pointerover', touch.target, event, touch, pointer);
      dispatch('pointerenter', touch.target, event, touch, pointer);
      if (!dispatch('pointerdown', touch.target, event, touch, pointer)) event.preventDefault();
    } else if (phase === 'touchmove') {
      const pointer = { id, type: 'touch', primary, button: -1, buttons: 1 };
      if (!dispatch('pointermove', routeTarget(id, touch.target), event, touch, pointer)) event.preventDefault();
    } else {
      const pointer = { id, type: 'touch', primary, button: 0, buttons: 0 };
      const target = routeTarget(id, touch.target);
      dispatch(phase === 'touchend' ? 'pointerup' : 'pointercancel', target, event, touch, pointer);
      releaseCapture(id, event, touch, pointer);
      dispatch('pointerout', target, event, touch, pointer);
      dispatch('pointerleave', target, event, touch, pointer);
      delete touchTarget[id];
    }
  }
}

function onMouse(event) {
  if (Date.now() - lastTouchAt < MOUSE_AFTER_TOUCH_MS) return;
  const pointer = { id: MOUSE_ID, type: 'mouse', primary: true, button: event.type === 'mousemove' ? -1 : event.button, buttons: 0 };
  if (event.type === 'mousedown') {
    mouseDown = true;
    pointer.buttons = 1 << event.button;
    if (!dispatch('pointerdown', event.target, event, event, pointer)) event.preventDefault();
  } else if (event.type === 'mousemove') {
    pointer.buttons = mouseDown ? 1 : 0;
    dispatch('pointermove', routeTarget(MOUSE_ID, event.target), event, event, pointer);
  } else {
    mouseDown = false;
    dispatch('pointerup', routeTarget(MOUSE_ID, event.target), event, event, pointer);
    releaseCapture(MOUSE_ID, event, event, pointer);
  }
}

/** on<type> properties for the pointer events, on elements, the document and the window. */
function defineHandlerProperties(proto) {
  TYPES.forEach((type) => {
    const prop = 'on' + type;
    if (!proto || prop in proto) return;
    const slot = '__pb_' + prop;
    Object.defineProperty(proto, prop, {
      configurable: true,
      get() { return this[slot] || null; },
      set(fn) {
        if (this[slot]) this.removeEventListener(type, this[slot], false);
        this[slot] = typeof fn === 'function' ? fn : null;
        if (this[slot]) this.addEventListener(type, this[slot], false);
      },
    });
  });
}

if (!window.PointerEvent) {
  defineHandlerProperties(HTMLElement.prototype);
  defineHandlerProperties(window.SVGElement && SVGElement.prototype);
  defineHandlerProperties(Document.prototype);
  defineHandlerProperties(window);

  Element.prototype.setPointerCapture = function (id) {
    if (capture[id] === this) return;
    capture[id] = this;
    const pointer = { id, type: id === MOUSE_ID ? 'mouse' : 'touch', primary: true, button: -1, buttons: 1 };
    dispatch('gotpointercapture', this, {}, {}, pointer);
  };
  Element.prototype.releasePointerCapture = function (id) {
    if (capture[id] !== this) return;
    releaseCapture(id, {}, {}, { id, type: id === MOUSE_ID ? 'mouse' : 'touch', primary: true, button: -1, buttons: 0 });
  };
  Element.prototype.hasPointerCapture = function (id) { return capture[id] === this; };

  ['touchstart', 'touchmove', 'touchend', 'touchcancel'].forEach((type) => document.addEventListener(type, onTouch, true));
  ['mousedown', 'mousemove', 'mouseup'].forEach((type) => document.addEventListener(type, onMouse, true));
  // marks the engine for feature checks in the panel (pointer events are now available)
  window.PointerEvent = function PointerEvent() { throw new TypeError('PointerEvent is emulated in the legacy panel'); };
}
