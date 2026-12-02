# Feature matrix

Compatibility classifications describe the implementation path. See [PROGRESS.md](PROGRESS.md) for verification evidence.

| Feature | Classification | Acceptance evidence |
| --- | --- | --- |
| Immersive display, keep-awake and tablet battery APIs | Supported without platform replacement | API 19 launch and manual checks |
| Signing and launcher resources | Supported with minor modifications | API 19 APK metadata, signature and install |
| Wi-Fi pairing and device configuration | Supported with significant modifications | Pinned TLS handshake and authenticated config reads |
| Telemetry, clock and configured dashboard pages | Supported through an alternative implementation | Render changing live values and navigate pages |
| Codex and Claude monitoring | Not yet verified | Active and idle session fixtures, then live sessions |
| GPU and disk details | Not yet verified | Verify available provider data and missing values |
| QS tile, modern media session and framework screen pinning | Unsupported on KitKat | Confirm setup and dashboard paths do not require them |
| USB reverse transport | Unsupported on KitKat | Confirm Wi-Fi-only setup |
| Embedded browser and remote frames | Unsupported in Legacy | Confirm blocked content and placeholder |
| Desktop actions and approvals | Deferred pending authorization testing | Verify route policy and authenticated end-to-end actions |
