// Agent image URLs need the bridge because the native resource interceptor serves static files only.
import { agentPath, legacyFetch } from './fetch.js';

const imagePrototype = window.HTMLImageElement.prototype;
const source = Object.getOwnPropertyDescriptor(imagePrototype, 'src');
const requests = new WeakMap();

function cancelImageRequest(image) {
  const controller = requests.get(image);
  if (controller) controller.abort();
  requests.delete(image);
}

if (source && source.configurable) {
  Object.defineProperty(imagePrototype, 'src', {
    configurable: true,
    enumerable: source.enumerable,
    get() { return source.get.call(this); },
    set(value) {
      cancelImageRequest(this);
      const link = document.createElement('a');
      link.href = value;
      if (agentPath(link) === null) {
        source.set.call(this, value);
        return;
      }

      const controller = new AbortController();
      requests.set(this, controller);
      legacyFetch(link.href, { signal: controller.signal })
        .then(response => {
          if (!response.ok) throw new Error('Agent image unavailable');
          return response.blob();
        })
        .then(blob => {
          if (requests.get(this) !== controller) return;
          requests.delete(this);
          const url = URL.createObjectURL(blob);
          const releaseUrl = () => {
            this.removeEventListener('load', releaseUrl);
            this.removeEventListener('error', releaseUrl);
            URL.revokeObjectURL(url);
          };
          this.addEventListener('load', releaseUrl);
          this.addEventListener('error', releaseUrl);
          source.set.call(this, url);
        })
        .catch(() => {
          if (requests.get(this) !== controller) return;
          requests.delete(this);
          this.dispatchEvent(new Event('error'));
        });
    },
  });
}
