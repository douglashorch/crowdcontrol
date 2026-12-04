#!/bin/sh
# Two-way sync between this folder and GitHub.
# Commits any sets you saved in Live, pulls changes from GitHub, pushes yours.
# Run by hand, or automatically on every save once scripts/install-autosync.sh
# has been run (it sets AUTOSYNC=1).
cd "$(dirname "$0")/.." || exit 1
PROJECT="FM-CrowdControl_V1_1 Project"

notify() {
  [ -n "$AUTOSYNC" ] && osascript -e "display notification \"$1\" with title \"Crowd Control sync\"" >/dev/null 2>&1
  echo "$(date '+%Y-%m-%d %H:%M:%S') $1"
}

if [ -n "$AUTOSYNC" ]; then
  # Live writes a set in several steps; wait until the files stop changing.
  prev=""
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    now=$(ls -l "$PROJECT"/*.als 2>/dev/null | md5 2>/dev/null || ls -l "$PROJECT"/*.als | cksum)
    [ "$now" = "$prev" ] && break
    prev=$now
    sleep 3
  done
fi

git add -- "$PROJECT"/*.als
if ! git diff --cached --quiet; then
  changed=$(git diff --cached --name-only | sed 's#.*/##' | tr '\n' ' ')
  git commit -q -m "Update sets from Live: $changed" || { notify "Commit failed. See the sync log."; exit 1; }
fi
if ! git pull -q --no-rebase --no-edit; then
  notify "Pull failed: a set may have changed both here and on GitHub."
  exit 1
fi
if ! git push -q; then
  notify "Push failed. Check your network or GitHub sign-in."
  exit 1
fi
if [ -n "$changed" ]; then notify "Uploaded $changed"; else echo "$(date '+%Y-%m-%d %H:%M:%S') Already in sync."; fi
