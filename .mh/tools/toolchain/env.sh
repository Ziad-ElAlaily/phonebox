# Puts the project-local toolchain (JDK, Android SDK, .NET) on PATH and keeps every tool's
# cache and settings inside the toolchain folder instead of $HOME.
# Source it, from the project or any of its git worktrees:  source <project>/.toolchain/env.sh
# It also writes android/local.properties for the current checkout when that file is missing.

TOOLCHAIN="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" && pwd)"
export TOOLCHAIN

export JAVA_HOME="$TOOLCHAIN/jdk"
export ANDROID_HOME="$TOOLCHAIN/android-sdk"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export ANDROID_USER_HOME="$TOOLCHAIN/android-user"
export ANDROID_EMULATOR_HOME="$ANDROID_USER_HOME"
export ANDROID_AVD_HOME="$ANDROID_USER_HOME/avd"
# adb reads its RSA key from $HOME/.android, which changes per agent session; a key kept in the
# toolchain means a device authorized once ("Always allow") stays authorized across sessions.
export ADB_VENDOR_KEYS="$ANDROID_USER_HOME/adbkey"
# Shared by every checkout and worktree, so Gradle and its plugins download only once;
# Gradle locks the folder itself, which makes concurrent builds safe.
export GRADLE_USER_HOME="${TOOLCHAIN_GRADLE_USER_HOME:-$TOOLCHAIN/gradle-home}"
export DOTNET_ROOT="$TOOLCHAIN/dotnet"
export DOTNET_CLI_HOME="$TOOLCHAIN/dotnet-home"
export NUGET_PACKAGES="$TOOLCHAIN/nuget-packages"
export DOTNET_CLI_TELEMETRY_OPTOUT=1
export DOTNET_NOLOGO=1
export DOTNET_SKIP_FIRST_TIME_EXPERIENCE=1

case ":$PATH:" in
  *":$JAVA_HOME/bin:"*) ;;
  *) PATH="$JAVA_HOME/bin:$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$DOTNET_ROOT:$PATH" ;;
esac
export PATH

mkdir -p "$ANDROID_AVD_HOME" "$GRADLE_USER_HOME" "$DOTNET_CLI_HOME"
if [ ! -f "$ADB_VENDOR_KEYS" ] && command -v adb >/dev/null 2>&1; then
  adb keygen "$ADB_VENDOR_KEYS" >/dev/null 2>&1
fi

toolchain_checkout="$(git rev-parse --show-toplevel 2>/dev/null)"
if [ -n "$toolchain_checkout" ] && [ -d "$toolchain_checkout/android" ] \
   && [ ! -f "$toolchain_checkout/android/local.properties" ]; then
  printf 'sdk.dir=%s\n' "$ANDROID_HOME" > "$toolchain_checkout/android/local.properties"
  [ -n "${TOOLCHAIN_QUIET:-}" ] || echo "toolchain: wrote $toolchain_checkout/android/local.properties"
fi
unset toolchain_checkout

[ -n "${TOOLCHAIN_QUIET:-}" ] || echo "toolchain: JAVA_HOME=$JAVA_HOME ANDROID_HOME=$ANDROID_HOME GRADLE_USER_HOME=$GRADLE_USER_HOME"
