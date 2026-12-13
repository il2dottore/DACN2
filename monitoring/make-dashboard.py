"""Writes monitoring/dacn2-dashboard.json. Edit this file, then run scripts/monitoring.sh up.

Colours are the dark steps of a colour-blind-checked palette; each entity keeps one colour.
"""
import json
from pathlib import Path

BLUE, ORANGE, AQUA, YELLOW, MAGENTA, VIOLET, GRAY = (
    "#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#9887ef", "#8e8e8e")
SOURCE = {"type": "prometheus", "uid": "prometheus"}
STATES = [("Normal", "Bình thường", AQUA), ("Flash_Crowd", "Flash Crowd", BLUE), ("Mixed_Traffic", "Mixed (lẫn bot)", YELLOW),
          ("Pure_L7_DDoS", "DDoS L7", MAGENTA), ("idle", "Nhàn rỗi", "#5c5c5c"),
          ("unclassified", "Thiếu dữ liệu để phân loại", ORANGE), ("unknown", "AI không có dữ liệu", "#3a3a3a")]
STATE_EXPR = " + ".join(f'{i} * sum(dacn2_ai_state{{state="{name}"}})' for i, (name, _, _) in enumerate(STATES, 1))
# cAdvisor drops `sum` of counters across Pods that come and go, so always rate first.
POD = '{namespace="dacn2-app",container="backend"}'
panels, y, ident = [], 0, 0


def row(title):
    global y, ident
    ident += 1
    panels.append({"id": ident, "type": "row", "title": title, "collapsed": False, "panels": [],
                   "gridPos": {"x": 0, "y": y, "w": 24, "h": 1}})
    y += 1


def line(*items):
    """One dashboard line: each item is (width, height, panel)."""
    global y, ident
    x = 0
    for width, height, panel in items:
        ident += 1
        panels.append({"id": ident, "datasource": SOURCE, "gridPos": {"x": x, "y": y, "w": width, "h": height}, **panel})
        x += width
    y += max(height for _, height, _ in items)


def targets(series):
    return [{"refId": chr(65 + i), "datasource": SOURCE, "expr": s[0], "legendFormat": s[1]} for i, s in enumerate(series)]


def overrides(series):
    return [{"matcher": {"id": "byName", "options": s[1]},
             "properties": [{"id": "color", "value": {"mode": "fixed", "fixedColor": s[2]}}]} for s in series if len(s) > 2]


def stat(title, text, series, unit="short", color=None, mappings=None, steps=None, decimals=None, no_value="Chưa có phiên chạy"):
    defaults = {"unit": unit, "noValue": no_value, "mappings": mappings or [],
                "color": {"mode": "thresholds"} if steps or mappings else {"mode": "fixed", "fixedColor": color or "text"},
                "thresholds": {"mode": "absolute", "steps": steps or [{"color": "text", "value": None}]}}
    if decimals is not None:
        defaults["decimals"] = decimals
    return {"type": "stat", "title": title, "description": text, "targets": targets(series),
            "fieldConfig": {"defaults": defaults, "overrides": overrides(series)},
            "options": {"colorMode": "background" if mappings else "value", "graphMode": "none", "justifyMode": "center",
                        "textMode": "value_and_name" if len(series) > 1 else "value",
                        "reduceOptions": {"calcs": ["lastNotNull"], "fields": "", "values": False}}}


def chart(title, text, series, unit="short", stacked=False, step=False, minimum=0, maximum=None, calcs=("max",), decimals=None):
    custom = {"drawStyle": "line", "lineWidth": 2, "fillOpacity": 55 if stacked else 0, "showPoints": "never",
              "lineInterpolation": "stepAfter" if step else "linear", "spanNulls": 15000,
              "stacking": {"mode": "normal" if stacked else "none", "group": "A"}}
    defaults = {"unit": unit, "min": minimum, "custom": custom, "color": {"mode": "palette-classic-by-name"}, "noValue": "Chưa có dữ liệu"}
    if maximum is not None:
        defaults["max"] = maximum
    if decimals is not None:
        defaults["decimals"] = decimals
    return {"type": "timeseries", "title": title, "description": text, "targets": targets(series),
            "fieldConfig": {"defaults": defaults, "overrides": overrides(series)},
            "options": {"legend": {"displayMode": "list", "placement": "bottom", "showLegend": True, "calcs": list(calcs)},
                        "tooltip": {"mode": "multi", "sort": "none"}}}


def ratio(part, whole):
    return f"({part}) / clamp_min({whole}, 1e-9)"


state_map = [{"type": "value", "options": {str(i): {"text": text, "color": color, "index": i}
                                           for i, (_, text, color) in enumerate(STATES, 1)}}]
