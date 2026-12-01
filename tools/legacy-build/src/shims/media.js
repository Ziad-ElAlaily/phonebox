// Web Audio and keyboard details of Chromium 30: AudioContext is still webkitAudioContext (unprefixed in 35) and
// has no promise-returning suspend()/resume() (41); KeyboardEvent.key arrived in 51, the panel reads it for Enter,
// Escape, Space and the arrows.

if (!window.AudioContext && window.webkitAudioContext) window.AudioContext = window.webkitAudioContext;

const AudioProto = window.AudioContext && window.AudioContext.prototype;
if (AudioProto) {
  if (typeof AudioProto.resume !== 'function') AudioProto.resume = () => Promise.resolve();
  if (typeof AudioProto.suspend !== 'function') AudioProto.suspend = () => Promise.resolve();
  if (typeof AudioProto.createGain !== 'function' && typeof AudioProto.createGainNode === 'function') {
    AudioProto.createGain = AudioProto.createGainNode;
  }
}

const KEY_NAMES = {
  8: 'Backspace', 9: 'Tab', 13: 'Enter', 27: 'Escape', 32: ' ', 33: 'PageUp', 34: 'PageDown', 35: 'End', 36: 'Home',
  37: 'ArrowLeft', 38: 'ArrowUp', 39: 'ArrowRight', 40: 'ArrowDown', 46: 'Delete',
};

const KeyProto = window.KeyboardEvent && window.KeyboardEvent.prototype;
if (KeyProto && !('key' in KeyProto)) {
  Object.defineProperty(KeyProto, 'key', {
    configurable: true,
    get() {
      const code = this.keyCode || this.which;
      if (KEY_NAMES[code]) return KEY_NAMES[code];
      const id = this.keyIdentifier;
      if (id && /^U\+[0-9A-F]{4}$/i.test(id)) {
        const ch = String.fromCharCode(parseInt(id.slice(2), 16));
        return this.shiftKey ? ch : ch.toLowerCase();
      }
      return 'Unidentified';
    },
  });
}
