#!/usr/bin/env bash
# Run once after dacn2-target boots: database, backend Pods, Prometheus and Grafana.
# The lab session itself is opened by the Windows app at demo time.
set -euo pipefail
cd "$(dirname "$0")"
scripts/defense-lab.sh up
scripts/defense-lab.sh status
echo
echo "dacn2-target SAN SANG. Tiep theo: chay start-client.sh tren dacn2-client."
