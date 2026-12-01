# Agent audit for PhoneBox Legacy (Android 4.4 / API 19)

**Summary.** The existing Wi-Fi API, authentication and pairing flow can be reused. End-to-end testing on Android 4.4 remains pending. The
certificate is already ECDSA P-256, which matches the only usable suites on Android 4.4 (`TLS_ECDHE_ECDSA_WITH_AES_128_CBC_SHA`,
`TLS_ECDHE_ECDSA_WITH_AES_256_CBC_SHA`). Windows and (expected) macOS allow these by default. On Linux, .NET uses its own
list without them when `openssl.cnf` sets no `CipherString`, so the handshake fails there. The one agent change is an
opt-in switch `lan.legacyTls` (default off). It adds the two suites, after every modern suite, to the Wi-Fi listener on
Linux. The tablet must turn on TLS 1.2 itself (Android worker).

Baseline: upstream 12dcea7 (v0.10.0). Evidence files are in the goal's shared folder `notes/net-src/` (AOSP
`NativeCrypto.java` at tag `android-4.4.2_r1`, .NET 10 `pal_ssl.c` and `CipherSuitesPolicyPal.*`, Microsoft's Windows 11
cipher suite table).

## 1. KitKat TLS: evidence

| Question | Finding | Source |
|---|---|---|
| Protocols on API 19 | Supported: SSLv3, TLSv1, TLSv1.1, TLSv1.2. **Enabled by default: SSLv3 and TLSv1 only.** The client must call `setEnabledProtocols(["TLSv1.2"])`. | `NativeCrypto.getDefaultProtocols()` / `getSupportedProtocols()`, android-4.4.2_r1 |
| Cipher suites on API 19 | Only `*_CBC_SHA`, RC4, 3DES, DES, NULL, EXPORT and anon. **No AES-GCM, no SHA-256/384 MAC, no ChaCha20.** (`grep -c GCM` = 0, identical to `kitkat-release`.) | same file, `SUPPORTED_CIPHER_SUITES` |
| Usable suites for the agent's key | `TLS_ECDHE_ECDSA_WITH_AES_128_CBC_SHA`, `TLS_ECDHE_ECDSA_WITH_AES_256_CBC_SHA`: forward secret, AES, ECDSA certificate | `Lan.cs` generates ECDSA P-256 / SHA-256 |
| Agent certificate | Self-signed ECDSA nistP256, SHA256withECDSA, serverAuth EKU, 20 years, in `lan-cert.pfx`. The key and signature algorithms are supported by KitKat’s OpenSSL. Pinning goes by SHA-256 of the DER, so chain trust is irrelevant. | `Lan.Certificate` |
| Kestrel TLS settings | `UseHttps(cert)` only: no `SslProtocols`, no cipher policy. The OS TLS stack decides. | `Program.cs` `ConfigureKestrel` |
| Windows (Schannel) | Both legacy suites are "enabled by default" on Windows 11 (TLS 1.2, 1.1, 1.0). Same on Windows 10 1903+. | MicrosoftDocs `tls-cipher-suites-in-windows-11.md` lines 38–39 |
| Linux (OpenSSL 3) | .NET checks `openssl.cnf` for a `system_default` `CipherString`. If there is none, it uses `DOTNET_DEFAULT_CIPHERSTRING`: GCM plus CBC-SHA256/384 only, **so KitKat fails**. If there is one, OpenSSL `DEFAULT` applies, which includes the legacy suites (distribution and administrator configuration varies). | dotnet/runtime release/10.0 `pal_ssl.c` lines 24–31 and 112–165 |
| macOS | .NET uses Apple's TLS stack (SecureTransport). Its default list includes ECDHE-ECDSA AES-CBC-SHA. **Unverified on hardware.** `CipherSuitesPolicy` would work there too but is not applied. | `CipherSuitesPolicyPal.OSX.cs` (supported), Apple defaults |
| Curves / signature algorithms | KitKat offers P-256/384/521 and ECDSA+SHA256/SHA1. The server's defaults include P-256 and ECDSA+SHA256. | OpenSSL 1.0.1e defaults |
| SNI | KitKat's HttpsURLConnection sends SNI only for host names. The agent is reached by IP and has one certificate, so SNI does not matter. | — |

