// Inlined into the legacy index.html before the bundle, as ES5. Writes the script tag for the active language's pack
// (lib/locale-packs.js), which must be in place before i18n.js reads the translations. A pack that is missing or fails
// leaves that language's text in English, which the bundle always holds.

/**
 * Loads the pack for the language i18n.js will choose, and reloads the panel once the chosen language preference
 * changes, since a pack can only join at load time.
 *
 * @param {string[]} codes every language code the panel knows
 * @param {string} fallback the language built into the bundle, which needs no pack
 * @param {string} packFile a pack's file name, with `{code}` for the language code
 */
function loadLocalePack(codes, fallback, packFile) {
  var PREF_KEY = 'pb-lang';
  var byLower = {};
  for (var i = 0; i < codes.length; i++) byLower[codes[i].toLowerCase()] = codes[i];

  // The same choice as resolveLang() in i18n.js: the stored preference, then the app's and WebView's languages.
  function resolve(pref) {
    var explicit = typeof pref === 'string' && byLower[pref.toLowerCase()];
    if (explicit) return explicit;
    var navs = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'en'];
    var native = Object.prototype.toString.call(window.__phoneboxLanguages) === '[object Array]'
      ? window.__phoneboxLanguages : [];
    var candidates = native.concat(Array.prototype.slice.call(navs));
    for (var j = 0; j < candidates.length; j++) {
      if (!candidates[j]) continue;
      var lower = String(candidates[j]).toLowerCase().replace(/_/g, '-');
      if (byLower[lower]) return byLower[lower];
      if (/^zh-(?:hant|tw|hk|mo)(?:-|$)/.test(lower)) return 'zh-Hant';
      var base = lower.split('-')[0];
      if (base === 'in') return 'id';
      if (byLower[base]) return byLower[base];
    }
    return fallback;
  }

  var pref = null;
  try { pref = window.localStorage.getItem(PREF_KEY); } catch (e) {}
  var language = resolve(pref);
  if (language !== fallback) document.write('<script src="' + packFile.replace('{code}', language) + '"><\/script>');

  // Only a changed preference reloads: comparing resolved languages could loop when the app's languages arrive late.
  var storage = window.Storage && Storage.prototype;
  if (!storage) return;
  var setItem = storage.setItem;
  storage.setItem = function (key, value) {
    setItem.apply(this, arguments);
    if (key !== PREF_KEY || String(value) === String(pref) || resolve(String(value)) === language) return;
    var stored = null;
    try { stored = window.localStorage.getItem(PREF_KEY); } catch (e) {}
    if (stored !== String(value)) return;
    setTimeout(function () { location.reload(); }, 0);
  };
}
