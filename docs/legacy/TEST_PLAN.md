# Test plan

## Build and signing

From the checkout root, install JDK 17 and Android SDK platform 35. Use the Android Gradle wrapper (`./gradlew` on Linux and `.\gradlew.bat` on Windows).

```sh
cd android
./gradlew lintModernDebug assembleModernDebug testModernDebugUnitTest
./gradlew lintLegacyDebug assembleLegacyDebug testLegacyDebugUnitTest
```

Run `apksigner verify --min-sdk-version 19 --verbose <legacy-apk>` and confirm v1 verification. Use `aapt dump badging <legacy-apk>` to confirm the Android 19 minimum and distinct package. Run the desktop tests with `dotnet test agent/PhoneBox.Agent.Tests` and Unix installer regressions with `python3 tools/test-unix-installer.py`.

## API 19 and Lenovo acceptance

1. Record `adb devices -l`, Android release and SDK, model and CPU ABI (`adb shell getprop` with the specific property), `adb shell wm size`, `adb shell wm density`, and `adb shell cat /proc/meminfo`.
2. Install using `adb -s <serial> install -r <legacy-apk>` and launch from the tablet. Record logcat and dashboard screenshot. Confirm landscape, clock, battery, volume keys and brightness.
3. Pair using an agent on the same trusted Wi-Fi network. Confirm registration, configured layouts and changing telemetry. Use a disposable pairing setup to check wrong pin, expired claim and invalid credentials. Confirm failed TLS leaves the dashboard disconnected.
4. Toggle Wi-Fi, restart the agent, and relaunch the app. Confirm status changes and reconnection without pairing again. Verify unsupported widgets leave other widgets operational.
5. Measure cold start to usable telemetry and sample `adb shell dumpsys meminfo <package>` and `adb shell top -n 1` at startup and periodically through a sustained run. Record device model, WebView user agent, polling mode and run duration with the results.


## Performance assessment

The Legacy renderer uses pixel layout and keeps the configured page model. Balanced is the default. The overview selector persists Eco, Balanced or Performance on the tablet. Modes multiply the state-poll delay by 2, 1 or 0.75 and cap repeated widget redraws at 1000, 500 or 250 ms respectively. A poll waits for the preceding request to finish. Eco also suppresses animation work.

The baseline panel assets occupy about 5.5 MiB before compression. Async bridge responses are capped at 4 MiB, with three workers and at most 16 queued requests. These limits bound bridge work and asset size alone cannot predict runtime memory. Startup time, sustained CPU, memory, touch latency and installed size remain unmeasured on API 19. Test the same configured dashboard across all three modes and report results with the device and WebView version.
