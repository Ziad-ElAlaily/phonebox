// fetch() for the legacy panel, which Chromium 30 doesn't have. It covers what the panel uses: method, headers,
// body, signal; a response with ok, status, headers.get(), text(), json() and blob(). Streaming (response.body) is
// not available, so it is null and the one widget that reads a stream says so.
//
// Routing, because the legacy app serves nothing but its own assets to the WebView (docs/legacy/audit/frontend.md):
// - "/agent/…" goes over the native agent transport, as the modern app's interception does.
// - Foreign origins are refused. The panel's safeFetch() can explicitly retry through the native feed proxy.
// - Anything else (the panel's own files) is a plain XMLHttpRequest.
// It replaces any fetch that exists, so the legacy bundle behaves the same in a modern browser used for testing.
import { agentRequest } from './agent-transport.js';

const AGENT_PREFIX = '/agent';
const TIMEOUT_HEADER = 'x-phonebox-timeout';

function headerMap(init) {
  const map = Object.create(null);
  if (!init) return map;
  if (typeof init.forEach === 'function' && !Array.isArray(init)) init.forEach((value, name) => { map[name.toLowerCase()] = String(value); });
  else if (Array.isArray(init)) init.forEach((pair) => { map[String(pair[0]).toLowerCase()] = String(pair[1]); });
  else Object.keys(init).forEach((name) => { map[name.toLowerCase()] = String(init[name]); });
  return map;
}

class LegacyHeaders {
  constructor(init) { this.map = headerMap(init); }
  get(name) { const v = this.map[String(name).toLowerCase()]; return v === undefined ? null : v; }
  has(name) { return this.map[String(name).toLowerCase()] !== undefined; }
  forEach(fn) { Object.keys(this.map).forEach((name) => fn(this.map[name], name, this)); }
}

function base64ToBytes(text) {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function bytesToUtf8(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  try { return decodeURIComponent(escape(binary)); } catch (_) { return binary; }
}

function utf8ToBytes(text) {
  const binary = unescape(encodeURIComponent(text));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

class LegacyResponse {
  /** body is a string, or a Uint8Array for a binary answer. */
  constructor(status, headers, body, url) {
    this.status = status;
    this.ok = status >= 200 && status < 300;
    this.statusText = this.ok ? 'OK' : 'Error';
    this.headers = new LegacyHeaders(headers);
    this.url = url;
    this.body = null;
    this.bodyUsed = false;
    this.content = body;
  }

  consume() {
    if (this.bodyUsed) return Promise.reject(new TypeError('Body has already been consumed.'));
    this.bodyUsed = true;
    return Promise.resolve(this.content);
  }

  text() { return this.consume().then((c) => (typeof c === 'string' ? c : bytesToUtf8(c))); }

  json() { return this.text().then((text) => JSON.parse(text)); }

  blob() {
    const type = this.headers.get('content-type') || '';
    return this.consume().then((c) => new Blob([typeof c === 'string' ? utf8ToBytes(c) : c], { type }));
  }

  clone() {
    const copy = new LegacyResponse(this.status, this.headers.map, this.content, this.url);
    copy.bodyUsed = this.bodyUsed;
    return copy;
  }
}

const networkError = () => new TypeError('Failed to fetch');

function abortError() {
  const e = new Error('The user aborted a request.');
  e.name = 'AbortError';
  return e;
}

function absoluteUrl(url) {
  const a = document.createElement('a');
  a.href = url;
  return a;
}

/** The agent path for a panel URL ("/agent/api/x?y" → "/api/x?y"), or null when it is not one. */
export function agentPath(link) {
  if (link.protocol !== location.protocol || link.host !== location.host) return null;
  if (link.pathname.indexOf(AGENT_PREFIX + '/') !== 0) return null;
  return link.pathname.slice(AGENT_PREFIX.length) + link.search;
}

/** Runs start(resolve, reject) -> cancel, wired to an AbortSignal. */
function withSignal(signal, start) {
  return new Promise((resolve, reject) => {
    if (signal && signal.aborted) { reject(abortError()); return; }
    let finished = false;
    const onAbort = () => {
      if (finished) return;
      finished = true;
      cancel();
      reject(abortError());
    };
    const finish = (fn) => (value) => {
      if (finished) return;
      finished = true;
      if (signal) signal.removeEventListener('abort', onAbort);
      fn(value);
    };
    const cancel = start(finish(resolve), finish(reject));
    if (signal) signal.addEventListener('abort', onAbort);
  });
}

function viaAgent(path, method, headers, body, signal, url) {
  const timeout = Number(headers[TIMEOUT_HEADER]) || 0;
  return withSignal(signal, (resolve, reject) => agentRequest(method, path, body, timeout, (status, contentType, text, isBase64) => {
    if (!status) { reject(networkError()); return; }
    let content = text;
    if (isBase64) {
      try { content = base64ToBytes(text); } catch (_) { reject(networkError()); return; }
    }
    resolve(new LegacyResponse(status, { 'content-type': contentType }, content, url));
  }));
}

function viaXhr(url, method, headers, body, signal) {
  return withSignal(signal, (resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url, true);
    Object.keys(headers).forEach((name) => xhr.setRequestHeader(name, headers[name]));
    xhr.onload = () => {
      // file and asset loads report 0 when they worked
      const status = xhr.status || (xhr.responseText ? 200 : 0);
      if (!status) { reject(networkError()); return; }
      resolve(new LegacyResponse(status, { 'content-type': xhr.getResponseHeader('Content-Type') || '' }, xhr.responseText, url));
    };
    xhr.onerror = () => reject(networkError());
    xhr.send(body == null ? null : body);
    return () => xhr.abort();
  });
}

export function legacyFetch(input, init) {
  const options = init || {};
  const url = typeof input === 'string' ? input : String((input && input.url) || input);
  const method = String(options.method || 'GET').toUpperCase();
  const headers = headerMap(options.headers);
  const body = options.body == null ? null : options.body;
  const link = absoluteUrl(url);
  const path = agentPath(link);
  if (path !== null) return viaAgent(path, method, headers, body, options.signal, link.href);
  if (link.protocol !== location.protocol || link.host !== location.host || method !== 'GET') {
    return Promise.reject(networkError());
  }
  return viaXhr(link.href, method, headers, body, options.signal);
}

window.fetch = legacyFetch;
window.Headers = window.Headers || LegacyHeaders;
