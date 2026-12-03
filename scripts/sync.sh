#!/bin/sh
# Two-way sync between this folder and GitHub.
# Commits any sets you saved in Live, pulls changes from GitHub, pushes yours.
set -e
cd "$(dirname "$0")/.."
git add -- "FM-CrowdControl_V1_1 Project/"*.als
if ! git diff --cached --quiet; then
  git commit -q -m "Update sets from Live"
  echo "Committed your saved sets."
fi
if ! git pull -q --no-rebase --no-edit; then
  echo "Pull failed. If a set was changed both here and on GitHub, keep one copy and run this again."
  exit 1
fi
git push -q
echo "In sync with GitHub."
