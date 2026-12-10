#!/bin/sh
# macOS: sync to GitHub every time a set in the project folder is saved.
# Run once from the CrowdControl folder:  sh scripts/install-autosync.sh
# Undo with:                               sh scripts/install-autosync.sh --remove
set -e
cd "$(dirname "$0")/.."
ROOT=$(pwd)
LABEL=com.crowdcontrol.autosync
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG="$HOME/Library/Logs/crowdcontrol-sync.log"
PROJECT="$ROOT/FM-CrowdControl_V1_1 Project"

launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
if [ "$1" = "--remove" ]; then
  rm -f "$PLIST"
  echo "Auto-sync removed."
  exit 0
fi

[ -d .git ] || { echo "Run the one-time git setup from the README first."; exit 1; }
[ -d "$PROJECT" ] || { echo "Can't find \"$PROJECT\"."; exit 1; }
if [ -z "$(git config user.email)" ]; then
  printf "Name for your commits: "; read -r name
  printf "Email for your commits (your GitHub email): "; read -r email
  git config user.name "$name"
  git config user.email "$email"
fi
# Remember the GitHub sign-in so the background job can push.
git config credential.helper osxkeychain

mkdir -p "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"
cat > "$PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array><string>/bin/sh</string><string>$ROOT/scripts/sync.sh</string></array>
  <key>WatchPaths</key>
  <array><string>$PROJECT</string></array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>AUTOSYNC</key><string>1</string>
    <key>PATH</key><string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string>
  </dict>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict>
</plist>
PLIST
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "Auto-sync installed. Every save in \"$PROJECT\" now uploads to GitHub."
echo "Log: $LOG"
echo "Running a first sync now..."
AUTOSYNC= sh scripts/sync.sh
