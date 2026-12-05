#!/usr/bin/env bash
# Runs the mockup checks in headless Chromium.
# Needs Playwright with Chromium:  npm i -D playwright && npx playwright install chromium
# Set PW to the playwright package directory if it is not found automatically.
# REDUCED=1 runs the first three scripts with the system's "reduce motion" setting on.
set -euo pipefail
cd "$(dirname "$0")"
if [ -z "${PW:-}" ]; then
  PW=$(find "$HOME/.npm/_npx" "$HOME/node_modules" ./node_modules -maxdepth 6 -type d -name playwright -path "*/node_modules/*" 2>/dev/null | head -1 || true)
fi
if [ -z "$PW" ]; then
  echo "Playwright not found. Set PW=/path/to/node_modules/playwright" >&2
  exit 1
fi
export PW
status=0
for f in verify-controls.js verify-layout.js verify-settings.js verify-motion.js; do
  echo "== $f"
  node "$f" || status=1
done
exit $status
