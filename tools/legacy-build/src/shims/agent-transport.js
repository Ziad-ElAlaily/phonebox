// The legacy panel's way to the agent. Android 4.4's WebView gives the native side no method, headers or body of a
// request, so the modern fetch() interception can't work there; requests go through the native interface
// window.AndroidAgent instead (contract: docs/legacy/audit/android.md):
//
//   AndroidAgent.agentRequest(key, id, method, path, bodyOrNull, timeoutMs)      returns at once
//   window.__pbAgentReply(id, status, contentType, bodyText, isBase64)            native answers later
//
// status 0 is a transport failure or a refused call. A call with a wrong key gets no answer at all, so every request
// has its own deadline here. Calls made before native has injected the key wait for window.__pbBridgeReady().
// Like every file under src/, this is transpiled to ES5 by the build.

const DEFAULT_TIMEOUT_MS = 4000;
const MAX_TIMEOUT_MS = 20000;
/** Native clamps to the same range; the extra time lets its own timeout answer first. */
const REPLY_GRACE_MS = 2000;
/** How long a call waits for the key before it fails like a network error. */
const KEY_WAIT_MS = 10000;
const METHODS = ['GET', 'POST', 'PUT', 'DELETE'];

const pending = Object.create(null);
let waitingForKey = [];
let nextId = 1;

/** The native interface, or null outside the legacy app (a desktop browser, a test without a stub). */
function nativeAgent() {
  const agent = window.AndroidAgent;
  return agent && typeof agent.agentRequest === 'function' ? agent : null;
}

export const agentAvailable = () => nativeAgent() !== null;

const bridgeKey = () => (typeof window.__phoneboxKey === 'string' ? window.__phoneboxKey : '');

function settle(id, status, contentType, body, isBase64) {
  const call = pending[id];
  if (!call) return; // a late answer after the deadline
  delete pending[id];
  clearTimeout(call.timer);
  call.done(status, contentType, body, isBase64);
}

function send(call) {
  pending[call.id] = call;
  call.timer = setTimeout(() => settle(call.id, 0, '', '', false), call.deadlineMs);
  try {
    nativeAgent().agentRequest(bridgeKey(), call.id, call.method, call.path, call.body, call.timeoutMs);
  } catch (_) {
    settle(call.id, 0, '', '', false);
  }
}

window.__pbAgentReply = (id, status, contentType, body, isBase64) => {
  settle(String(id), Number(status) || 0, contentType || '', body || '', isBase64 === true || isBase64 === 'true');
};

const previousReady = window.__pbBridgeReady;
window.__pbBridgeReady = () => {
  if (typeof previousReady === 'function') previousReady();
  const queued = waitingForKey;
  waitingForKey = [];
  queued.forEach((call) => { clearTimeout(call.keyTimer); send(call); });
};

const clampTimeout = (ms) => (ms > 0 ? Math.min(Math.max(ms, DEFAULT_TIMEOUT_MS), MAX_TIMEOUT_MS) : DEFAULT_TIMEOUT_MS);

/**
 * Sends one request to the agent. path is the agent path the native side expects ("/api/state?ev=3").
 * done(status, contentType, body, isBase64) is called exactly once; status 0 means it failed in transport.
 * Returns a function that cancels the request (done is then called with status 0).
 */
export function agentRequest(method, path, body, timeoutMs, done) {
  if (METHODS.indexOf(method) < 0) {
    setTimeout(() => done(0, '', '', false), 0);
    return () => {};
  }
  const call = {
    id: 'r' + nextId++,
    method,
    path,
    body: body == null ? null : String(body),
    timeoutMs: timeoutMs > 0 ? timeoutMs : 0,
    deadlineMs: clampTimeout(timeoutMs) + REPLY_GRACE_MS,
    done,
  };
  if (!nativeAgent()) {
    setTimeout(() => done(0, '', '', false), 0);
    return () => {};
  }
  if (bridgeKey()) send(call);
  else {
    waitingForKey.push(call);
    call.keyTimer = setTimeout(() => {
      waitingForKey = waitingForKey.filter((c) => c !== call);
      done(0, '', '', false);
    }, KEY_WAIT_MS);
  }
  return function cancel() {
    if (waitingForKey.indexOf(call) >= 0) {
      waitingForKey = waitingForKey.filter((c) => c !== call);
      clearTimeout(call.keyTimer);
      done(0, '', '', false);
      return;
    }
    settle(call.id, 0, '', '', false);
  };
}
