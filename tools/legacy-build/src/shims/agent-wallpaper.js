import { legacyFetch } from './fetch.js';

let current;

export function clearAgentWallpaper() {
  if (!current) return;
  current.controller.abort();
  if (current.url) URL.revokeObjectURL(current.url);
  current = null;
}

export function setAgentWallpaper(element, path) {
  clearAgentWallpaper();
  const wallpaper = { controller: new AbortController(), url: null };
  current = wallpaper;
  legacyFetch(path, { signal: wallpaper.controller.signal })
    .then(response => {
      if (!response.ok) throw new Error('Agent wallpaper unavailable');
      return response.blob();
    })
    .then(blob => {
      if (current !== wallpaper) return;
      wallpaper.url = URL.createObjectURL(blob);
      element.style.backgroundImage = 'url("' + wallpaper.url + '")';
    })
    .catch(() => {
      if (current === wallpaper) element.style.backgroundImage = '';
    });
}