OpenSSL 3.0.13 simulation with an ECDSA P-256 certificate and TLS 1.2. A repeat with the client limited to P-256 and ECDSA+SHA256 confirmed the opt-in CBC-SHA and modern GCM results:

```
KitKat client vs .NET default list           : sslv3 alert handshake failure (alert 40), Cipher (NONE)
KitKat client vs .NET default + 2 legacy     : Protocol TLSv1.2, Cipher ECDHE-ECDSA-AES128-SHA
Modern TLS1.2 client vs .NET default + 2     : Protocol TLSv1.2, Cipher ECDHE-ECDSA-AES256-GCM-SHA384
KitKat client vs OpenSSL DEFAULT (Ubuntu-ish): Protocol TLSv1.2, Cipher ECDHE-ECDSA-AES256-SHA
```

## 2. The agent change

- `LanConfig.LegacyTls` (`"lan": { "legacyTls": true }` in config.json, default `false`, needs an agent restart). There is
  no Settings UI, which would mean 24 locales of strings. It is a config-file switch, documented in `docs/legacy/SECURITY.md`.
  The settings page keeps unknown `lan` keys (`{...cfg.lan}`), so saving Settings does not drop it.
- `LanTls.Configure` (new file `agent/PhoneBox.Agent/LanTls.cs`) sets up the **Wi-Fi listener only**. When the switch is on
  and the agent runs on Linux, it sets `CipherSuitesPolicy` to TLS 1.3 suites + .NET's default TLS 1.2 list + the 2 legacy
  suites, in that order. .NET sets `SSL_OP_CIPHER_SERVER_PREFERENCE`, so any client that offers a modern suite gets it. The
  loopback and USB listeners are untouched. On Windows and macOS the switch changes nothing (Schannel has no per-listener
  policy and already allows the suites).
- What it does **not** do: no TLS 1.0/1.1, no RC4/3DES/NULL/EXPORT/anon, no RSA key exchange, no certificate change, no
  auth change. Modern clients still get TLS 1.3 or AEAD suites (covered by tests).
- Rejected alternatives:
  - Always on: the request was a no-weakening default.
  - Turning CBC-SHA on for every listener: wider than needed.
  - An RSA certificate: it would change every paired phone's pin.
  - A compatibility gateway (stunnel-like TLS terminator): an extra process holding the key, plus a second TLS hop, for
    something one cipher policy solves. Not needed.

## 3. Pairing on 4.4

The app needs **no camera**. Pairing is a link, `https://ersinkoc.github.io/phonebox/pair/#v=1&pc=…&fp=…&port=…&h=…&c=…`
or `phonebox://pair?v=1&…`, matched by the intent filters in `AndroidManifest.xml`. Android 4.4 has no App Links
verification, so tapping the https link offers PhoneBox in the chooser. `PairLink.parse` and `claim()` use only API 1–19
classes (Uri, HttpsURLConnection, JSONObject). The claim is `POST /api/pair/claim` with a one-time code (128-bit, 5 minutes,
single use, 10 wrong tries), over TLS pinned to `fp`. The answer holds the token, the hosts and the MAC addresses.

Ways to get the link onto the tablet:
1. **QR**: scan the pairing QR with any QR app the tablet has. The stock 4.4 camera has no QR reader.
2. **Copy link** (Settings › Wi-Fi › Pair a phone over Wi-Fi › Copy): send it to the tablet (mail, chat, a note) and tap it.
3. **adb** (USB debugging on, no adb reverse needed):
   `adb shell 'am start -a android.intent.action.VIEW -d "phonebox://pair?v=1&pc=…&fp=…&port=8766&h=192.168.1.10&c=…"'`.
   Replace the sample URL with the current pairing link and preserve both levels of shell quoting. To use
   the custom scheme, replace the copied link’s `https://ersinkoc.github.io/phonebox/pair/#` prefix with `phonebox://pair?`.
4. **Recommended to the android worker:** a legacy "Paste pairing link" field that calls `PairLink.parse(Uri.parse(text))`.

USB pairing (adb reverse + agent writes the pin) is **unavailable**: `adb reverse` needs Android 5.0+.

Steps (Wi-Fi):
1. Agent: Settings › General › Wi-Fi & Tailscale: turn on, Save, Restart. On Linux, also set `"lan": {"legacyTls": true}`
   in the existing `lan` object of config.json if the desktop’s default TLS policy lacks the two suites, then restart.
