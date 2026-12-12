#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
: "${CHROMIUM_PATH:?Specify a Chromium or Playwright Chromium Headless Shell executable}"
samples=$(mktemp)
trap 'rm -f "$samples"' EXIT
npm run test
node --experimental-strip-types --test tests/wet-path.test.mjs
python3 tools/check_assets.py
node --experimental-strip-types tools/sample_wet_paths.mjs > "$samples"
blender -b --python-exit-code 2 -P tools/check_wet_mesh.py -- "$samples"
npm run build
node tests/rotor-browser.mjs
