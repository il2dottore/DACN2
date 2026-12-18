#!/usr/bin/env bash
# Run once after dacn2-client boots: adds the IP aliases (asks for sudo) and checks what a demo needs.
# Start dacn2-target first. The GUI itself is started by the Windows app.
set -euo pipefail
cd "$(dirname "$0")"
VM="${DACN2_VM:-dacn2-target@192.168.145.10}"
fail() { echo "LOI: $*" >&2; exit 1; }
command -v node >/dev/null || fail "Thieu Node.js 22+."
command -v google-chrome >/dev/null || fail "Thieu Google Chrome."
[ -d traffic-app/node_modules/playwright-core ] || fail "Thieu thu vien: npm --prefix traffic-app ci"
[[ "$(scripts/lan-aliases.sh status)" == *": 100 of 100 aliases"* ]] || sudo scripts/lan-aliases.sh up
# The lab key only runs the lab session, so test the login without running anything (-N): timeout means it logged in.
code=0; timeout 6 ssh -o BatchMode=yes -o ConnectTimeout=4 -N "$VM" >/dev/null 2>&1 || code=$?
[ "$code" = 124 ] || fail "Khong dang nhap duoc $VM bang khoa SSH. May lab da bat chua?"
echo "dacn2-client SAN SANG. Tren Windows: nhap dup start.cmd."