2. Agent: **Pair a phone over Wi-Fi**. Note the check code ("AB12 CD34") and the 5-minute timer.
3. Tablet: open the link (any of 1–3 above). PhoneBox Legacy asks to confirm the computer name and the check code. They
   must match the agent window.
4. The agent window reports the claim. The tablet's panel connects to `https://<pc>:8766`.

## 4. Audit table

Classification: **unchanged** = works as is for legacy; **changed** = agent changed here; **client** = handled in the
Android/JS legacy code, agent unchanged; **unavailable** = not offered on legacy.

| File | Location | Implementation | Legacy requirement | Reason | Replacement | Complexity | Security | Tests | Classification |
|---|---|---|---|---|---|---|---|---|---|
| Lan.cs | `Certificate` | Self-signed ECDSA P-256, SHA-256, pfx in config dir | KitKat must verify it and share a suite | ECDSA works with ECDHE_ECDSA CBC-SHA | — | — | Pin unchanged | `LanTlsTests` handshake uses it | unchanged |
| Program.cs | `ConfigureKestrel`, Wi-Fi `Listen` | `UseHttps(lanCert)` | TLS 1.2 + ECDHE-ECDSA-AES-CBC-SHA must be allowed | Linux .NET default list leaves CBC-SHA out | `UseHttps(o => LanTls.Configure(o, cert, lanCfg))` | S | Opt-in; modern suites first; Wi-Fi only | `LanTlsTests` (7) | changed |
| LanTls.cs (new) | `Configure`, suite lists | Cipher policy for the Wi-Fi listener | as above | — | — | S | No TLS<1.2, no weak suites (test) | `LanTlsTests` | changed |
| Config.cs | `LanConfig.LegacyTls` | new bool, default false | opt-in | Keep modern default | — | XS | Default off | `OffLeavesTheCipherSuitesToTheOperatingSystem` | changed |
| Lan.cs | `AuthorizeRequest`, `AllowedOverLan` | Bearer token (fixed-time compare), path allow-list, **any `Origin` header → 403** | Native bridge requests | Native HttpsURLConnection sends no Origin | Legacy bridge must not forward an Origin | — | Unchanged boundary | `EndpointTests`, `BridgeGateTests` | unchanged / client |
| RequestGate.cs | Wi-Fi branch | TLS only, token, `no-store`, `X-Frame-Options` | same | — | — | — | Unchanged | `BridgeGateTests` | unchanged |
| RequestGate.cs | `X-PhoneBox-Device/Model/WebView/App` | Phone registry, WebView doctor, app version for updates | Legacy sends them | Chromium 30 makes WebViewDoctor log "outdated WebView… needs Chromium 80+" | Legacy should send `X-PhoneBox-WebView` only if it wants the warning; app version `x.y.z-legacy` parses fine (`Newer` splits at `-`) | XS | — | `WebViewDoctorTests`, `DeviceHomePageTests` | client |
| Pairing.cs | `PairingCodes`, `Link`, `Check` | 128-bit one-time code, fragment link, QR SVG | Pair without camera | Link works without QR | Copy link / adb `am start` / paste field | — | Code never in logs; fragment not sent to github.io | `PairingTests` | unchanged |
| Program.cs | `/api/pair/claim` | Code → token, hosts, port, macs, fingerprint | Legacy `claim()` over TLS 1.2 | Needs the TLS fix only | — | — | 1 KB body limit, keyless path | `PairingTests` | unchanged |
| Program.cs | `/api/pair`, `/api/proxy` | USB-only paths (`UsbLink.Authorize`) | — | adb reverse needs API 21 | — | — | — | `UsbLinkTests` | unavailable |
| AdbReverse.cs, UsbLink.cs | adb reverse, USB key/pin over adb | USB transport | — | `adb reverse` is Android 5.0+ | Wi-Fi only | — | A 4.4 tablet plugged in with USB debugging may get an install attempt of the modern APK, which fails with INSTALL_FAILED_OLDER_SDK. Harmless; documented. | `AdbReverseTests` | unavailable |
| UpdateService.cs | APK auto-update | Installs the modern release APK over adb | — | Release APK is minSdk 21, other package id | Legacy hides update prompts (client) | — | Never uninstalls | `UpdateBundleTests` | unavailable |
| Program.cs | `/api/stream` | SSE `text/event-stream`, a state frame each second | Legacy panel live data | API 19 WebView cannot use EventSource through the bridge | Bridge polling of `/api/state` (allowed path) or a native `AgentStream` feeding the JS bridge | — | Same token, re-checked while open | `PushEventTests`, `StateFrameCacheTests` | client |
| Program.cs | `/api/config` | `ToPublic(deviceId)`: per-device pages and home page | Legacy tablet gets its own pages | Device id comes from the header | — | — | Public subset only | `DeviceHomePageTests`, `ConfigTests` | unchanged |
| BridgeApi.cs, BridgeStream.cs | `/api/bridge/*` (clipboard, notifications; macOS) | Phone bridge | — | Legacy MVP has no clipboard or notification bridge | — | — | — | `BridgeGateTests` | unavailable |
| ControlDeck.cs | `/api/controls/listen` | ndjson audio stream | — | Not needed for MVP | — | — | — | `ControlDeckTests` | unavailable (MVP) |
| WidgetFeedProxy.cs, BrowserGuard.cs, CameraFeeds.cs | Web, browser and camera widgets | Embedded web content | — | No document-start script on KitKat (see SECURITY.md) | Placeholder | — | Keeps the bridge boundary | — | unavailable |
| Lan.cs | `AllowedOverLan` | Panel reads include state, config, artwork, widget data and shortcuts. Writes include media, volume, run, trackpad and approvals. | Preserve the route boundary | Authentication and route checks live in the agent | Use the existing native bridge allow-list | — | The shared bearer grants the existing phone permissions | `EndpointTests`, `BridgeGateTests` | unchanged / client |
| PhoneRegistry.cs, Program.cs | `Touch`, `/api/config` | Multiple tablets are tracked by device header and can have distinct layouts and home pages | Stable per-install device ID | The ID selects configuration inside the shared trust boundary | — | — | Device ID is neither a credential nor a separate authorization boundary | `DeviceHomePageTests` | unchanged |
| Program.cs, RequestGate.cs | `/panel/{*file}`, local browser gate | Browser panel served by the desktop listener | Legacy assets ship in the APK | LAN allow-list excludes the desktop panel and settings | Bundled panel | — | Existing local Host and fetch-metadata checks | `EndpointTests`, `BridgeGateTests` | unchanged |
| IosUsbBridge.cs | iOS cable link | — | — | iOS only | — | — | — | — | unchanged |
| PhoneBox.Agent.Tests | whole suite | xUnit | No regression | — | + `LanTlsTests.cs` | — | — | `dotnet test` | changed |

