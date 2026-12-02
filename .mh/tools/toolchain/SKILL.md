---
name: toolchain
description: "Project-local JDK 17, Android SDK (API 35 + 19, adb, API 19 emulator/AVD) and .NET 10 with no root and nothing in $HOME. Run provision.sh once, then `source .toolchain/env.sh` before gradlew/dotnet/adb. Also webview-smoke.sh: parse+init smoke test of JS files in a real Chromium 30 WebView (Android 4.4 emulator)."
made_by: toolsmith
asked_by: lead
why: "The machine has no JDK, Android SDK or .NET, and nothing may be installed outside the project; the Android legacy (API 19) flavor must build and the agent tests must run."
---

# toolchain

Puts a complete build toolchain in `<project>/.toolchain/`. That folder ignores itself with
its own `.gitignore` (`*`), so no tracked file changes.

| Piece | Where |
|---|---|
| JDK 17 (Temurin) | `.toolchain/jdk` → `JAVA_HOME` |
| Android SDK: cmdline-tools, platform-tools (adb), platforms 35 + 19, build-tools 35.0.0 / 34.0.0 / 19.1.0 | `.toolchain/android-sdk` → `ANDROID_HOME` |
| Emulator, `system-images;android-19;default;x86`, AVD `kitkat` (1280x800 landscape, 1 GB RAM, 160 dpi) | `.toolchain/android-sdk/emulator`, `.toolchain/android-user/avd` |
| .NET SDK (channel read from `agent/**/*.csproj`, currently 10.0) | `.toolchain/dotnet` → `DOTNET_ROOT` |
| Gradle home, shared by every checkout and worktree (Gradle locks it itself) | `.toolchain/gradle-home` → `GRADLE_USER_HOME` |
| NuGet cache, dotnet CLI home, Android user home | `.toolchain/nuget-packages`, `dotnet-home`, `android-user` |

## 1. Provision (once; re-runs skip what is there)

```bash
.mh/tools/toolchain/provision.sh            # everything
.mh/tools/toolchain/provision.sh --no-emulator --no-dotnet   # just JDK + SDK
.mh/tools/toolchain/provision.sh --no-android              # just JDK + .NET
```

Order: JDK, then SDK packages, then a Gradle pre-warm (`gradlew --version` and `help` in
`android/`), then .NET, then the emulator, which is the largest download. Downloads resume
from `.toolchain/downloads/*.part` after an interruption. The emulator and AVD are skipped,
with a warning, when `/dev/kvm` is not usable. SDK licences are accepted automatically.
Versions can be overridden with environment variables: `JDK_FEATURE`, `CMDLINE_TOOLS_BUILD`,
`ANDROID_PLATFORMS`, `ANDROID_BUILD_TOOLS`, `AVD_API`, `AVD_ABI`, `AVD_NAME`, `AVD_WIDTH`,
`AVD_HEIGHT`, `AVD_RAM_MB` and `DOTNET_CHANNEL` (see the head of `provision.sh`).

sdkmanager sets no socket timeouts, so on a flaky link one silent connection used to hang it
forever at "Fetch remote repository… Still waiting for package manifests". `provision.sh` now
gives it JVM connect/read timeouts and a watchdog that kills an attempt which has read nothing
for a while, then retries: `SDK_READ_TIMEOUT_S` (60), `SDK_STALL_S` (300) and `SDK_ATTEMPTS`
(4). There is no total-time cap, because on a slow link one package can take longer than any
fixed cap and sdkmanager restarts a killed download from zero. Its output is in
`.toolchain/downloads/sdkmanager.log`. On a slow link, install only what the build needs, e.g.
`ANDROID_BUILD_TOOLS=34.0.0` (AGP 8.7's default). When calling sdkmanager by hand on such a link,
set `SDKMANAGER_OPTS="-Dsun.net.client.defaultConnectTimeout=30000 -Dsun.net.client.defaultReadTimeout=60000"`.

## 2. Use it, from the project or any worktree

```bash
source /home/ziad/Documents/projects/phonebox/.toolchain/env.sh
(cd android && ./gradlew assembleDebug)
dotnet test agent/PhoneBox.Agent.Tests
```

`env.sh` exports `JAVA_HOME`, `ANDROID_HOME`/`ANDROID_SDK_ROOT`, `ANDROID_USER_HOME`,
`ANDROID_AVD_HOME`, `GRADLE_USER_HOME`, `DOTNET_ROOT`, `DOTNET_CLI_HOME` and `NUGET_PACKAGES`,
and puts java, sdkmanager, avdmanager, adb, emulator and dotnet on `PATH`. When the current
checkout (`git rev-parse --show-toplevel`) has no `android/local.properties`, it writes one
with `sdk.dir`, so source it from inside the worktree you build. Set
`TOOLCHAIN_GRADLE_USER_HOME` first to use a different Gradle home, and `TOOLCHAIN_QUIET=1`
to silence it.

Emulator by hand:
`emulator -avd kitkat -no-window -no-audio -no-snapshot -gpu swiftshader_indirect &`
(drop `-no-window` to see it), then `adb wait-for-device`.

## 3. Smoke-test JS in Chromium 30 (Android 4.4 WebView)

```bash
.mh/tools/toolchain/webview-smoke.sh [--init EXPR] [--wait-ms N] [--fixture BODY.html] \
    [--timeout S] [--keep-emulator] [--avd NAME] FILE.js [FILE.js...]
```

The script inlines each file into its own `<script>` tag in one page, after the optional
fixture markup in `<body>`. It pushes the page to the emulator and opens it in the stock
Browser, which is the system WebView, Chromium 30 on the 4.4.2 image. It then prints the
page's console markers from logcat. When no emulator is attached it boots the AVD headless
and shuts it down afterwards, unless you pass `--keep-emulator`; the first boot takes 1–3
minutes. Inlining keeps real syntax-error messages, which `file://` script tags mute to
"Script error.".

Output lines:
- `SMOKE_UA …Chrome/30.0.0.0…`: the engine.
- `SMOKE_ERROR <msg> @<file>:<line>`: a syntax error, an uncaught throw, or a failed init.
- `SMOKE_LOADED <file>` / `SMOKE_FAILED <file>`: whether each file parsed and ran its top level cleanly.
- `SMOKE_INIT <value>`: the result of `--init`, run `--wait-ms` after `load`. Returning `false` or throwing counts as an error.
- `SMOKE_DONE errors=N`, then `PASS` or `FAIL`.

Exit status: 0 PASS, 1 FAIL, 2 no emulator, boot timeout, or no result within `--timeout`.

### Worked example

```bash
$ printf 'window.App = { init: function () { return !!document.getElementById("app"); } };\n' > ok.js
$ printf 'const f = () => 1;\n' > es6.js
$ echo '<div id="app"></div>' > body.html
$ .mh/tools/toolchain/webview-smoke.sh --fixture body.html --init 'App.init()' ok.js es6.js
SMOKE_UA Mozilla/5.0 (Linux; U; Android 4.4.2; en-us; sdk Build/KK) … Chrome/30.0.0.0 Mobile Safari/537.36
SMOKE_LOADED ok.js
SMOKE_ERROR Uncaught SyntaxError: Unexpected token ) @file:///sdcard/phonebox-smoke/index.html:NN
SMOKE_FAILED es6.js
SMOKE_INIT true
SMOKE_DONE errors=1
FAIL
```

Line numbers are lines of the generated page, not of your file. To read one, rerun with
only that file.
