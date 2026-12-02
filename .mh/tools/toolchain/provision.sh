#!/usr/bin/env bash
# Provisions a self-contained build toolchain inside a project folder, without root and
# without touching $HOME: JDK, Android SDK (+ optional emulator, system image and AVD)
# and the .NET SDK. Re-running skips everything already present.
#
# Usage: provision.sh [--dir DIR] [--no-emulator] [--no-dotnet] [--no-android]
# Settings (environment variables, defaults shown in parentheses):
#   JDK_FEATURE (17)                 Temurin major version
#   CMDLINE_TOOLS_BUILD (13114758)   Android cmdline-tools build number
#   ANDROID_PLATFORMS ("35 19")      platforms;android-N to install
#   ANDROID_BUILD_TOOLS ("35.0.0 34.0.0 19.1.0")
#   AVD_API (19) AVD_ABI (x86) AVD_NAME (kitkat) AVD_WIDTH (1280) AVD_HEIGHT (800) AVD_RAM_MB (1024)
#   DOTNET_CHANNEL (read from agent/**/*.csproj TargetFramework, else 10.0)
#   SDK_READ_TIMEOUT_S (60) SDK_STALL_S (300) SDK_ATTEMPTS (4)   sdkmanager stall guards
set -euo pipefail

TOOL_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(git -C "$TOOL_DIR" rev-parse --show-toplevel)"
TOOLCHAIN="$PROJECT_ROOT/.toolchain"
WANT_EMULATOR=1 WANT_DOTNET=1 WANT_ANDROID=1

while [ $# -gt 0 ]; do
  case "$1" in
    --dir) TOOLCHAIN="$(realpath -m "$2")"; shift 2 ;;
    --no-emulator) WANT_EMULATOR=0; shift ;;
    --no-dotnet) WANT_DOTNET=0; shift ;;
    --no-android) WANT_ANDROID=0; WANT_EMULATOR=0; shift ;;
    -h|--help) sed -n '2,15p' "$0"; exit 0 ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done

JDK_FEATURE="${JDK_FEATURE:-17}"
CMDLINE_TOOLS_BUILD="${CMDLINE_TOOLS_BUILD:-13114758}"
ANDROID_PLATFORMS="${ANDROID_PLATFORMS:-35 19}"
ANDROID_BUILD_TOOLS="${ANDROID_BUILD_TOOLS:-35.0.0 34.0.0 19.1.0}"
AVD_API="${AVD_API:-19}"
AVD_ABI="${AVD_ABI:-x86}"
AVD_NAME="${AVD_NAME:-kitkat}"
AVD_WIDTH="${AVD_WIDTH:-1280}"
AVD_HEIGHT="${AVD_HEIGHT:-800}"
AVD_RAM_MB="${AVD_RAM_MB:-1024}"
SDK_READ_TIMEOUT_S="${SDK_READ_TIMEOUT_S:-60}"
SDK_STALL_S="${SDK_STALL_S:-300}"
SDK_ATTEMPTS="${SDK_ATTEMPTS:-4}"

log() { printf '\n== %s\n' "$*"; }

# Downloads URL to FILE unless FILE already exists. Partial downloads land in FILE.part and
# are resumed on the next run, which matters on slow links.
fetch() {
  local url="$1" file="$2"
  [ -s "$file" ] && return 0
  curl -fL --retry 5 -C - -o "$file.part" "$url"
  mv "$file.part" "$file"
}

detect_dotnet_channel() {
  local tfm
  tfm="$(grep -rhoE '<TargetFrameworks?>[^<]*' "$PROJECT_ROOT/agent" --include='*.csproj' 2>/dev/null \
    | grep -oE 'net[0-9]+\.[0-9]+' | sort -V | tail -1)"
  echo "${tfm#net}"
}

