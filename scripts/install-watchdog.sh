#!/usr/bin/env bash
# Installs a launchd agent that relaunches Shadow if it's force-killed (e.g. by
# Respondus LockDown Browser via the AAC framework). Normal user-initiated quits
# (exit code 0) are not restarted.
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
  <!-- Only restart on abnormal exit (SIGKILL, crash). Exit code 0 = user quit = no restart. -->
  <key>KeepAlive</key>
  <dict>
    <key>Crashed</key>
    <true/>
  </dict>
  <key>RunAtLoad</key>
  <false/>
  <key>ThrottleInterval</key>
  <integer>3</integer>
</dict>
</plist>
PLIST

# --- load ---
# Unload first if already registered, so changes take effect.
launchctl unload "$PLIST" 2>/dev/null || true
launchctl load "$PLIST"

echo "Watchdog installed. Shadow will relaunch automatically if force-killed."
echo "To remove: scripts/uninstall-watchdog.sh"