REFUSED = 'sum(increase(dacn2_gateway_requests_total{outcome=~"limited|blocked"}[$__range]))'
ALL = "sum(increase(dacn2_gateway_requests_total[$__range]))"


def quantile(q, name):
    return f"histogram_quantile({q}, sum by (le) (rate(dacn2_{name}_latency_seconds_bucket[30s])))"


row("Tổng quan")
line(
    (5, 4, stat("Trạng thái traffic", "Nhãn model v6-client cho cửa sổ 5 giây gần nhất.", [(STATE_EXPR, "")], mappings=state_map)),
    (4, 4, stat("Pod backend sẵn sàng", "Số Pod Ready trong Deployment dacn2-app/backend (1–5).", [('dacn2_backend_replicas{kind="ready"}', "")], color=BLUE)),
    (5, 4, stat("Luật tường lửa đang áp", "Số client đang bị giới hạn 1 req/s hoặc bị chặn.",
                [('dacn2_firewall_rules{action="limit"}', "Giới hạn", YELLOW), ('dacn2_firewall_rules{action="block"}', "Chặn", MAGENTA)])),
    (3, 4, stat("Bị từ chối", "Tỷ lệ request bị tường lửa trả 429 trong khoảng thời gian đang xem.", [(ratio(REFUSED, ALL), "")], "percentunit", MAGENTA, decimals=1)),
    (4, 4, stat("Độ trễ p95", "Request được chuyển tới backend, đo đầu-cuối tại Gateway (30 giây gần nhất).", [(quantile(.95, "gateway"), "")], "s", BLUE)),
    (3, 4, stat("Bộ điều khiển", "Prometheus có đọc được defense-controller hay không. Ngừng là bình thường khi không có phiên demo.",
                [('up{job="dacn2-controller"}', "")],
                mappings=[{"type": "value", "options": {"1": {"text": "Đang chạy", "color": AQUA}, "0": {"text": "Đã dừng", "color": "#5c5c5c"}}}])),
)
line((24, 4, {
    "type": "state-timeline", "title": "Diễn biến trạng thái traffic theo AI", "description": "Nhãn AI tại từng thời điểm.",
    "targets": targets([(STATE_EXPR, "Trạng thái")]),
    "fieldConfig": {"defaults": {"mappings": state_map, "color": {"mode": "palette-classic"}, "custom": {"lineWidth": 0, "fillOpacity": 85, "spanNulls": False}}, "overrides": []},
    "options": {"mergeValues": True, "showValue": "auto", "rowHeight": .85, "legend": {"displayMode": "list", "placement": "bottom", "showLegend": True}}}))

row("Traffic tại Gateway")
OUT = [("admitted", "Chuyển tới backend", BLUE), ("limited", "Bị giới hạn", YELLOW), ("blocked", "Bị chặn", MAGENTA),
       ("local", "Gateway tự trả (file tĩnh)", VIOLET), ("error", "Lỗi", ORANGE)]
line(
    (12, 8, chart("Request mỗi giây theo kết quả", "Trung bình trượt 10 giây, cùng số liệu controller dùng để scale.",
                  [(f'dacn2_traffic_rps{{kind="{k}"}}', name, color) for k, name, color in OUT], "reqps", stacked=True, decimals=1)),
    (12, 8, chart("Độ trễ request được chuyển", "Đầu-cuối tại Gateway; đường backend là phần thời gian chờ Pod.",
                  [(quantile(.5, "gateway"), "p50 Gateway", AQUA), (quantile(.95, "gateway"), "p95 Gateway", BLUE),
                   (quantile(.99, "gateway"), "p99 Gateway", YELLOW), (quantile(.95, "upstream"), "p95 backend", MAGENTA)], "s")),
)
line(
    (12, 7, chart("Request theo route", "Route đã chuẩn hoá, không chứa ID hay query.", [("sum by (route) (rate(dacn2_gateway_route_requests_total[30s]))", "{{route}}")], "reqps", decimals=1)),
    (12, 7, chart("Request theo mã trả về", "4xx gồm 429 của tường lửa và 409 khi đăng ký trùng.",
                  [(f'sum(rate(dacn2_gateway_route_requests_total{{status="{s}"}}[30s]))', s, c) for s, c in (("2xx", BLUE), ("4xx", YELLOW), ("5xx", MAGENTA))], "reqps", decimals=1)),
)

