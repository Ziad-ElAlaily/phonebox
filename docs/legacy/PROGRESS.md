# Progress

Baseline: `12dcea7e6e15160fcad708587c20f32b68eda42e` on `feature/android-kitkat-support`.

| Work | Status | Evidence |
| --- | --- | --- |
| Compatibility audit and flavor architecture | IMPLEMENTED | See the audit and architecture documents. |
| Android Legacy flavor, WebView split and native transport | IMPLEMENTED | Source and unit test cases integrated. All three Legacy XML resource and manifest files parsed, and all eleven bridge allow-list entries matched desktop GET handlers. Android compilation and lint are blocked on the local toolchain. |
| Chromium 30 frontend build and renderer | BUILD_VERIFIED | Contributor worktree with the combined pipeline and renderer ran `npm ci` (163 packages) and `npm run build`. Acorn ES5, CSP, CSS and browser API scans plus renderer tests passed (14/14). |
| Browser smoke test | DEFERRED | `npm test`: 18/19 pass. The Playwright desktop smoke needs a Chromium download that timed out on the slow link. The real API 19 emulator and the Lenovo covered the same path instead. |
| Desktop Linux TLS compatibility setting | IMPLEMENTED | OpenSSL 3.0.13 simulation negotiated TLS 1.2 ECDHE-ECDSA-AES128-SHA with a legacy-only offer and ECDHE-ECDSA-AES256-GCM-SHA384 with a mixed offer. Both verified the simulated certificate. Kestrel and Android handshakes remain unverified. |
| Modern artifact consumers | IMPLEMENTED | Seven Unix installer regression tests passed. Modern Android builds and Windows installer regressions remain pending. |
| Debug APK, emulator runtime and Lenovo runtime | DEVICE_VERIFIED | `assembleLegacyDebug`, `lintLegacyDebug` (NewApi fatal) and `testLegacyDebugUnitTest` pass. On the API 19 emulator and the Lenovo B6000-F (Android 4.4.2, Chromium 30 WebView): boots with no JS errors; pairs over Wi-Fi with pinned legacy TLS; rejects a wrong claim code; shows live CPU and RAM; shows "PC not connected" during a 2-minute agent outage and reconnects without re-pairing; unsupported widgets render as placeholders. A release-signed APK has not been produced. |
| Desktop regression suite | BLOCKED | .NET SDK unavailable. DNS blocked both official SDK download hosts. |
| Performance and sustained runtime | PARTIAL | Lenovo total PSS held steady over a 10-minute soak: 63.9 MB at reconnect, 69.9 MB at 5 min, 66.6 MB at 10 min, with live telemetry throughout. No modern-vs-legacy comparison yet. |
| Legacy USB data transport | UNSUPPORTED | API 19 lacks `adb reverse`. |
| Privileged dashboard controls | DEFERRED | Legacy bridge allows the monitoring routes only. Desktop action authorization requires runtime validation. |

## Known issues

- Network throughput reads 0 B/s on the Linux agent with a USB Wi-Fi adapter (`wlx…`), on the desktop API as well as on the tablet. This is not a legacy issue.
- Tablet Wi-Fi off/on reconnection still needs a manual check: Lenovo firmware blocks `svc wifi` from adb.

## Integration state

All work is committed on `feature/android-kitkat-support`. The toolchain is provisioned in the gitignored `.toolchain/` folder (`.mh/tools/toolchain`). Legacy assets are regenerated with `npm run build` in `tools/legacy-build`; they are generated files, so rebuild them before every APK build.

## Resume

Remaining work: a release-signed APK, a manual Wi-Fi off/on check on the tablet, the expired-claim, invalid-credential and failed-TLS cases from [TEST_PLAN.md](TEST_PLAN.md), a modern-vs-legacy performance comparison, and fixing the Linux agent network-rate issue.