install_jdk() {
  [ -x "$TOOLCHAIN/jdk/bin/java" ] && { log "JDK present"; return; }
  log "JDK $JDK_FEATURE"
  local archive="$TOOLCHAIN/downloads/jdk-$JDK_FEATURE.tar.gz"
  fetch "https://api.adoptium.net/v3/binary/latest/$JDK_FEATURE/ga/linux/x64/jdk/hotspot/normal/eclipse" "$archive"
  rm -rf "$TOOLCHAIN/jdk.tmp" && mkdir -p "$TOOLCHAIN/jdk.tmp"
  tar -xzf "$archive" -C "$TOOLCHAIN/jdk.tmp" --strip-components=1
  mv "$TOOLCHAIN/jdk.tmp" "$TOOLCHAIN/jdk"
}

install_cmdline_tools() {
  local latest="$ANDROID_HOME/cmdline-tools/latest"
  [ -x "$latest/bin/sdkmanager" ] && { log "Android cmdline-tools present"; return; }
  log "Android cmdline-tools $CMDLINE_TOOLS_BUILD"
  local archive="$TOOLCHAIN/downloads/cmdline-tools-$CMDLINE_TOOLS_BUILD.zip"
  fetch "https://dl.google.com/android/repository/commandlinetools-linux-${CMDLINE_TOOLS_BUILD}_latest.zip" "$archive"
  rm -rf "$ANDROID_HOME/cmdline-tools/tmp" && mkdir -p "$ANDROID_HOME/cmdline-tools/tmp"
  unzip -q "$archive" -d "$ANDROID_HOME/cmdline-tools/tmp"
  mv "$ANDROID_HOME/cmdline-tools/tmp/cmdline-tools" "$latest"
  rm -rf "$ANDROID_HOME/cmdline-tools/tmp"
}

# Runs sdkmanager with licences accepted. sdkmanager sets no socket timeouts, so on a flaky
# link a silent connection hangs it forever ("Still waiting for package manifests"). The JVM
# timeouts make a silent read fail, and a watchdog kills an attempt that has read nothing for
# SDK_STALL_S, then retries. Attempts are not capped by total time: on a slow link a single
# package can take longer than any fixed cap, and sdkmanager restarts a killed download.
sdkmanager_install() (
  set +o pipefail
  export SDKMANAGER_OPTS="${SDKMANAGER_OPTS:-} -Dsun.net.client.defaultConnectTimeout=30000 -Dsun.net.client.defaultReadTimeout=$((SDK_READ_TIMEOUT_S * 1000))"
  local log_file="$TOOLCHAIN/downloads/sdkmanager.log" attempt pid
  : > "$log_file"
  for attempt in $(seq 1 "$SDK_ATTEMPTS"); do
    # Appended, so a failed attempt's error survives the retry.
    echo "== attempt $attempt/$SDK_ATTEMPTS: $*" >> "$log_file"
    # 'yes' accepts the licence prompts; sdkmanager closes the pipe when done.
    yes | sdkmanager --sdk_root="$ANDROID_HOME" "$@" >> "$log_file" 2>&1 &
    pid=$!
    kill_when_stalled "$pid" &
    wait "$pid" && return 0
    echo "sdkmanager attempt $attempt/$SDK_ATTEMPTS failed or stalled: $*" >&2
  done
  tail -30 "$log_file" >&2
  return 1
)

# Kills PID once it has read no bytes (network or disk) for SDK_STALL_S seconds.
kill_when_stalled() {
  local pid="$1" last=-1 now idle=0 step=15
  while kill -0 "$pid" 2>/dev/null; do
    now="$(awk '/^rchar/ {print $2}' "/proc/$pid/io" 2>/dev/null || echo -1)"
    if [ "$now" = "$last" ]; then idle=$((idle + step)); else idle=0 last="$now"; fi
    if [ "$idle" -ge "$SDK_STALL_S" ]; then
      echo "sdkmanager read nothing for ${SDK_STALL_S}s; killing it" >&2
      kill "$pid"; return
    fi
    sleep "$step"
  done
}

install_android_packages() {
  log "Android SDK packages"
  sdkmanager_install --licenses
  local packages=("platform-tools") n
  for n in $ANDROID_PLATFORMS; do packages+=("platforms;android-$n"); done
  for n in $ANDROID_BUILD_TOOLS; do packages+=("build-tools;$n"); done
  sdkmanager_install "${packages[@]}"
}