row("Phân loại bằng AI (model v6-client)")
line(
    (10, 8, chart("Xác suất từng lớp", "Đầu ra của model cho mỗi cửa sổ.", [(f'dacn2_ai_probability{{class="{n}"}}', t, c) for n, t, c in STATES[:4]], "percentunit", maximum=1, step=True, calcs=())),
    (6, 8, {"type": "bargauge", "title": "Số cửa sổ theo nhãn", "description": "Trong khoảng thời gian đang xem.",
            "targets": [{**t, "instant": True} for t in targets([(f'round(sum(increase(dacn2_ai_windows_total{{label="{n}"}}[$__range])))', t, c) for n, t, c in STATES[:4]])],
            "fieldConfig": {"defaults": {"min": 0, "noValue": "0"}, "overrides": overrides([(None, t, c) for _, t, c in STATES[:4]])},
            "options": {"orientation": "horizontal", "displayMode": "basic", "valueMode": "text", "reduceOptions": {"calcs": ["lastNotNull"], "fields": "", "values": False}}}),
    (4, 8, stat("Thời gian suy luận", "Một lần gọi model cho một cửa sổ. Mục tiêu tham chiếu: dưới 10 ms.", [("dacn2_ai_inference_seconds", "")], "s", AQUA)),
    (4, 8, stat("Trễ quyết định", "Từ lúc cửa sổ 5 giây kết thúc đến khi có nhãn. Chưa gồm 5 giây gom cửa sổ.", [("dacn2_ai_decision_lag_seconds", "")], "s", AQUA)),
)

row("Tường lửa theo client")
line(
    (8, 8, chart("Client hoạt động và client có dấu hiệu bot", "Dấu hiệu tính riêng từng client, không lấy từ nhãn cửa sổ. Địa chỉ cụ thể nằm trong decisions.jsonl.",
                 [('dacn2_clients{kind="active"}', "Đang hoạt động", BLUE), ('dacn2_clients{kind="flagged"}', "Có dấu hiệu bot", MAGENTA),
                  ("dacn2_crowd_flagged_clients", "Chặn do nhiều IP cùng kiểu", YELLOW)], step=True, decimals=0)),
    (8, 8, chart("Số luật đang áp", "Giới hạn: 1 req/s trong 30 giây. Chặn: 60 giây, chỉ khi AI báo tấn công.",
                 [('dacn2_firewall_rules{action="limit"}', "Giới hạn", YELLOW), ('dacn2_firewall_rules{action="block"}', "Chặn", MAGENTA)], step=True, decimals=0)),
    (8, 8, {"type": "bargauge", "title": "Hoạt động trong khoảng đang xem", "description": "Số lần client bị áp luật mới, và số lượt client-cửa sổ có từng loại dấu hiệu.",
            "targets": [{**t, "instant": True} for t in targets([
                ('round(sum(increase(dacn2_firewall_actions_total{action="limit"}[$__range])))', "Lần áp giới hạn"),
                ('round(sum(increase(dacn2_firewall_actions_total{action="block"}[$__range])))', "Lần chặn"),
                ('round(sum(increase(dacn2_firewall_evidence_total{reason="steady_no_rest"}[$__range])))', "Dấu hiệu: nhịp đều, không nghỉ"),
                ('round(sum(increase(dacn2_firewall_evidence_total{reason="fresh_queries"}[$__range])))', "Dấu hiệu: query luôn mới")])],
            "fieldConfig": {"defaults": {"min": 0, "noValue": "0", "color": {"mode": "fixed", "fixedColor": BLUE}}, "overrides": []},
            "options": {"orientation": "horizontal", "displayMode": "basic", "valueMode": "text", "reduceOptions": {"calcs": ["lastNotNull"], "fields": "", "values": False}}}),
)

row("Auto-scale in/out")
line(
    (10, 8, chart("Số Pod backend", "Cần = ceil(request được chuyển / C). Tăng ngay; giảm sau 60 giây tải thấp.",
                  [("dacn2_backend_replicas_wanted", "Cần theo tải", YELLOW), ('dacn2_backend_replicas{kind="desired"}', "Đã yêu cầu", MAGENTA),
                   ('dacn2_backend_replicas{kind="ready"}', "Sẵn sàng", BLUE)], step=True, maximum=6, decimals=0)),
    (8, 8, chart("Tải được chuyển so với ngân sách", "Ngân sách = C × số Pod sẵn sàng. C là ngân sách demo do người vận hành đặt, không phải sức chịu tải thật của Pod.",
                 [('dacn2_traffic_rps{kind="admitted"}', "Tải được chuyển", BLUE), ('dacn2_capacity_rps_per_pod * scalar(dacn2_backend_replicas{kind="ready"})', "Ngân sách", YELLOW)], "reqps", decimals=1)),
    (3, 8, stat("Pod mới Ready", "Lần tăng gần nhất: từ lệnh scale đến khi đủ Pod Ready.", [("dacn2_scale_up_ready_seconds", "")], "s", BLUE, no_value="Chưa tăng")),
    (3, 8, stat("Số lần đổi Pod", "Trong khoảng thời gian đang xem.", [(f'round(sum(increase(dacn2_scale_events_total{{direction="{d}"}}[$__range])))', n, c) for d, n, c in (("up", "Tăng", BLUE), ("down", "Giảm", AQUA))])),
)