## 5. What the Android side must do (sent to `android`)

- Wrap `pinnedFactory`'s `SSLSocketFactory` on API < 20: on each socket, `setEnabledProtocols(["TLSv1.2"])` and
  `setEnabledCipherSuites` limited to the two suites. Keep one cached instance per pin (connection reuse, #389/#508).
- The pin check and the hostname verifier stay as they are. No permissive TrustManager.
- Do not forward an `Origin` header from the bridge. Bearer token as today.

## 6. Source references

- [AOSP Conscrypt at android-4.4.2_r1](https://android.googlesource.com/platform/external/conscrypt/+/refs/tags/android-4.4.2_r1/src/main/java/org/conscrypt/NativeCrypto.java)
- [.NET 10 OpenSSL defaults](https://github.com/dotnet/runtime/blob/release/10.0/src/native/libs/System.Security.Cryptography.Native/pal_ssl.c)
- [Windows 11 cipher suites](https://learn.microsoft.com/en-us/windows/win32/secauthn/tls-cipher-suites-in-windows-11)
- [Windows 10 version 1903 cipher suites](https://learn.microsoft.com/en-us/windows/win32/secauthn/tls-cipher-suites-in-windows-10-v1903)

## 7. Unverified

- The handshake from a real Android 4.4.2 device or emulator. This is the strongest proof; pending the toolchain and the
  Lenovo B6000-F.
- Agent build, xUnit run and live Kestrel handshake require the .NET 10 toolchain. The OpenSSL check used a simulated listener.
- macOS and Windows handshakes with .NET 10. Vendor defaults are evidence about supported suites, and local policy can change what is negotiable.
- Windows with an admin cipher-order GPO that removes CBC-SHA: no per-listener fix is possible there. Documented.
