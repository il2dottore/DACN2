#!/usr/bin/env bash
# Starts the lab session on the lab VM and the traffic GUI on this LAN client (dacn2-client).
# Source IPs are real aliases 192.168.145.28-127 on this machine's NIC; the Gateway listens on the VM's LAN address.
#   ./start-lan.sh            GUI at http://THIS_MACHINE_LAB_IP:7070, opened from the Windows browser
#   ./start-lan.sh cli all --seconds=60 --seed=11      headless: see cli.cjs
# Ctrl+C ends the run and the lab session (backend back to 1 Pod). Needs key login to the VM: ssh-copy-id.
set -euo pipefail
cd "$(dirname "$0")"
VM="${DACN2_VM:-dacn2-target@192.168.145.10}"
LAN_IP="${VM#*@}"
command -v node >/dev/null || { echo "Thiếu Node.js 22+: sudo apt install nodejs" >&2; exit 1; }
[ -d node_modules/playwright-core ] || npm ci --no-audit --no-fund
aliases="$(dirname "$PWD")/scripts/lan-aliases.sh"
[[ "$("$aliases" status)" == *": 100 of 100 aliases"* ]] || sudo "$aliases" up

# The pipe from sleep keeps the SSH pty open; killing ssh hangs the remote session up, which cleans it.
sleep infinity | ssh -tt -o ServerAliveInterval=15 -o ExitOnForwardFailure=yes \
  -L 18447:127.0.0.1:18447 "$VM" \
  bash DACN2/scripts/defense-lab.sh host "--lan-ip=$LAN_IP" > /tmp/dacn2-lab-session.log 2>&1 &
lab=$!
trap 'kill $lab 2>/dev/null; pkill -P $$ sleep 2>/dev/null || true; wait 2>/dev/null || true' EXIT
echo -n "Đang mở phiên lab (khoảng 30-60 giây)"
for _ in $(seq 120); do
  curl -fs -H 'X-DACN2-Relay: 1' http://127.0.0.1:18447/session >/dev/null 2>&1 && break
  kill -0 $lab 2>/dev/null || { echo; tail -n 20 /tmp/dacn2-lab-session.log; exit 1; }
  echo -n .; sleep 2
done
echo " xong"
if [ "${1:-}" = cli ]; then shift; node cli.cjs "$@"; else
  own="$(ip -4 route get "$LAN_IP" | awk '{for (i = 1; i < NF; i++) if ($i == "src") print $(i + 1)}')"
  node server.cjs --no-open "--host=$own" "--lab=$LAN_IP"
fi
