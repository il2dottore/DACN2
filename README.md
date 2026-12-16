# DACN2 — L7 cyber-defense lab

Go HTTPS Gateway, model XGBoost và backend NestJS/PostgreSQL trên K3s. Hệ thống phân loại traffic thành Normal,
Flash_Crowd, Pure_L7_DDoS, Mixed_Traffic, giới hạn/chặn theo từng client và tăng giảm Pod theo request được chuyển tiếp.

**Cách chạy và demo từng bước: [USAGE.md](USAGE.md).**

```bash
scripts/defense-lab.sh up        # PostgreSQL, backend trên K3s, Prometheus, Grafana
scripts/monitoring.sh open       # Grafana: http://127.0.0.1:3300
scripts/defense-lab.sh demo      # Normal → Flash → Mixed → DDoS → hạ nhiệt, khoảng 6 phút
scripts/defense-lab.sh stop      # xoá luật, đưa backend về 1 Pod
```

> Chỉ phát traffic vào lab này. Bộ sinh giới hạn 20 thao tác/giây và 300 giây mỗi kịch bản.

## Model

`models/dacn2-v8-12f` nhận 12 feature theo cửa sổ 5 giây. Định nghĩa: [FEATURE_SPEC](docs/FEATURE_SPEC.md);
độ chính xác và giới hạn: [PROGRESS](docs/PROGRESS.md).

### Kiểm thử bằng traffic mới

```bash
docker compose --env-file .env.team -f compose.team.yaml stop dashboard   # lab cần cổng 5173
node scripts/test-model.cjs --model=models/dacn2-v8-12f --seconds=60 --seed=730003 --profile=hard --python=$HOME/.dacn2-ml/bin/python
docker compose --env-file .env.team -f compose.team.yaml start dashboard
```

`--profile`: `standard` (bot cơ bản), `hard` (bot đi theo hành trình người dùng), `blind` (họ bot không có trong train).
Mỗi lần dùng seed mới. Chấm lại capture đã lưu:

```bash
node scripts/rescore-holdouts.cjs models/dacn2-v8-12f THU_MUC_TRAFFIC THU_MUC_MOI ~/.dacn2-ml/bin/python
```

### Train lại

Cần thư mục training đủ 30 giá trị đo, tách sẵn train/validation/test theo phiên Gateway.

```bash
PY=~/.dacn2-ml/bin/python
$PY scripts/select-features.py THU_MUC_30_COT THU_MUC_12_COT
$PY scripts/train-xgboost.py THU_MUC_12_COT THU_MUC_MODEL_MOI
cp THU_MUC_12_COT/*-groups.jsonl THU_MUC_MODEL_MOI/
$PY scripts/report-xgboost.py THU_MUC_MODEL_MOI
```

Markov chỉ học từ Normal của tập train. Không dùng lại tập test đã xem để chỉnh model.

## Bản đồ code

```text
dashboard/    Giao diện React và bộ nối log
gateway/      Go: HTTPS, reverse proxy, JA4/HTTP2, telemetry, tường lửa
backend/      NestJS: API môn học và đăng ký
scripts/      Thu dữ liệu, train, điều khiển phòng thủ, demo
models/       Model và báo cáo đánh giá
kubernetes/   Manifest K3s
monitoring/   Dashboard Grafana
traffic-app/  Ứng dụng phát traffic
docs/         Đặc tả, kiến trúc, triển khai
```

## Tài liệu

- [Master plan](DACN2_PROJECT_MASTER_PLAN.md), [tracker](tasks/current.md), [ràng buộc chất lượng](CONSTRAINTS.md)
- [Kiến trúc](docs/ARCHITECTURE.md), [hợp đồng API](docs/API_CONTRACT.md), [triển khai và phục hồi](docs/DEPLOYMENT.md)
- [Backend](backend/README.md), [dashboard](dashboard/README.md), [traffic-app](traffic-app/README.md)

Đây là demo lab. Chưa triển khai production và chưa kiểm chứng với người dùng thật.