kvm_usable() {
  [ -e /dev/kvm ] && python3 -c "import os; os.close(os.open('/dev/kvm', os.O_RDWR))" 2>/dev/null
}

# Downloads the Gradle distribution and the build's plugins into the shared GRADLE_USER_HOME
# once, so later builds in any worktree start without fetching them.
prewarm_gradle() {
  [ -x "$PROJECT_ROOT/android/gradlew" ] || return 0
  log "Gradle pre-warm"
  (cd "$PROJECT_ROOT/android" && ./gradlew --version -q > /dev/null && ./gradlew help -q > /dev/null)
}

install_emulator_and_avd() {
  if ! kvm_usable; then
    echo "WARNING: /dev/kvm is not usable by $(id -un); skipping emulator and AVD." >&2
    return
  fi
  local image="system-images;android-$AVD_API;default;$AVD_ABI"
  log "Emulator and $image"
  sdkmanager_install "emulator" "$image"
  local avd_dir="$ANDROID_AVD_HOME/$AVD_NAME.avd"
  if [ ! -f "$avd_dir/config.ini" ]; then
    echo no | avdmanager create avd --force --name "$AVD_NAME" --package "$image" \
      --path "$avd_dir" > /dev/null
  fi
  set_avd_config "$avd_dir/config.ini"
}

# Sets (or replaces) the screen, memory and input keys of an AVD's config.ini.
set_avd_config() {
  local config="$1" key value
  local -A settings=(
    [hw.lcd.width]="$AVD_WIDTH" [hw.lcd.height]="$AVD_HEIGHT" [hw.lcd.density]=160
    [hw.initialOrientation]=landscape [hw.ramSize]="$AVD_RAM_MB" [vm.heapSize]=64
    [hw.keyboard]=yes [hw.gpu.enabled]=yes [hw.gpu.mode]=swiftshader_indirect
    [disk.dataPartition.size]=1G [showDeviceFrame]=no
  )
  for key in "${!settings[@]}"; do
    value="${settings[$key]}"
    if grep -q "^$key[ ]*=" "$config"; then
      sed -i "s|^$key[ ]*=.*|$key=$value|" "$config"
    else
      echo "$key=$value" >> "$config"
    fi
  done
}

install_dotnet() {
  local channel="${DOTNET_CHANNEL:-$(detect_dotnet_channel)}"
  channel="${channel:-10.0}"
  if [ -x "$DOTNET_ROOT/dotnet" ] && "$DOTNET_ROOT/dotnet" --list-sdks | grep -q "^${channel}\."; then
    log ".NET SDK $channel present"; return
  fi
  log ".NET SDK $channel"
  fetch "https://dot.net/v1/dotnet-install.sh" "$TOOLCHAIN/downloads/dotnet-install.sh"
  bash "$TOOLCHAIN/downloads/dotnet-install.sh" --channel "$channel" --install-dir "$DOTNET_ROOT" --no-path
}

main() {
  mkdir -p "$TOOLCHAIN/downloads" "$TOOLCHAIN/tmp"
  export TMPDIR="$TOOLCHAIN/tmp"
  # The folder ignores itself, so no tracked ignore file has to change.
  [ -f "$TOOLCHAIN/.gitignore" ] || echo '*' > "$TOOLCHAIN/.gitignore"
  install -m 0644 "$TOOL_DIR/env.sh" "$TOOLCHAIN/env.sh"
  # shellcheck source=env.sh
  TOOLCHAIN_QUIET=1 source "$TOOLCHAIN/env.sh"

  install_jdk
  if [ "$WANT_ANDROID" = 1 ]; then
    install_cmdline_tools
    install_android_packages
    prewarm_gradle
  fi
  [ "$WANT_DOTNET" = 1 ] && install_dotnet
  # Last: the emulator and system image are the largest download and only the smoke test needs them.
  [ "$WANT_EMULATOR" = 1 ] && install_emulator_and_avd

  log "Done. Use: source $TOOLCHAIN/env.sh"
}

main
