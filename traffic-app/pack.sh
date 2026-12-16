#!/usr/bin/env bash
# Builds a folder that runs on Windows without the repository: dist/DACN2-Traffic.zip
set -euo pipefail
cd "$(dirname "$0")"
[ -d node_modules/playwright-core ] || npm ci --no-audit --no-fund
rm -rf dist && mkdir -p dist/DACN2-Traffic/{traffic-app,scripts/lib}
cp -r package.json package-lock.json server.cjs runner.cjs cli.cjs start.cmd start-lan.sh ui node_modules README.md dist/DACN2-Traffic/traffic-app/
cp ../scripts/lib/{traffic-plan,traffic-run,traffic-clients}.cjs dist/DACN2-Traffic/scripts/lib/
cp ../scripts/lan-aliases.sh dist/DACN2-Traffic/scripts/
cd dist && python3 -m zipfile -c DACN2-Traffic.zip DACN2-Traffic
echo "$PWD/DACN2-Traffic.zip"
