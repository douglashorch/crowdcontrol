#!/bin/sh
# Start the bridge against the phone page on Vercel. The key lives in
# .crowd-key (gitignored); the same value is CROWD_KEY on the Vercel project.
cd "$(dirname "$0")/.." || exit 1
[ -f .crowd-key ] || { echo "No .crowd-key file. Create one: openssl rand -hex 20 > .crowd-key"; exit 1; }
CROWD_KEY="$(cat .crowd-key)" RELAY_URL="${RELAY_URL:-https://shapethemusic.vercel.app}" exec node bridge/bridge.js "$@"
