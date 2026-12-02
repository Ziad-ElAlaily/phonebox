# Implementation plan

1. Audit the native application, bundled frontend, desktop API and distribution workflow against the recorded baseline.
2. Build an API 19 edition with isolated WebView and manifest code. Verify APK metadata, v1 signing and installation.
3. Generate and parse an ES5 panel bundle, connect the native bridge, and verify local boot on the API 19 WebView.
4. Render agent-configured pages using legacy layout and theme fallbacks. Cover unsupported widgets, offline startup and touch navigation.
5. Verify authenticated TLS pairing and read-only telemetry, then exercise certificate rejection, connection loss and recovery. Keep desktop actions gated during MVP testing.
6. Measure startup time, memory and idle CPU under API 19, then repeat on the Lenovo before claiming device support.
7. Expand widget coverage only after the read-only monitoring path is verified.
