# Build and install PhoneBox Legacy

Install JDK 17, Node.js 18 or newer, npm, and Android SDK Platform 35, Build Tools and Platform Tools. Set `JAVA_HOME` and `ANDROID_HOME` or point Android Studio at the SDK. The emulator needs an API 19 system image. On Linux, the project-local toolchain recipe is in `.mh/tools/toolchain/`.

From the repository root, install the frontend dependencies and generate Legacy assets. See the [frontend build instructions](../../tools/legacy-build/README.md) for the exact npm commands and bundle tests.

Build from `android/`:

| Linux | Windows |
| --- | --- |
| `./gradlew :app:assembleLegacyDebug` | `.\gradlew.bat :app:assembleLegacyDebug` |
| `./gradlew :app:assembleModernDebug` | `.\gradlew.bat :app:assembleModernDebug` |

The expected Legacy output is `android/app/build/outputs/apk/legacy/debug/phonebox-legacy-api19-debug.apk`. The debug build uses the Android debug signing key. For a stable sideload release, configure the repository's `PHONEBOX_STORE_FILE`, `PHONEBOX_STORE_PASSWORD`, `PHONEBOX_KEY_ALIAS`, and `PHONEBOX_KEY_PASSWORD` signing settings and use `:app:assembleLegacyRelease`. Keep the same signing key for updates. See [TEST_PLAN.md](TEST_PLAN.md) for v1 signature verification.

With USB debugging enabled, run these commands from the repository root on either system:

```text
adb devices -l
adb -s <serial> install -r android/app/build/outputs/apk/legacy/debug/phonebox-legacy-api19-debug.apk
adb -s <serial> shell am start -n net.oxog.phonebox.deskpanel.legacy/net.oxog.phonebox.deskpanel.MainActivity
adb -s <serial> logcat -d -s AndroidRuntime chromium
```

Use the desktop agent's Wi-Fi pairing flow with both devices on the same LAN. See [the agent compatibility audit](audit/agent.md) for transferring the current pairing link with ADB and diagnosing cipher negotiation. On Linux where default crypto policy excludes KitKat's cipher suites, see [SECURITY.md](SECURITY.md) for the opt-in listener setting. ADB is for installation, pairing-link delivery and diagnostics on KitKat. Dashboard data travels over Wi-Fi.

## Troubleshooting

- If Gradle cannot resolve its distribution or dependencies, check DNS and network access to Gradle, Google Maven and Maven Central.
- If Legacy assets are missing, rebuild the frontend before running Gradle. Check ES5 syntax and runtime startup independently.
- If ADB reports a signature mismatch, use the original signing key to preserve installed app data.
- If pairing fails, regenerate the one-time link, confirm the tablet can reach the desktop address, and inspect agent and device logs. For TLS failures, check the fingerprint and negotiated cipher suite.
