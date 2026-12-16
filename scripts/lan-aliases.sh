#!/usr/bin/env bash
# Extra source addresses for traffic-app on the lab LAN client (dacn2-client): 192.168.145.28-127 on its NIC.
# The VMware NAT network is one subnet, so the Gateway sees each alias as a distinct real client IP.
#   sudo scripts/lan-aliases.sh up|down|status [INTERFACE]
set -euo pipefail
first=28; last=127            # same pool as scripts/dashboard-live.cjs --lan-ip
cmd="${1:-status}"
# Output is captured before it is searched: a reader that exits early would SIGPIPE `ip` under pipefail.
dev="${2:-$(ip -4 route show default | awk '!d {print $5; d=1}')}"
own=$(ip -4 -o addr show dev "$dev" scope global | awk '!d {split($4,a,"/"); print a[1]; d=1}')
prefix="${own%.*}."
[ "$prefix" = "192.168.145." ] || { echo "Interface $dev is on ${own:-no address}, not 192.168.145.0/24; refusing." >&2; exit 1; }
present() { ip -4 -o addr show dev "$dev" | awk '{split($4,a,"/"); print a[1]}'; }
case "$cmd" in
  up)
    have=" $(present | tr '\n' ' ') "
    for i in $(seq "$first" "$last"); do
      [[ "$have" == *" ${prefix}$i "* ]] || ip addr add "${prefix}$i/24" dev "$dev"
    done ;;
  down)
    have=" $(present | tr '\n' ' ') "
    for i in $(seq "$first" "$last"); do
      [[ "$have" != *" ${prefix}$i "* ]] || ip addr del "${prefix}$i/24" dev "$dev"
    done ;;
  status) ;;
  *) sed -n '2,5p' "$0"; exit 2 ;;
esac
have=" $(present | tr '\n' ' ') "
count=0
for i in $(seq "$first" "$last"); do [[ "$have" != *" ${prefix}$i "* ]] || count=$((count+1)); done
echo "$dev: $count of $((last-first+1)) aliases (own address $own)"
