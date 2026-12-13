#!/usr/bin/env bash
# Auto-scale + firewall + Grafana lab on this machine's K3s.
#   scripts/defense-lab.sh up      database, backend Pods, Prometheus/Grafana
#   scripts/defense-lab.sh demo    full measured demo: node scripts/defense-demo.cjs [options]
#   scripts/defense-lab.sh start   live session only, for driving traffic by hand (Ctrl+C stops it)
#   scripts/defense-lab.sh host    live session + Grafana for traffic-app on another machine (its start.cmd runs this over SSH)
#   scripts/defense-lab.sh status  health of every part
#   scripts/defense-lab.sh stop    stop a live session: rules cleared, backend back to 1 Pod
# Data, dashboards and Pods are kept by `stop`.
set -euo pipefail
cd "$(dirname "$0")/.."
compose=(docker compose --env-file .env.team -f compose.team.yaml)

case "${1:-}" in
  up)
    "${compose[@]}" up -d --wait --no-recreate postgres
    [ -f backend/dist/main.js ] || npm --prefix backend run build
    kubectl apply -f kubernetes/app.yaml
    # Passed on stdin, so the password never appears in a process list.
    sed -n 's/^TEAM_APP_PASSWORD=/DB_PASSWORD=/p' .env.team |
      kubectl create secret generic backend-db -n dacn2-app --from-env-file=/dev/stdin --dry-run=client -o yaml |
      kubectl apply -f - >/dev/null
    kubectl -n dacn2-app rollout restart deployment/backend >/dev/null
    kubectl -n dacn2-app rollout status deployment/db-bridge --timeout=120s
    kubectl -n dacn2-app rollout status deployment/backend --timeout=180s
    scripts/monitoring.sh up
    ;;
  demo) shift; exec node scripts/defense-demo.cjs "$@" ;;
  start) shift; exec node scripts/dashboard-live.cjs --team-db --test-db --traffic-lab --no-browser --k8s --capacity="${CAPACITY:-2}" "$@" ;;
  host)
    shift
    kubectl -n dacn2-monitoring port-forward --address 127.0.0.1 svc/grafana 3300:3000 >/dev/null 2>&1 &
    trap 'kill $! 2>/dev/null' EXIT
    node scripts/dashboard-live.cjs --team-db --test-db --traffic-lab --no-browser --k8s --traffic-relay --capacity="${CAPACITY:-3}" "$@"
    ;;
  stop) exec node scripts/dashboard-live.cjs stop --team-db --test-db ;;
  status)
    "${compose[@]}" ps postgres
    kubectl -n dacn2-app get deployment,networkpolicy
    kubectl -n dacn2-app get pods --field-selector=status.phase=Running
    scripts/monitoring.sh status
    ;;
  *) sed -n '2,9p' "$0"; exit 2 ;;
esac
