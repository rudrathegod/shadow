#!/usr/bin/env bash
# Installs a launchd agent that relaunches Shadow after it's force-killed
# (e.g. by Respondus LockDown Browser via the AAC framework).
set -euo pipefail

LABEL="com.shadow.overlay.watchdog"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"

# --- find the shadow executable ---
if [[ -n "${SHADOW_APP:-}" ]]; then
  APP="$SHADOW_APP"
elif [[ -d "/Applications/shadow.app" ]]; then
  APP="/Applications/shadow.app"
else
  echo "shadow.app not found in /Applications."
  echo "Set SHADOW_APP=/path/to/shadow.app and re-run, e.g.:"
  echo "  SHADOW_APP=~/Desktop/shadow.app $0"
  exit 1
fi

EXE="$APP/Contents/MacOS/shadow"
if [[ ! -x "$EXE" ]]; then
  echo "Executable not found or not runnable: $EXE"
  exit 1
fi

# --- write plist ---
mkdir -p "$(dirname "$PLIST")"
cat > "$PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN"
  "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>$LABEL</string>
  <key>Program</key>
  <string>$EXE</string>
  <key>KeepAlive</key>
  <true/>
  <key>RunAtLoad</key>
  <false/>
  <key>ThrottleInterval</key>
  <integer>3</integer>
</dict>
</plist>
PLIST

# --- load ---
# bootstrap is the modern API; unload/load is deprecated on macOS 13+.
# Bootout first (ignore error if not loaded), then bootstrap.
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"

echo "Watchdog installed. Shadow will relaunch automatically if force-killed."
echo "To remove: scripts/uninstall-watchdog.sh"
