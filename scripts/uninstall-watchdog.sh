#!/usr/bin/env bash
set -euo pipefail

LABEL="com.shadow.overlay.watchdog"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"

if [[ ! -f "$PLIST" ]]; then
  echo "Watchdog not installed."
  exit 0
fi

launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
rm "$PLIST"
echo "Watchdog removed."