row("Tài nguyên hệ thống")
line(
    (8, 7, chart("CPU mỗi Pod backend", "Giới hạn 200m, tức 0,2 lõi.", [(f"sum by (pod) (rate(container_cpu_usage_seconds_total{POD}[30s]))", "{{pod}}")], "short", decimals=3)),
    (8, 7, chart("RAM mỗi Pod backend", "Giới hạn 256 MiB.", [(f"sum by (pod) (container_memory_working_set_bytes{POD})", "{{pod}}")], "bytes")),
    (8, 7, chart("Pod bị nghẽn CPU", "Tỷ lệ chu kỳ CPU bị hệ thống bóp vì chạm giới hạn.",
                 [(f"sum by (pod) (rate(container_cpu_cfs_throttled_periods_total{POD}[1m])) / clamp_min(sum by (pod) (rate(container_cpu_cfs_periods_total{POD}[1m])), 1e-9)", "{{pod}}")], "percentunit", maximum=1)),
)
DISK = '{id="/",device=~"/dev/(mapper/ubuntu.*|sda.*|nvme.*)"}'
line(
    (8, 7, chart("Toàn máy: CPU, RAM, đĩa", "K3s đuổi Pod khi đĩa gần đầy, nên cần theo dõi đường Đĩa.",
                 [('rate(container_cpu_usage_seconds_total{id="/"}[30s]) / scalar(machine_cpu_cores)', "CPU", BLUE),
                  ('container_memory_working_set_bytes{id="/"} / scalar(machine_memory_bytes)', "RAM", YELLOW),
                  (f"max(container_fs_usage_bytes{DISK} / container_fs_limit_bytes{DISK} and container_fs_limit_bytes{DISK} > 1e10)", "Đĩa", MAGENTA)], "percentunit", maximum=1)),
    (8, 7, chart("CPU của Gateway và bộ điều khiển", "Số lõi đang dùng.", [(f'rate(dacn2_process_cpu_seconds_total{{process="{p}"}}[30s])', n, c) for p, n, c in (("gateway", "Gateway", BLUE), ("controller", "Bộ điều khiển", YELLOW))], decimals=3)),
    (8, 7, chart("RAM của Gateway và bộ điều khiển", "Bộ nhớ thường trú.", [(f'dacn2_process_resident_bytes{{process="{p}"}}', n, c) for p, n, c in (("gateway", "Gateway", BLUE), ("controller", "Bộ điều khiển", YELLOW))], "bytes")),
)

row("Sức khoẻ của chính hệ thống phòng thủ")
line(
    (12, 6, chart("Lỗi bộ điều khiển", "Số lỗi trong 1 phút. Khi Kubernetes lỗi, số Pod được giữ nguyên.",
                  [(f'increase(dacn2_controller_errors_total{{component="{c}"}}[1m])', n, color) for c, n, color in (("gateway", "Gateway API", BLUE), ("kubernetes", "Kubernetes API", YELLOW), ("inference", "Đọc cửa sổ/suy luận", MAGENTA))], decimals=0)),
    (6, 6, chart("Cửa sổ không phân loại được", "Số cửa sổ bị bỏ qua mỗi phút.",
                 [(f'increase(dacn2_ai_windows_skipped_total{{reason="{r}"}}[1m])', n, c) for r, n, c in (("too_few_requests", "Quá ít request", BLUE), ("incomplete_capture", "Thiếu dữ liệu TLS/H2", MAGENTA))], decimals=0)),
    (6, 6, stat("Gateway đang tự bảo vệ", "Bật khi bộ điều khiển im lặng quá 15 giây: mỗi IP tối đa 20 req/s, không chặn ai.", [("dacn2_firewall_fallback_active", "")],
                mappings=[{"type": "value", "options": {"0": {"text": "Không cần", "color": AQUA}, "1": {"text": "Đang bật", "color": YELLOW}}}])),
)

dashboard = {"uid": "dacn2-lab", "title": "DACN2 — Phân loại traffic, tường lửa và auto-scale", "schemaVersion": 41, "editable": False,
             "refresh": "5s", "time": {"from": "now-15m", "to": "now"}, "timezone": "browser", "tags": ["dacn2"], "graphTooltip": 1,
             "annotations": {"list": [{"name": "Tăng/giảm Pod", "datasource": SOURCE, "enable": True, "iconColor": GRAY, "titleFormat": "Đổi số Pod ({{direction}})",
                                       "expr": "increase(dacn2_scale_events_total[10s]) > 0", "step": "5s"}]},
             "panels": panels}
output = Path(__file__).with_name("dacn2-dashboard.json")
output.write_text(json.dumps(dashboard, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
print(f"{output}: {len(panels)} panels")
