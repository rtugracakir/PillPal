#!/usr/bin/env bash
# Builds the server-less version into ./out (GitHub Pages / Android app).
# API routes can't be exported statically; their logic runs in the browser instead.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp="$(mktemp -d)"
mv app/api "$tmp/api"
trap 'mv "$tmp/api" app/api' EXIT
STATIC_EXPORT=1 npx next build
touch out/.nojekyll
