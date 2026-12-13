#!/usr/bin/env bash
# Prometheus + Grafana for the DACN2 K3s lab.
#   scripts/monitoring.sh up      create/update namespace dacn2-monitoring and wait until Ready
#   scripts/monitoring.sh open    port-forward Grafana to http://127.0.0.1:3300 (Ctrl+C to stop)
#   scripts/monitoring.sh status  Pods + Prometheus scrape targets
#   scripts/monitoring.sh down    delete the namespace and its ClusterRole/Binding
# Prometheus keeps 15 days (max 1.5 GB) on a volume; `down` deletes it. Grafana is fully provisioned.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
ns=dacn2-monitoring

case "${1:-}" in
  up)
    python3 "$root/monitoring/make-dashboard.py" >/dev/null
    kubectl apply -f - <<<"$(kubectl create namespace "$ns" --dry-run=client -o yaml)" >/dev/null
    kubectl -n "$ns" create configmap prometheus-config --from-file="$root/monitoring/prometheus.yml" \
      --dry-run=client -o yaml | kubectl apply -f - >/dev/null
    kubectl -n "$ns" create configmap grafana-provisioning \
      --from-file="$root/monitoring/grafana-datasources.yaml" --from-file="$root/monitoring/grafana-dashboards.yaml" \
      --dry-run=client -o yaml | kubectl apply -f - >/dev/null
    kubectl -n "$ns" create configmap grafana-dashboards --from-file="$root/monitoring/dacn2-dashboard.json" \
      --dry-run=client -o yaml | kubectl apply -f - >/dev/null
    if ! kubectl -n "$ns" get secret grafana-admin >/dev/null 2>&1; then
      # Random admin password, never printed; read it with the command shown below if needed.
      kubectl -n "$ns" create secret generic grafana-admin \
        --from-literal=password="$(head -c 24 /dev/urandom | base64 | tr -d '/+=')" >/dev/null
    fi
    kubectl apply -f "$root/kubernetes/monitoring.yaml"
    # ConfigMap edits are not hot-reloaded: restart so both Pods read the current files.
    kubectl -n "$ns" rollout restart deployment/prometheus deployment/grafana >/dev/null
    kubectl -n "$ns" rollout status deployment/prometheus --timeout=120s
    kubectl -n "$ns" rollout status deployment/grafana --timeout=180s
    echo "Ready. Open Grafana: scripts/monitoring.sh open"
    echo "Admin password (only needed to edit): kubectl -n $ns get secret grafana-admin -o jsonpath='{.data.password}' | base64 -d"
    ;;
  open)
    echo "Grafana: http://127.0.0.1:3300  (Prometheus: http://127.0.0.1:9090)  Ctrl+C to stop"
    kubectl -n "$ns" port-forward --address 127.0.0.1 svc/prometheus 9090:9090 >/dev/null &
    trap 'kill $! 2>/dev/null' EXIT
    kubectl -n "$ns" port-forward --address 127.0.0.1 svc/grafana 3300:3000
    ;;
  status)
    kubectl -n "$ns" get pods --field-selector=status.phase=Running
    kubectl -n "$ns" exec deploy/prometheus -- wget -qO- http://localhost:9090/api/v1/targets 2>/dev/null |
      python3 -c 'import json,sys; [print(t["labels"]["job"], t["health"], t.get("lastError","")) for t in json.load(sys.stdin)["data"]["activeTargets"]]'
    ;;
  down)
    kubectl delete namespace "$ns" --ignore-not-found
    kubectl delete clusterrolebinding dacn2-prometheus --ignore-not-found
    kubectl delete clusterrole dacn2-prometheus --ignore-not-found
    ;;
  *)
    sed -n '2,7p' "$0"; exit 2 ;;
esac
