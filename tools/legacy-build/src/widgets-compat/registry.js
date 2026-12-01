// Each group shares runtime requirements and the same legacy fallback.
const entries = Object.create(null);
const AGENT = ['panel API'];
const DOM = ['DOM'];
const CANVAS = ['DOM', 'Canvas 2D'];
const INPUT = ['DOM', 'touch input'];
const NONE = [];

function register(ids, resource, status, browserCaps, nativeCaps, agentCaps, reason = '') {
  for (const id of ids.split(' ')) {
    if (entries[id]) throw new Error('Duplicate widget compatibility entry: ' + id);
    entries[id] = Object.freeze({
      id,
      platforms: Object.freeze(status === 'unavailable' ? ['modern'] : ['modern', 'legacy']),
      browserCaps: Object.freeze(browserCaps),
      nativeCaps: Object.freeze(nativeCaps),
      agentCaps: Object.freeze(agentCaps),
      resource,
      status,
      fallback: status === 'unavailable' ? 'placeholder' : 'original widget',
      reason,
    });
  }
}

register('clock worldclock countdown note label progress stopwatch timer counter checklist quote wordclock water-intake pomodoro focushistory meeting-timer pagebuttons', 'light', 'supported', DOM, NONE, NONE);
register('analog breathe', 'medium', 'degraded', DOM, NONE, NONE, 'Animation is reduced on this WebView.');
register('stat gauge chart meters gpu', 'medium', 'supported', CANVAS, NONE, AGENT);
register('sessions quotas codexbar quotaring', 'medium', 'degraded', DOM, NONE, ['session and quota telemetry'], 'Compact lists use a flex layout and redraw at the selected cadence.');
register('battery', 'light', 'supported', DOM, ['battery'], NONE);
register('batteries', 'light', 'degraded', DOM, NONE, AGENT, 'Battery integration depends on capabilities reported by the agent.');
register('media lyrics nextup', 'medium', 'degraded', INPUT, NONE, ['media controls or metadata'], 'Phone playback and artwork depend on legacy native media support.');
register('pcswitch', 'light', 'degraded', INPUT, ['PC selection'], NONE, 'Connection selection depends on the legacy native bridge.');
register('weather forecast sun air moon hackernews feeds exchange crypto stocks guba image', 'medium', 'degraded', ['DOM', 'network or image loading'], NONE, NONE, 'External data and images depend on provider availability and legacy transport.');
register('github calendar push mqtt inbox processes topprocs llama-swap agenda discord discord-bar steam steam-activity onair meeting-status', 'medium', 'degraded', DOM, NONE, AGENT, 'Requires the corresponding agent integration. Dense views use a simplified layout.');
register('shortcuts button command trackpad volume chargecare rules docker apps obs ha media-remote media-seek media-modes media-sleep media-sources app-console audio-mixer app-volume device-volume audio-balance audio-meter panic-mute mics-camera-off microphone audio-inputs audio-outputs push-to-talk audio-profiles audio-ducking brightness power-plans desktops system-keys power-controls app-dock hotkeys macro-pad window-layouts project-launcher snippets presentation display-profiles focus-profile meeting-controls discord-controls meeting-profile task-runner dev-servers services workflow-runner script-pad soundboard radio playlists plex-playlists audio-routing external-mixer midi-pad osc-pad obs-mixer obs-scenes obs-sources obs-recording obs-replay obs-transition obs-camera media-queue plex-queue media-favorites', 'medium', 'unavailable', INPUT, NONE, ['desktop actions'], 'Desktop actions are disabled on Android 4.4 pending end-to-end validation.');
register('photos steam-library', 'heavy', 'degraded', ['DOM', 'image decoding'], NONE, AGENT, 'Image-heavy views can redraw more slowly on this tablet.');
register('stack', 'medium', 'degraded', INPUT, NONE, NONE, 'Cards inherit legacy widget restrictions and reduced animation.');
register('html hadash web browser', 'heavy', 'unavailable', ['isolated web frames'], NONE, NONE, 'Embedded web content is disabled on Android 4.4.');
register('camera', 'heavy', 'unavailable', ['stream playback'], NONE, ['camera source'], 'Camera streams are disabled on Android 4.4.');
register('pc-listen', 'heavy', 'unavailable', ['streaming response bodies', 'Web Audio'], NONE, ['audio capture'], 'PC audio streaming requires a streaming response body.');
register('dictate', 'medium', 'unavailable', DOM, ['speech recognition bridge'], ['dictation target'], 'The legacy native bridge does not expose speech recognition.');
register('spectrum', 'medium', 'unavailable', CANVAS, ['native audio capture'], ['audio spectrum stream'], 'Live spectrum streaming is unavailable through the legacy bridge.');

export const compatibility = Object.freeze(entries);

export function widgetCompatibility(type) {
  return compatibility[type];
}

export function legacyDefinition(type, def) {
  const entry = widgetCompatibility(type);
  if (entry && entry.status !== 'unavailable' && def) return def;
  return {
    needs: [],
    create(box) {
      showPlaceholder(box, type, entry?.reason || 'This widget is unavailable on Android 4.4.');
    },
  };
}

export function showPlaceholder(box, type, reason) {
  box.textContent = '';
  const message = box.ownerDocument.createElement('div');
  message.className = 'legacy-widget-placeholder';
  message.textContent = type + ': ' + reason;
  box.appendChild(message);
}

export function mountWidget(def, box, ctx) {
  try {
    return def.create(box, ctx) || {};
  } catch (error) {
    showPlaceholder(box, ctx.w.type, 'The widget could not start.');
    console.warn('Legacy widget failed to mount:', ctx.w.type, error);
    return { needs: [], always: false };
  }
}
