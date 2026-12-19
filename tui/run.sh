#!/bin/sh
# Runs the TUI, rebuilding it first when its code or the web app's (which it bundles) changed since the last build.
#   ./run.sh [route]     e.g. ./run.sh /consumptions
# Data: $SHIT_TRACKER_HOME (default ~/.local/share/shit-tracker). Server: $SHIT_TRACKER_SERVER (default production).
set -e
export SHIT_TRACKER_CWD="${SHIT_TRACKER_CWD:-$PWD}" # files (exports, labels) go where it was started
cd "$(dirname "$0")"
[ -d node_modules ] || npm install --silent
[ -d ../app/node_modules ] || (cd ../app && npm install --silent)
if [ ! -f dist/main.mjs ] || [ -n "$(find src ../app/src vite.config.js -newer dist/main.mjs -type f | head -1)" ]; then
  echo 'Building…' >&2
  npm run build --silent >&2
fi
exec node dist/main.mjs "$@"
