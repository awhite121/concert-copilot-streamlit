#!/bin/bash
set -eu
cd "$(dirname "$0")/standalone"
if ! command -v npm >/dev/null; then
  echo "Install Node.js 24 to run Encore locally."
  exit 1
fi
npm ci
exec npm run dev
