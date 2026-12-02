# PhoneBox Legacy security model (Android 4.4 / API 19)

**Summary.** The legacy tablet is treated as an **untrusted, outdated endpoint**. Its OS gets no security patches, its
WebView is Chromium 30, and its TLS stack predates AEAD. PhoneBox Legacy keeps the agent's boundary exactly as it is:
pinned TLS, a bearer token and the Wi-Fi path allow-list. On the tablet, it removes everything that would let untrusted
content reach the native bridge. The only agent-side change is an **opt-in** switch that lets the Wi-Fi listener on Linux
accept the two AES-CBC-SHA suites KitKat can offer. The switch defaults to off and prefers the existing .NET AEAD suites when enabled.

## Threat model

| Asset | Threat | Control |
|---|---|---|
| Agent API (runs commands, controls apps) | A device on the LAN calls it | TLS listener + bearer token shared by all phones paired to that agent; path allow-list (`Lan.AllowedOverLan`); settings, pairing start and tests stay loopback-only |
| Wi-Fi token on the tablet | Theft from an unpatched device (root exploit, malicious app) | Stored in app-private prefs. A compromised endpoint can reuse the token and spoof device headers. **New key (unpair phones)** in Settings revokes every paired device, and streams check the key again while open. Do not pair a legacy tablet with an agent whose shortcuts you would not run from that tablet. |
| Traffic | Sniffing or MITM on Wi-Fi | TLS 1.2 with ECDHE (forward secrecy) and AES; the certificate is pinned by SHA-256, so no CA and no user prompt are involved |
| Native bridge (`window.Android`, agent requests) | Web content in the WebView calls it | KitKat has no document-start scripts and no per-frame origin on bridge calls, so the bridge is only safe while **no foreign content can load**. Legacy loads only its bundled panel and blocks every navigation and frame to other origins. Widgets that embed web content are disabled. |
| Pairing code | Guessing, replay | 128 random bits, 5 minutes, single use, 10 failures drop it; it travels in the URL fragment, which github.io never receives |

### Why CBC-SHA is acceptable here, and only here

- CBC has a history of padding and timing attacks, and safe operation depends on the TLS implementation. ECDHE gives
  forward secrecy. SHA-1 collision attacks do not directly break HMAC-SHA1.
- The suites are **only** added at the lowest server preference, and only when `lan.legacyTls` is on. A client offering a mutually supported AEAD suite retains priority over the two legacy suites. The TLS 1.2 Finished messages cover the whole handshake, so an attacker
  cannot push a modern client down to CBC.
- TLS 1.0/1.1, RC4, 3DES, DES, NULL, EXPORT, anon and static-RSA key exchange stay off. Tests check that the policy names
  none of them.

## What is disabled on legacy, and why

| Feature | Why |
|---|---|
| Web panel / browser / iframe widgets, camera streams in frames, custom HTML widgets with network content | Foreign content in a WebView that has `addJavascriptInterface` could call the bridge. API 19 cannot restrict bridge calls to an origin or inject a key before page scripts run. |
| USB transport (adb reverse, key and pin over adb) | `adb reverse` needs Android 5.0+ |
| APK auto-update over USB | The agent's release APK is the modern build (minSdk 21) |
| Desktop actions through the panel | The Legacy bridge allows explicit monitoring GET routes. Native trackpad and Wake-on-LAN are disabled for this edition pending end-to-end checks. |
| Phone bridge (clipboard / notifications) | Needs newer APIs; not in the MVP |
| SSE through `fetch` | `shouldInterceptRequest(WebView, String)` on API 19 has no method, headers or body. Agent calls go through the explicit bridge request method only. |

## Agent switch `lan.legacyTls`

- **Where:** `config.json` → `"lan": { "enabled": true, "legacyTls": true }`, then restart the agent.
- **When it is needed:** only on Linux when the effective defaults exclude both suites. Without an OpenSSL cipher policy, .NET uses its
  own AEAD/SHA-2-only list. This opt-in replaces the Wi-Fi listener’s cipher policy, including a customized OpenSSL
  cipher list if present. On Windows and macOS the switch has no effect, and compatibility depends on system policy.
- **Turn it off** when no legacy tablet is paired.
- **Windows caveat:** if Group Policy removes `TLS_ECDHE_ECDSA_WITH_AES_*_CBC_SHA` from the SSL cipher suite order, the
  tablet cannot connect, and the agent cannot override that per listener.

## Never

- Never install a TrustManager that accepts any certificate, and never skip or weaken the SHA-256 pin check.
- Never enable SSLv3, TLS 1.0 or TLS 1.1, and never RC4, 3DES, NULL, EXPORT or anonymous suites, on either side.
- Never `addJavascriptInterface` on a WebView that can load or frame content not shipped in the APK.
- Never forward an `Origin` header, cookies or arbitrary headers from page JS to the agent. Never let page JS pick the host:
  the bridge talks only to the active paired computer.
- Never put the token in a URL, a log line or a JS-visible string.
- Never put a proxy in front of `127.0.0.1:8765` (see the root `SECURITY.md`), and never build a TLS-terminating gateway that
  holds the agent's key for the tablet.
- Never turn `legacyTls` on by default, and never apply the legacy suites to the loopback or USB listeners.
