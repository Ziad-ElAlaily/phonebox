import path from 'node:path';
import { LEGACY_SRC_DIR, MODULE_ENTRY, SOURCE_DIR } from './config.js';

/** Routes the main panel's CSS wallpaper through the same transport as agent images. */
export function bridgeTransform() {
  const entry = path.join(SOURCE_DIR, MODULE_ENTRY);
  const shim = path.join(LEGACY_SRC_DIR, 'shims', 'agent-wallpaper.js').split(path.sep).join('/');
  return {
    name: 'legacy-agent-wallpaper',
    transform(code, id) {
      if (path.normalize(id) !== entry) return null;
      const removal = 'if (rev == null) { el?.remove(); wallpaperRev = null; return; }';
      const image = /^    el\.style\.backgroundImage = .*\/wallpaper\?v=.*;$/m;
      if (!code.includes(removal) || !image.test(code)) {
        this.error('The wallpaper implementation changed. Update the legacy bridge transform.');
      }
      return {
        code: 'import { clearAgentWallpaper, setAgentWallpaper } from ' + JSON.stringify(shim) + ';\n'
          + code.replace(removal, removal.replace('el?.remove()', 'clearAgentWallpaper(); el?.remove()'))
            .replace(image, '    setAgentWallpaper(el, API + "/wallpaper?v=" + encodeURIComponent(String(rev)));'),
        map: null,
      };
    },
  };
}
