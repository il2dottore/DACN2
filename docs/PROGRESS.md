# DACN2 — checkpoint tiếp tục dự án

## 2026-12-16 — dacn2-v8-12f là model chính thức

- Người dùng quyết định. Gộp `feature/model-12f` vào `main` (cục bộ, chưa push). `models/dacn2-v6-client` giữ để quay lại.

## 2026-12-16 — Đo lại dacn2-v8-12f trên 12 phiên mới

- Seed 790001–790004 standard, 790011–790014 hard, 790021–790024 blind; 575 cửa sổ. v8-12f: accuracy 95,65%,
  recall 92,36%, FPR 0,70%, Mixed 84,03%. v6-client cùng capture: 94,61% / 89,93% / 0,70% / 79,86%.
- Gộp với đợt 78xxxx (24 phiên, 1.151 cửa sổ): v8-12f 93,92% / 91,67% / 1,74% / 83,68%;
  v6-client 93,40% / 89,76% / 1,39% / 79,51%.
- Chỉ là lab cùng bộ sinh; không đổi kết luận "trượt ngưỡng FPR" của đợt trước. Evidence: `.local-backups/f12/remeasure/`.

## 2026-12-16 — Chuyển demo sang dacn2-v8-12f (quyết định của người dùng)

- Người dùng chấp nhận model 12 feature dù trượt ngưỡng FPR đặt trước (2,78% so với 2%; v6-client 2,08%).
- Đổi model mặc định trong `scripts/dashboard-live.cjs`; danh mục feature trên dashboard theo 12 đầu vào mới.
- Quay lại: đổi `modelDir` về `models/dacn2-v6-client`.
- Demo 4 kịch bản `--profile=hard --seed=781001` (model a863a4de50c6): người bị từ chối 0/972, bot bị bắt Mixed 1/1
  và DDoS 4/4, Pod lên 2 rồi về 1. Một lượt; Flash_Crowd có 1 cửa sổ bị gọi là Mixed.
- Test dashboard 7/7, build, lint, Python 39/39. `dashboard/e2e-live` đã sửa chữ cho khớp nhưng chưa chạy.

## 2026-12-16 — Model 12 feature (dacn2-v8-12f): chưa đạt một ngưỡng, giữ v6-client

- Nhánh `feature/model-12f`, kế hoạch `docs/superpowers/plans/2026-12-16-12-features.md`. 12 feature chọn từ 30,
  không phải 12 feature gốc (bộ gốc trên cùng corpus: holdout 74,9%, FPR 15,0%).
- Chấm lại 57 capture cũ: accuracy 88,8% (v6 89,7%), recall 82,3% (83,5%), FPR 1,0% (0,9%).
- 12 phiên mới, seed 780001–780004 standard, 780011–780014 hard, 780021–780024 blind; 576 cửa sổ, chấm một lần:

  | | v6-client | v8-12f | Ngưỡng đặt trước | |
  |---|---|---|---|---|
  | accuracy | 92,19% | 92,19% | thấp hơn không quá 2 điểm | đạt |
  | recall tấn công | 89,58% | 90,97% | thấp hơn không quá 3 điểm | đạt |
  | FPR hợp lệ (288 cửa sổ) | 2,08% (6) | 2,78% (8) | không quá 2% | **trượt** |
  | recall blind | 83,33% | 85,42% | thấp hơn không quá 10 điểm | đạt |

- Theo kế hoạch: không đổi model demo, không làm Task 5. Ngưỡng FPR là ngưỡng tuyệt đối, v6-client cũng không đạt
  trên bộ này; không sửa ngưỡng sau khi đã xem kết quả.
- Evidence: `.local-backups/f12/`.

## 2026-12-15 — Phát traffic từ dacn2-client bằng IP thật (mạng NAT 192.168.145.0/24)

- Thay đổi: Gateway thêm listener thứ hai `DACN2_LAB_LAN_ADDR` (chỉ `k3s-lab`, một IPv4 riêng cụ thể, không wildcard; có test). `dashboard-live.cjs --lan-ip=IP` bật nó và báo
  `lan` trong `/session`. `traffic-app/runner.cjs` ở chế độ trực tiếp: mỗi client bind một alias (`scripts/lan-aliases.sh`, 192.168.145.28–127) rồi nối thẳng tới Gateway;
  `sourceAddress(options, i, pool)` cho địa chỉ khác nhau theo seed. `start-lan.sh` và `cli.cjs` để chạy trên Linux.
- Đã làm trên dacn2-client (Ubuntu 26.04, 2 CPU, 1,7 GB RAM): cài Node 22.22.1, Chrome 159, giải gói tại `~/DACN2-Traffic`, thêm 100 alias vào ens33 (không bền sau khởi động lại).
- Bằng chứng: phiên `host --lan-ip` mở được, Gateway nghe 192.168.145.10:18444 và 127.0.0.1:18444. Từ dacn2-client, `curl --interface` ở .31/.77/.120 trả 200 và
  `events.jsonl` ghi `client_ip` đúng ba địa chỉ đó (VMware NAT không đổi địa chỉ nguồn trong cùng subnet). Gateway test, 73 test script, 4 test traffic-app đạt.
- Khóa SSH dacn2-client -> máy lab đã cài theo yêu cầu người dùng, giới hạn: `from=192.168.145.20`, chỉ forward 18447/5173/3300, lệnh cố định `defense-lab.sh host --lan-ip=192.168.145.10`.
- Chạy `start-lan.sh cli all --seconds=60 --seed=21` trên dacn2-client, một lượt mỗi kịch bản: Normal 193 request/0 bị từ chối/1 Pod; Flash 577/0/2 Pod; Mixed 890 request, bot 2/2 bị chặn
  (bot đầu sau 11,5 giây), người 0 bị từ chối, 5 Pod; DDoS 706 request, bot 3/3 bị chặn (10,5 giây), 5 Pod. 0 request lỗi; phiên tự dọn, backend về 1 Pod. Chrome chấp nhận chứng chỉ khi dùng IP 192.168.145.10.
- Sửa `start-lan.sh`: kiểm tra alias không còn kích hoạt sudo oan (SIGPIPE với pipefail).
- **Chưa làm:** GUI qua hai tunnel từ Windows; nhiều seed trên IP thật, nên chưa có số liệu độ chính xác model mới.
- RAM 1,7 GB của dacn2-client: bộ sinh Chrome có phanh 1 GB trống trong `generate-traffic.cjs` nhưng `runner.cjs` không có; theo dõi khi chạy 4 client Chrome.

## 2026-12-13 — Gộp vào main, USAGE.md, đo đối chứng tấn công phân tán

- Nhánh `feature/defense-autoscale-monitoring` đã gộp vào `main` trên máy (chưa push). Hướng dẫn chạy và demo: `USAGE.md`.
- Đối chứng cùng seed 5001, 50 IP, 120 giây, KHÔNG bật `--crowd-evidence`: bot bị bắt 0/25 (Mixed) và 0/50 (DDoS), người 0/4595 request bị từ chối.
  Lượt đã bật (mục bên dưới): 24/25 và 48/50. Mỗi cấu hình một lượt.
- `demo` mặc định (seed 1): người 0/1077 request bị từ chối; bot bị bắt 1/1 (Mixed), 2/4 (DDoS); tối đa 3 Pod, về lại 1 Pod.
- Còn mở: một lượt DDoS phát tay (seed 8802) dừng vì `Failed to fetch` 2,3 giây sau khi tăng 3→5 Pod, cùng lỗi Chrome đã ghi bên dưới.

## 2026-12-13 — Ứng dụng phát traffic trên máy host (`traffic-app/`)

- GUI chọn 4 kịch bản hoặc cả bốn, số giây, seed, loại bot. Chrome/Node chạy trên máy host, đi qua SSH tunnel và relay để giữ IP riêng từng client.
- Chạy qua GUI, seed 11, 60 giây mỗi pha, app giải nén riêng nhưng vẫn nằm trong máy ảo: người bị từ chối 0/1120 request; bot Mixed 314/441,
  DDoS 465/594, 5/5 client bot bị bắt. Gần bằng lượt CLI cùng seed (334/441 và 467/588). Một request bot lỗi `Failed to fetch` khoảng 1,5 giây sau khi tăng Pod,
  giống lỗi Chrome chung máy với K3s đã ghi bên dưới.
- Đã thử: nút dừng, `generate-traffic.cjs stop`, app bị kill (relay nhả khoá trong 17 giây), 100 IP, profile blind, SIGHUP vào phiên (dọn sạch, về 1 Pod).
  `demo --seed=11 --seconds=30` vẫn chạy sau khi tách lõi dùng chung.
- Lỗi tự gây ra rồi đã sửa: đóng relay trước Vite khiến Vite thoát tiến trình khi nhận SIGTERM, phiên không dọn (một lượt `demo`). Nay `server.close()` được gọi
  trước mọi `await`; SIGTERM, `stop` giữa lượt chạy và đóng terminal đều dọn sạch. Fixture của hai phiên lỗi đã xoá theo ID.
- Người dùng đã chạy trên Windows: `start.cmd`, SSH tunnel và hiệu chuẩn hoạt động, nhưng ba lượt dừng sau 1–5 request vì phanh RAM 1 GB lấy từ bộ sinh trong máy ảo.
  Theo yêu cầu người dùng, ứng dụng trên máy host không kiểm tra RAM nữa. Bộ sinh trong máy ảo giữ ngưỡng 1 GB.
- L7 DDoS chạy đủ 60 giây từ Windows (phiên 1797158706321): 3 bot, seed 14: DDoS 10/12 cửa sổ, từ chối 418/551, tối đa 2 Pod. Chạy lại cùng seed khi IP còn bị chặn:
  551/551, không tính là lượt độc lập. 25 IP, seed 15: Normal 12/12, từ chối 13/886, 4 Pod (đúng giới hạn tấn công phân tán bên dưới).
- Theo yêu cầu người dùng, GUI bỏ lựa chọn số IP, cố định 3–4. Báo cáo phải ghi điều kiện này và kèm kết quả 10–100 IP; CLI vẫn giữ `--clients=N`.
- **Chưa thử:** Normal, Flash Crowd, Mixed đủ 60 giây từ Windows (hai lượt Flash Crowd bị dừng sớm).
- Rollback: `.local-backups/traffic-app/before.tar.gz`.

## 2026-12-13 — Dấu hiệu toàn cục cho tấn công phân tán (tiêu chí ghi TRƯỚC khi đo)

- Thử `scripts/crowd_evidence.py`, bật bằng `--crowd-evidence`, mặc định tắt. Trong 60 giây, một client có dấu hiệu nếu gửi ≥8 request và
  (a) gọi lặp API mà không mở trang, hoặc (b) có ≥3 query và không query nào lặp lại. Chỉ chặn khi cùng một dấu hiệu có ở ≥5 IP và ≥25% số IP,
  trong 2 lần xét liên tiếp. Nhãn model không tham gia.
- Ngưỡng chọn bằng mô phỏng ngoại tuyến của bộ sinh (seed 90001–90025, standard và hard), không dùng blind.
- Đo trên K3s, 120 giây mỗi pha, mỗi cấu hình một lượt, seed mới: standard 50 IP (5001), standard 100 (5011), hard 25 (5021), hard 50 (5031),
  standard 3–4 client (5041).
- **Đạt khi đủ cả:** (1) người bị từ chối ≤1% request ở từng lượt và ≤2% client gộp; (2) standard 50 và 100 IP: bắt ≥50% client bot ở
  cả Mixed lẫn DDoS; (3) lượt 3–4 client: không báo động toàn cục, không người nào bị từ chối; (4) không request nào lỗi.
  Hard chỉ báo cáo tỷ lệ bắt bot: mô phỏng cho thấy `journey_bot` không bị phát hiện.
- Không đạt thì gỡ bằng `.local-backups/global-evidence/before.tar.gz`.

### Kết quả: đạt (1)(2)(3); (4) không đạt đúng chữ. Người dùng chốt: mặc định TẮT, chỉ bật khi demo tấn công phân tán

| Lượt | Người bị từ chối | Bot bị bắt, Mixed | Bot bị bắt, DDoS | Bot đầu tiên bị chặn |
|---|---|---|---|---|
| standard 50 IP | 0/4695 | 24/25 | 48/50 | 55,8 / 22,6 giây |
| standard 100 IP | 0/4467 | 40/50 | 90/100 | 59,1 / 52,9 giây |
| hard 25 IP | 0/3585 | 0/12 | 11/25 | — / 36,8 giây |
| hard 50 IP | 0/3470 | 15/25 | 29/50 | 66,0 / 57,4 giây |
| standard 3–4 client | 0/2515 | 1/1 | 3/3 | luật cũ, không báo động toàn cục |

- (4): lượt standard 50 đầu tiên dừng ở pha Normal vì 1/1800 request của người lỗi kết nối (`Failed to fetch`, POST), 1,6 giây sau khi tăng Pod. Khi đó
  chưa có luật hay báo động nào, nên không phải do tính năng này; nhiều khả năng do Chrome chung máy với K3s bị ngắt khi có card mạng mới. Đã chạy lại
  cùng seed 5001, bảng trên là lượt chạy lại; không có request lỗi ở các lượt hoàn tất.
- Ở bốn lượt nhiều IP, không bot nào bị bắt chỉ nhờ luật cũ. `paced_bot` 55/60; `journey_bot` 0/52, đúng như mô phỏng. Model vẫn gọi các pha này là Normal.
- Từ giây 75 trở đi, request bot bị từ chối: standard 50 là 89–92%, standard 100 là 80–88%.
- Giới hạn: bot và người đều do cùng một bộ sinh tạo ra, luật được thiết kế khi đã biết hành vi bot cơ bản. Dấu hiệu "không mở trang" có thể sai với web
  một trang (SPA) mở lâu và tự làm mới; phải đo với người dùng thật trước khi bật ngoài lab. Bot chỉ cần mở trang định kỳ là né được.
- Rollback: bỏ `--crowd-evidence` (tắt ngay), hoặc `.local-backups/global-evidence/rollback.sh` để gỡ hẳn code (đã diễn tập trên bản sao).

## 2026-12-13 — Tấn công phân tán 10–100 IP: hệ thống KHÔNG phát hiện được

`scripts/defense-lab.sh demo --clients=N` chia cùng tổng tải (trần 20 thao tác/s) cho N địa chỉ `127.0.x.y`, 1/5 là Chrome,
tỷ lệ này bằng nhau ở người và bot. Profile standard, 60 giây mỗi pha, mỗi mức chạy một lượt.

| Số IP | Người bị từ chối | Bot bị bắt, Mixed | Bot bị bắt, DDoS | Nhãn AI ở pha DDoS |
|---|---|---|---|---|
| 10 | 0/2220 request | 2/5 client | 1/10 client | Normal 13/13 |
| 25 | 0/2275 | 1/12 | 8/25 | Normal 13/13 |
| 50 | 0/2270 | 0/25 | 0/50 | Normal 13/13 |
| 100 | 0/2180 | 0/50 | 0/100 | Normal 13/13 |

- Mọi bot bị bắt đều là `cache_bust`. `poll` và `crawl` lọt hết: dấu hiệu nhịp đều đòi khoảng nghỉ ≤0,6 giây, còn ở đây mỗi bot
  gửi cách nhau khoảng 0,6 giây (10 IP) đến 6 giây (100 IP).
- 0 người bị chặn ở bảng này không phải điểm mạnh: luật gần như không kích hoạt.
- Hai thứ đổi cùng lúc so với demo 3–4 client: số IP và nhịp gửi của từng client. Chưa tách ảnh hưởng của từng yếu tố.
  Model chỉ học với 3–4 client. Ở chế độ này pha Normal và Flash có cùng tải, nên không dùng nhãn hai pha đó để chấm model.
- Tấn công lọt làm tăng Pod lên tối đa 5 (C=3). Không request nào lỗi; p95 của người tối đa 4,1 ms; RAM trống thấp nhất 4,2 GB.
- Chưa chỉnh ngưỡng và chưa train lại. Các lượt này nằm ở `.local-backups/defense-tests`, không vào tập train.

## 2026-12-13 — Auto-scale, tường lửa và Grafana chạy trên K3s

Bản 05/12 bị mất khỏi repo; đã dựng lại quanh `models/dacn2-v6-client`. Model không đổi, không train lại.

Bốn lượt `scripts/defense-lab.sh demo` (C=3 req/s/Pod, 1–5 Pod), chấm bằng ground truth của bộ sinh:

| Lượt | Người bị từ chối | Bot bị từ chối, Mixed | Bot bị từ chối, DDoS | Pod cao nhất |
|---|---|---|---|---|
| standard, seed 1, 45 s/pha | 0/813 | 97/170 | 122/356 (2/4 client) | 3 |
| standard, seed 11, 60 s | 0/1155 | 334/441 | 467/588 | 3 |
| hard, seed 21, 60 s | 0/1118 | 286/371 | 490/640 | 4 |
| blind, seed 41, 60 s | 0/985 | **0/337** | 685/849 | 4 |
| Gộp | 0/4071 | 717/1319 | 1764/2433 | |

- Lượt seed 1 chạy trước khi sửa lỗi JA4 bên dưới, nên bị thiệt. Bot bị bắt: 17/20 client; lần từ chối đầu
  sau 7,3–11,9 giây. Pod mới Ready sau 3,1–3,6 giây. Sau mỗi lượt backend về 1 Pod, DB test được dọn.
- Lọt: một `browse_bot` trong Mixed không bị bắt request nào. Không chỉnh ngưỡng theo lượt này.
- Luật client giữ nguyên ngưỡng chọn trên tập train. Trên holdout (chấm một lần, chưa qua cổng trạng thái tấn công):
  người bị gắn cờ 19/6257 cửa sổ; `jitter_bot` chỉ bị gắn cờ 11%.
- Ở lượt hard, model gọi 7/13 cửa sổ Flash Crowd là Mixed; vẫn không người nào bị từ chối vì nhãn cửa sổ
  không tự chặn ai.
- Lỗi đã tìm ra và sửa: khi tăng Pod, Chrome kết nối lại và nối tiếp phiên TLS, JA4 đổi (`1516`→`1517`) nên model
  bỏ qua 15 cửa sổ. Hồ sơ của phiên phòng thủ nay có thêm biến thể này. Nguyên nhân kết nối lại (card mạng
  của Pod mới) là suy luận từ thời điểm trùng khớp.
- Thử hỏng: kill -9 controller giữa Mixed → luật hết hạn trong khoảng 60 giây, người vẫn 100% được phục vụ, bot
  được thả; xoá một Pod khi đang chạy → không request nào lỗi. Pod khác không vào được backend.
- Một Pod: khoảng 570 req/s với p95 1,5 ms, 829 req/s với p95 12,5 ms, trần khoảng 950 req/s
  (`scripts/measure-capacity.cjs`, GET /courses, 10 giây mỗi mức). Bộ sinh tối đa 20 thao tác/s nên **C=3 là ngân sách demo**:
  demo chứng minh cơ chế scale, không chứng minh backend cần thêm Pod ở mức tải này.

Còn mở: client là địa chỉ loopback, nhiều người chung NAT sẽ bị tính là một client; controller không tự khởi động lại;
chưa thử với người dùng thật.

## 2026-12-12 — Quyết định: giữ v6-client, dừng thử nghiệm

- Người dùng không dùng stack và không muốn kiểm tra thêm. Model demo vẫn là `models/dacn2-v6-client`.
- Đã gỡ profile sparse/blind2/blind3 và code chấm từng client khỏi repo. Bản lưu ở
  `.local-backups/client-first/` (`integration/`, `removed-code/`). Các mục dưới là lịch sử.

## 2026-12-12 — Xác nhận stack (ghi trước khi có kết quả)

- Bản duy nhất được xét: stack, hash ở `.local-backups/client-first/SHA256`, không train lại.
- 8 phiên mới: standard 770001–770002, hard 770011–770013, sparse 770021–770023. So với v6-client.
- Thay model demo khi đủ cả: (1) recall Mixed gộp tăng, cận dưới khoảng tin cậy 95% theo phiên > 0;
  (2) FPR gộp ≤2%, từng tập ≤5%; (3) accuracy standard và hard không giảm quá 2 điểm.
  Tiêu chí blind3 đã đạt ở 7600xx, không đo lại.

### Kết quả: trượt sát tiêu chí (1), CHƯA thay model demo

  | Tập | v6-client acc / recall Mixed / FPR | Stack acc / recall Mixed / FPR |
  |---|---|---|
  | standard, 96 cửa sổ | 99,0% / 24/24 / 1/48 | 100% / 24/24 / 0/48 |
  | hard, 144 | 100% / 36/36 / 0/72 | 100% / 36/36 / 0/72 |
  | sparse, 142 | 88,0% / 20/36 / 1/70 | 96,5% / 32/36 / 0/70 |
  | gộp, 382 | 95,3% / 80/96 / 2/190 | 98,7% / 92/96 / 0/190 |

- (1) không đạt: recall Mixed tăng 12,5 điểm nhưng khoảng tin cậy là 0 đến +29,2, cận dưới phải > 0.
  (2) và (3) đạt. Lỗi thiết kế: v6-client chỉ sót ở 2/8 phiên, nên bootstrap theo phiên có khoảng 10% lượt
  không rút trúng phiên nào có chênh lệch; cận dưới không thể > 0 dù stack đúng hết.
- Code tích hợp và model để ở `.local-backups/client-first/integration/`, chưa đưa vào repo. Script train
  tái tạo đúng hash đóng băng; script chấm nháp cho đúng số liệu 7600xx. models/dacn2-v6-client không đổi.

## 2026-12-12 — Chấm từng client trước: CV và tiêu chí holdout (ghi trước khi có kết quả)

- Thử nghiệm: XGBoost nhị phân chấm bot/người cho từng client_ip (lịch sử 15 giây), rồi đưa điểm
  client vào model cửa sổ ("stack"). IP, engine, nhãn không phải đầu vào. Không thu thêm dữ liệu train.
- CV 5 fold theo Gateway, 3 seed, cửa sổ cũ → stack: accuracy 96,0% → 99,3%; recall Mixed sparse
  85,8% → 96,4%; FPR hard 6,2% → 0,7%, sparse 7,8% → 0,4%. Xáo nhãn client: hỏng hẳn.
- Giới hạn đã biết: họ bot chưa train vẫn lọt (journey_bot 0%, paced_bot 1,4% client bị gắn cờ).
  journey_bot bị nhận ra nhờ nhịp nghỉ, là tham số của bộ sinh, không phải bằng chứng thực tế.
- Holdout mới: sparse 760001–760005, hard 760011–760013, blind3 (jitter_bot, chưa xem)
  760021–760024, standard 760031–760032, blind2 760041. Bản chính là stack, đóng băng trước khi thu.
- Đổi trước khi thu holdout mới: bản chính là "luật client" (có client p>0,5 thì báo động; mọi client bị
  cờ là Pure, một phần là Mixed; không có cờ thì model cửa sổ chọn Normal/Flash_Crowd). Lý do: trên 34
  phiên cũ đã xem, luật bắt browse_bot Mixed 66/84, stack 30/84, v6-client 28/84. Stack là bản phụ.
  Model không đổi, hash ở `.local-backups/client-first/SHA256`.
- Lần thu bị ngắt ở 760011 do phiên Claude dừng (cleanup xác nhận). 3 capture dở nằm ở
  `.local-backups/model-holdouts/interrupted/`, không chấm; chạy lại nguyên seed. 760001–760005 giữ lại.

### Kết quả holdout 7600xx: bản chính (luật client) KHÔNG đạt; bản phụ (stack) đạt cả bốn tiêu chí

  | Tập | v6-client acc / recall Mixed / FPR | Luật client (bản chính) | Stack (bản phụ) |
  |---|---|---|---|
  | standard, 96 cửa sổ | 95,8% / 24/24 / 1/48 | 93,8% / 24/24 / 4/48 | 96,9% / 24/24 / 1/48 |
  | hard, 144 | 81,2% / 23/36 / 1/72 | 100% / 36/36 / 0/72 | 100% / 36/36 / 0/72 |
  | sparse, 240 | 93,3% / 46/60 / 0/120 | 95,8% / 55/60 / 0/120 | 97,9% / 56/60 / 0/120 |
  | blind3 jitter_bot, 192 | 58,3% / 12/48 / 0/96 | 68,8% / 36/48 / 0/96 | 68,2% / 35/48 / 0/96 |
  | blind2, 48 | 100% / 12/12 / 0/24 | 100% / 12/12 / 0/24 | 100% / 12/12 / 0/24 |
  | gộp, 720 | 82,4% / 117/180 / 2/360 | 89,4% / 163/180 / 4/360 | 90,4% / 163/180 / 1/360 |

- Luật client trượt (2): FPR standard 8,3%, cả 4 cửa sổ ở phiên 760032; trượt sát (3): standard giảm 2,1 điểm.
- Stack so với v6-client, khoảng tin cậy 95% theo phiên: accuracy +3,2 đến +13,2 điểm, recall Mixed +10,0
  đến +43,3 điểm, FPR −0,8 đến 0. Đây là bản phụ, hai bản cùng chấm trên một holdout, nên chưa tự nhận.
- Họ lạ jitter_bot: v6-client báo 17/96 cửa sổ tấn công, stack 82/96. Nhưng mọi cửa sổ Pure được stack báo
  đều bị gọi là Mixed, chỉ 88/240 client jitter_bot bị gắn cờ, và phiên 760022 Mixed sót 12/12.
- Client người bị gắn cờ nhầm: 12/1.624 (0,7%). Chưa đủ căn cứ để chặn theo client.
- models/dacn2-v6-client chưa đổi. Evidence: `.local-backups/client-first/` (model, script, log).
- Nhận khi đủ cả, so với v6-client trên cùng capture: (1) recall Mixed gộp tăng, cận dưới khoảng tin
  cậy 95% theo phiên > 0; (2) FPR gộp ≤2%, từng tập ≤5%; (3) accuracy standard/hard không giảm quá
  2 điểm; (4) recall tấn công blind3 không giảm.

## 2026-12-12 — Mixed ít bot: kế hoạch và tiêu chí (ghi trước khi có kết quả)

- Thêm `--profile=sparse` (Mixed có 1 journey_bot/paced_bot giữa 2–3 người; chỉ thu cặp
  Flash_Crowd/Mixed_Traffic) và `--profile=blind2` (họ sniper_bot, chỉ để chấm). Seed cũ không đổi.
- Train: 30 phiên sparse, seed 21000–21029, gộp vào corpus v5+hard. Giữ nguyên cấu hình XGBoost.
- Holdout: sparse 750001–750004, hard 750011–750013, blind2 750021–750024, standard 750031–750032,
  blind 750041–750042. Chấm v6-client và model mới trên cùng capture, một lần.
- Chỉ nhận model mới nếu đủ cả: (1) recall Mixed trên sparse cao hơn v6-client; (2) FPR gộp ≤2% và
  từng tập ≤5%; (3) accuracy trên standard và hard không giảm quá 2 điểm; (4) recall blind2 không giảm.

### Kết quả: KHÔNG nhận model mới, giữ models/dacn2-v6-client

- Corpus 5.876 cửa sổ/94 nhóm, ready:true; phân chia nhóm cũ không đổi. 15 phiên holdout mới, 717 cửa sổ:

  | Tập | v6-client acc / recall Mixed / FPR | v7-sparse acc / recall Mixed / FPR |
  |---|---|---|
  | standard | 100% / 24/24 / 0% | 100% / 24/24 / 0% |
  | hard | 97,2% / 36/36 / 4,2% | 93,1% / 36/36 / 6,9% |
  | sparse | 91,7% / 33/48 / 1,0% | 81,3% / 35/48 / 1,0% |
  | blind (browse_bot) | 84,0% / 10/24 / 0% | 76,6% / 3/24 / 0% |
  | blind2 (sniper_bot) | 90,6% / 32/48 / 1,1% | 93,7% / 38/48 / 1,1% |
  | gộp | 92,6% / 135/180 / 1,4% | 88,8% / 136/180 / 1,9% |

- Tiêu chí: (1) đạt nhưng chỉ hơn 2 cửa sổ; (2) trượt, FPR hard 6,9%; (3) trượt, hard giảm 4,2 điểm;
  (4) đạt. Chênh lệch recall Mixed gộp: khoảng tin cậy 95% theo phiên −12,8 đến +10,6 điểm.
- v7-sparse còn gọi 27/178 cửa sổ Pure là Mixed (v6-client: 0). Vẫn báo động, nhưng sai nhãn.
- CV 5 fold lại cho thấy dữ liệu sparse có ích (recall Mixed sparse 74,5% → 85,8%, hard 86,3% → 95,6%),
  nhưng FPR sparse tăng 4,5% → 7,8%. Holdout mới không xác nhận mức tăng này.
- Phiên bị sót ở cả hai model: chủ yếu 1 journey_bot + 2 người (750002, 750004), browse_bot và 750021.
- v6-client trên cả 34 phiên lab: 91,6% accuracy, recall Mixed 304/408 (74,5%), FPR 8/814 (1,0%).
- Evidence: `.local-backups/rescore/{v6-client,v7-sparse}-all34/`, `.local-backups/rejected-models/dacn2-v7-sparse/`.
- Holdout 7500xx đã được xem, kể cả blind2; lần chọn sau cần seed và họ bot mới.

## 2026-12-12 — Phạm vi: chỉ web đăng ký khóa học

- Người dùng quyết định giữ `models/dacn2-v6-client` và chỉ làm web ban đầu. Đã xóa model v7-multisite,
  `scripts/cross-site/` và `DACN2_ROUTE_TEMPLATES` của Gateway.
- Lý do: trên web đặt vé chưa từng train, v6-client chỉ đạt 64,4% (FPR 45,8%); v7 đạt 86,5%/recall
  95,4% nhưng FPR 11,7% vượt ngưỡng 10% đặt trước. Không được nói v6-client dùng được cho web khác.
- Giữ bản sửa proxy: socket bị reset khi từ chối tunnel không còn làm hỏng phiên thu (có test).

## 2026-12-12 — Chấm lại v6-client trên lab, 19 phiên

- Thêm 8 phiên seed mới 740001–740008, model không đổi: 346/384 (90,1%). Gộp 19 phiên Linux:
  828/911 (90,9%). Số này thay các kết quả 3 phiên ở mục dưới.
- standard 6 phiên: 98,3%, recall 144/144, FPR 0/143. hard 8 phiên: 91,1%, recall 175/192
  (91,1%, không còn là 100%), FPR 1/192. blind 5 phiên: 81,7%, recall 78/120, FPR 2/120.
- Lớp yếu: Mixed đúng 152/228 (66,7%); 59 cửa sổ bị coi là Flash_Crowd, 17 là Pure. Normal và
  Pure gần như không lỗi. Evidence: `.local-backups/rescore/v6-all19/comparison.json`.

## 2026-12-12 — Model demo mới: models/dacn2-v6-client

- Generator thêm `--profile=hard` (bot journey_bot/paced_bot đi đúng route người dùng; người
  thật refresh_waiter/browse_compare đi lệch hành trình) và `--profile=blind` (browse_bot, chỉ
  chạy với --holdout, prepareTraining từ chối). Kế hoạch v5 không đổi.
- Thu 30 phiên hard (seed 20000–20029, 1.438 cửa sổ). Gộp corpus v5: 5.156 cửa sổ/64 nhóm
  Gateway, ready:true, ở `.local-backups/combined-v5v6/`.
- Giữ 12 feature, thêm 18 feature theo client (min/max qua các IP của 9 số đo, lịch sử 15 giây).
  Train cân bằng theo lớp trong từng đời generator. Chọn bằng CV 5 fold theo Gateway, không dùng
  holdout: hard accuracy 80,0% → 91,7%, recall 79,3% → 95,2%, FPR 9,2% → 4,3%. Độ lệch accuracy
  giữa các fold ±6,5 điểm.
- Holdout, hai model trên cùng capture (`scripts/rescore-holdouts.cjs`):

  | Tập | v5 acc / recall / FPR | v6-client acc / recall / FPR |
  |---|---|---|
  | hard, 144 cửa sổ | 48,6% / 30,6% / 33,3% | 88,2% / 100% / 1,4% |
  | blind browse_bot, 144 | 51,4% / 100% / 50% | 84,0% / 68,1% / 0% |
  | v5 Linux, 143 | 100% / 100% / 0% | 96,5% / 100% / 0% |
  | tháng 11, 24 | 87,5% / 100% / 8,3% | 100% / 100% / 0% |

- Chạy trực tiếp, seed mới: standard 730001 48/48; hard 730002 48/48. Người thật Normal (3 phiên,
  chỉ 12 cửa sổ đủ điều kiện): v5 11/12, v6-client 12/12.
- Kiểm tra học vẹt: xáo nhãn ~25%; riêng l_markov 31% trên hard; bỏ l_markov và t_up thì hard
  vẫn 87,9%. 10 seed train: hard 88,4% ±0,4, v5 Linux 96,5% ±0,0.
- Chưa đạt: blind Mixed chỉ 13/36 được báo, 23 bị coi là Flash_Crowd. CV bỏ họ journey_bot/
  paced_bot còn recall 60%/47%. Trên v5 Linux thấp hơn v5 3,5 điểm (nhầm Mixed → Pure, không bỏ
  sót). Tập hard/blind đã được xem; lần chọn model sau cần seed và họ bot mới.
- Lịch sử 15 giây nghĩa là khi traffic đổi kiểu, nhãn có thể trễ tối đa 3 cửa sổ.

## 2026-12-12 — Điểm mốc "họ tấn công chưa thấy"

- Thêm `scripts/family-folds.cjs` (5 fold theo Gateway, fit lại Markov trong từng fold) và
  `scripts/benchmark-families.py` (bỏ từng họ, đối chứng cùng số phiên, 5 seed, kiểm tra học vẹt).
  Báo cáo: `.local-backups/family-benchmark/report-v5.json`. Không lưu hay chọn model.
- Recall phát hiện tấn công khi họ chưa thấy: poll 100%, cache_bust 100%, crawl 99,9%; FPR 0%.
- Nhận đúng nhãn Pure khi họ chưa thấy (đối chứng): poll 60% (88%), cache_bust 94% (96%),
  crawl 54% (100%). Phần sai chuyển sang Mixed.
- Xáo nhãn theo phiên: 24,5%, không thấy rò rỉ. Riêng l_markov: recall 99,95%, FPR 0,1%.
  Bỏ l_markov: accuracy 94,1%, FPR 4,8%. Bỏ từng feature khác: không đổi đáng kể.
- Diễn giải: ba họ bot đều không đi theo hành trình đăng ký, nên bài đo này quá dễ và không chứng
  minh khả năng tổng quát. Cần bot đi đúng hành trình và người thật đi lệch hành trình.

## 2026-12-12 — Khôi phục model từ kho lịch sử

- Giải nén `.local-backups.rar` vào `.local-backups/history-rar/` (bỏ profile Chrome, exe,
  khoá TLS, ZIP CICIDS2017). Model `xgboost-caf5858c-first` khớp đủ 13 hash với corpus v5
  3.718 cửa sổ/34 nhóm. Đã chép sang `models/dacn2-v5-caf5858c/` kèm `*-groups.jsonl`.
- Nguyên nhân dacn2-xgboost3 kém: Colab nhận `pilot-1000-plus-normal-20261209.zip` (fixture)
  thay vì `dacn2-v5-ready-colab.zip` (capture thật). Khi train với file thật, đặt
  `ALLOW_PILOT = False`.
- Chấm model v5 đóng băng, không train lại: capture Linux mới 143/143; holdout tháng 11 21/24;
  người thật Normal 10/11; bộ sinh v4/v4.1 116/116; v3 8/24; v2 32/80 (nhãn v2/v3 đã bị
  loại vì không phân biệt rõ hành vi, chỉ dùng tham khảo).
- Bỏ l_markov và train lại: test v5 còn 89,6%, holdout tháng 11 còn 12/24. Model phụ thuộc
  mạnh vào chuỗi route của bộ sinh.
- Gộp dữ liệu cũ (5 seed, giữ một đời bộ sinh ra ngoài): v4 không đổi kết quả; v3 làm FPR trên
  người thật tăng 9% → 82%; v2 tăng holdout tháng 11 lên 24/24 nhưng v3 chỉ 36%. Không gộp.
- Tiếp theo: thu kịch bản khó (bot đi đúng hành trình, tốc độ chậm, crowd nặng) và thêm Normal
  từ người thật, giữ riêng một họ tấn công để chấm mù.

## 2026-12-12 — Cài lại môi trường Linux, tích hợp model dacn2-xgboost3

- Đã prune toàn bộ Docker và tạo lại `~/.dacn2-ml`, `node_modules`, `.env.team`, cert lab,
  stack `compose.team.yaml`. Dump DB cũ (chỉ seed, 0 đăng ký) và pip freeze ở
  `.local-backups/pre-prune-20261212/`.
- Model ở `models/dacn2-xgboost3/` (SHA model 9fe65351…). ZIP không kèm partition, nên
  `frozen-model.py` lấy Gateway group đã dùng từ `dataset-diagnostics.json` có kiểm hash và
  đếm đủ nhóm. Có regression test.
- Nguồn train: hash validation/test trùng fixture 1.000 dòng sinh bởi `dataset-v6.test.cjs`.
  Train gồm 800 dòng fixture và 3 cửa sổ Normal capture thật.
- Fixture: test 83% (macro-F1 0,860), validation 55% (FPR 65%), tái lập đúng xác suất trong ZIP.
- Capture mới, seed 700201–700203, 60 giây/kịch bản, 143 cửa sổ: accuracy 25,9%, macro-F1
  0,115. 142/143 cửa sổ bị đoán Flash_Crowd, 0/72 cửa sổ Pure/Mixed được phát hiện. Model không
  đổi trong lúc chạy, cleanup xác nhận. Evidence: `.local-backups/model-tests/batch-*`.
- Trong 800 dòng fixture train, r_no_grease, rho_ja4, m_cross, h_ip, h_query, r_static là hằng
  số. Phần lớn giá trị capture nằm ngoài khoảng train (t_up, h_ip, rho_ja4: 100%).
- Kết luận: tích hợp chạy được, model KHÔNG dùng được để phát hiện. Tiếp theo: thu corpus thật
  đủ ngưỡng `ready:true` rồi train lại, không chỉnh theo 3 seed trên.

## Dataset v6 offline và Colab TreeSHAP

Notebook kiểm toán cửa sổ nguồn trước train. Loại bản sao cùng session/thời
điểm có X/y/metadata đồng nhất, giữ các quan sát khác nguồn và chỉ số dòng
gốc khi xuất predictions/SHAP. Xung đột cùng cửa sổ hoặc sai miền feature
dừng tiền xử lý. Khoảng tham chiếu chỉ lấy từ train. Báo cáo giữ/loại và lý
do được lưu ở runtime, kèm trong ZIP model khi thành công.

Chốt trùng vector giữa train/validation/test/holdout được áp dụng tại collector
v6 và notebook. Fixture dùng profile sự kiện riêng cho từng tập. Trường hợp
clone cùng thông số với metadata khác đã được thêm vào regression test.

Fixture pilot điều chỉnh chuỗi route và nhịp request offline, giữ cửa sổ chồng
lấn có chủ đích. Collector báo xung đột vector theo từng lớp và chặn export khi
toàn bộ một lớp tấn công trùng vector hợp lệ trong một partition. Notebook
kiểm tra lại ZIP và in số phát hiện/bỏ sót/báo nhầm với mẫu số. Quy mô hàng triệu
dòng vẫn cần chia shard và kiểm toán hợp nhất trước train.

`--pilot` xuất `pilot-colab.zip` sau khi train/validation/test có đủ bốn nhãn
và qua các kiểm tra provenance. Notebook yêu cầu `ALLOW_PILOT=True` và gắn
nhãn báo cáo pilot. Fixture 12 cửa sổ đi qua ZIP → XGBoost 3.4.1 → ablation →
TreeSHAP tại local. Capture thật 1796151430298 cho 3 cửa sổ Normal đủ điều kiện
ở train và chưa có đủ nhãn/tập để xuất ZIP thật. Các capture traffic cũ tìm
thấy tại local dùng schema v1; giữ riêng khỏi v6.

Pilot Normal có lệnh `pilot-dataset.js start/finish`. Người thu xác nhận
request theo số thứ tự, wrapper tự tạo catalogue/ground truth và chạy v6 sau
khi dashboard xác nhận cleanup test DB. Test chọn request và replay fixture PASS.

Collector nhập capture Gateway v2 đã đóng và ground truth theo request ID, xử lý
NAT và Mixed ít mẫu thiểu số, từ chối giao thoa phiên/request/Gateway/thiết bị/mạng,
fit Markov chỉ trên Normal train và xuất CSV kèm coverage. Notebook giữ baseline
12 features, chọn theo validation, thêm holdout tùy chọn, ablation và TreeSHAP.
Fixture pilot Node pass, 51 test Node pass khi test socket loopback chạy riêng với
quyền mạng cục bộ, 7 test Python pass. Chạy các cell tính toán với XGBoost 3.4.1 và
ZIP v6 giả lập, xác nhận fit, ablation, ảnh/CSV SHAP và tổng đóng góp khớp raw score
của bốn lớp. Chưa có capture v6 từ người thật/máy ngoài, chưa có metric demo.

## Notebook Colab cho baseline XGBoost — 2026-12-02

`scripts/train-xgboost-colab.ipynb` nhận ZIP của tập `training` v2 đã chia nhóm,
kiểm tra provenance Markov của Normal thuộc train, chạy cấu hình baseline CPU
và xuất ZIP model, metrics, dự đoán test và ma trận nhầm lẫn. Kiểm tra cú pháp
tất cả cell, nạp ZIP lồng thư mục, chấp nhận fixture dữ liệu đầu vào hợp lệ và
từ chối bảng Markov loại fixture. Chưa chạy fit trên Colab hoặc máy local.

## Frozen-model fresh local traffic evaluation — 2026-11-24

User explicitly requested implementing/running an attack-to-model test. Added
test-model.cjs wrapper and frozen-model.py, reusing owned collect-dataset Live
lifecycle, Node feature replay and existing v5 generator. --holdout retains the
exclusive traffic lock but sends raw captures to model-holdouts/traffic outside
the training scan. One new Gateway group,10–60seconds/phase,4scenarios,
3–4clients/max20actions per second, test DB only. Default collection unchanged.
Original model/schema/Markov/metadata hashes are snapshotted before/after.
Saved schema/reference hashes and original group provenance are checked before
prediction; all old train/validation/test Gateway groups are refused. Feature
replay strips labels, uses saved training Markov, predicts only12finite numeric
measurements and joins truth afterwards. Partial/missing/invalid windows skipped
with reasons. No fitting, resplitting, threshold calibration or client mitigation.
Predictions are produced after each phase, not realtime during it.

Docker was stopped; opened its existing E installation, then started the existing
Postgres container (no recreation/deletion). First batch0b90cb12 failed before
traffic because Postgres15433 was stopped; logs retained. Successful retry
batch31dddc7f-a473-47b8-ab8e-f97a79a0c4f1 used seed700100,30seconds/phase,
Gateway1795489108342.24full windows,4trailing partial windows excluded.
Results:Normal6/6,Pure_L7_DDoS6/6,Flash_Crowd5/6(one falseMixed),Mixed4/6
(two falsePure). Overall accuracy87.50%,macroF1 87.3377%,legitimate-windowFPR
1/12=8.33%. All12attack-bearing windows were assigned an attack-bearing class;
this does not erase the legitimate false alert or the Mixed/Pure confusion.
Same familiar v5 workload family, one new group; not unseen-tool, saturation or
production evidence. No tuning based on these observed holdout results.

Model SHA3895463439ecd2ddeffc0f2271e69e2480b94b89e983d33a667857b759df14ee
unchanged, as were schema/reference/metadata. Live result cleanup:true; both
active locks removed, services stopped and owned test fixtures cleaned. Docker/
Postgres left available. Reports:result.json,evaluation.json,per-phase
predictions.csv and phase-result.json in the model-tests batch directory.
Final verification:53Node tests,7Python tests and git diff --check PASS.
Tests cover bounds/foreign targets,
holdout flag semantics, truth-independent prediction, skipped partial windows,
old-group refusal, reference tamper refusal and model-byte preservation.

## Four-panel model evaluation figure — 2026-11-23

User requested the supplied evaluation image layout. Added report-xgboost.py
and pinned existing matplotlib3.10.9. Generates evaluation-report.png (3600x2520)
and SVG in the selected model directory without fitting. Uses saved metadata,
metrics, source data and model, checks every input hash, exact feature schema,
group independence, model rounds, reproduced test confusion matrix and replayed
validation curve against the recorded history. Reconstructs previously unlogged
train loss from retained boosting prefixes, limited to the actual saved rounds.
Includes row-normalized confusion matrix with counts, per-class Precision/Recall/
F1, train/validation log-loss and all12gain importances. Chart rounds are1-based
(394 versus stored best_iteration393). Existing output files are protected.

Actual first model figure:604test windows/6groups,accuracy100%,macroF1 100%,
legitimate-windowFPR0. Figure explicitly retains lab/shortcut/unknown-workload
limits and distinguishes window FPR from client false blocking. Replay and hash
self-checks PASS; both outputs generated and PNG visually inspected, legend
spacing corrected. Original dataset/model/metrics unchanged. Rendering drafts
retained separately. No retraining, inference integration or live traffic test.

## First offline XGBoost — 2026-11-23

User asked for the next training step after the long collection. Batch
caf5858c-5416-46cc-9cea-b5e96a1c15c5 completed with ready:true: combined corpus
3718eligible windows/34independent Gateway groups;2638train/476validation/
604test rows and22/6/6groups. No exact vector, source-session or Gateway-group
overlap between splits; Markov provenance passes. No raw data changed.

Added scripts/train-xgboost.py and pinned requirements-training.txt. Reuses
audit loader and validation-only binary-alarm threshold. Requires approved
quality, exact schema/label mapping, complete finite inputs, four classes in
each partition, disjoint source groups/sessions and train-only Markov provenance.
One frozen configuration: CPU hist2threads,400round cap,depth4,learning_rate.05,
seed42, regularization and30round validation-only early stopping with save_best.
Test is evaluated after fitting; no search/resplit/resampling. Saves model.ubj,
schema, Markov reference, diagnostics, package/parameter/input hashes, per-class/
per-group metrics, validation-frozen binary alarm and test probabilities.
Rejects an existing output directory. No deployment or policy integration.

Installed XGBoost3.4.1 in E:/ai/project-tools/dacn2-ml, with existing Python
numpy2.3.3/sklearn1.8.0 via system-site-packages; pip cache/temp stay on E.
Three existing audit tests and two new training tests PASS. New tests reject
quality failures, group leakage and non-training Markov reference, confirm model
reload predictions, preserve existing artifacts, and demonstrate that changing
only test labels leaves the serialized fitted model and best iteration identical.

Actual first run at .local-backups/models/xgboost-caf5858c-first: best_iteration
393 (zero-based), test604rows accuracy1.0,macroF1 1.0,legitimate-windowFPR0.
Audit at .local-backups/training/audit-caf5858c.json warns that a depth3 tree also
achieves100% on both holdouts: l_markov thresholds -5.03/-1.26 distinguish bot/
mixed/human; s_mux8.25 distinguishes Normal/Flash. This is evidence that the
controlled workloads remain easy to separate, not proof of actual label leakage
or real-world robustness. Both saved metrics and docs warn against treating this
as acceptance. Need fresh independently designed workloads/unseen tools; do not
repeatedly tune against the now-observed test set. No target KPI claim.

## Interrupted traffic process recovery — 2026-11-23

User batch seed5000 failed in Normal/5001 with11Chrome request failures while
Node stayed healthy; user reported terminating Chrome in Task Manager. Exact
5001 rerun subsequently completed all4scenarios/747requests without errors.
New seed5002 batch bf143a0a exited during its first generator, with empty child
log, unfinished manifest and a session.lock for pid28404 that no longer existed.
Cause of that abrupt process exit is not known from the old evidence.

Controller now records child exit code/scenario/log path and archives only a
matching, confirmed-dead child lock after an abnormal exit. It protects live
or unrelated owners and preserves all captured data. Archived the known orphan
lock from28404 to permit retry. Request exceptions now retain bounded,
64hex-token-redacted details and propagate the first detail to the failure
summary instead of hiding it under generic attribution text.

51 Node tests PASS, including an actual exited-child/live-owner/foreign-owner
lock regression with raw-data preservation. Exact full seed5002 retry completed
under batch35e26922-2e5e-4273-85f1-9eaa1f072e2a: all12scenario runs,
1809requests,3Gateway groups, zero unjoined requests or generator failures.
All3Live sessions confirm cleanup and neither active session.lock remains.
Elapsed4m45s. Corpus now119eligible windows/9groups; ready:false has only the
25group/2400window volume issues. This successful retry does not establish the
unknown cause of the earlier abrupt exit or model generalization.

## Source-backed controls and audits — 2026-11-23

User requested similar open-source implementations and evidence-backed fixes.
Read FRADE at37f85486d800ae96d4ff83000f681a9eab6be5b5 (README/detector.py
and author design), Grafana QuickPizza at8807687aaa7dd8b90c54f0d200cca72493870ca8
(k6/foundations/08.arrival-rate.js and official open/closed-model docs), and
j9mbo pragmatic AWS detector at3e6f89d4e460a1f7fb7fcaaebeaec3b9c4ba1cfa
(ml/train_baseline_rf.py and load/k6/benign-surge.js). Exact links and transfer
boundaries are in ARCHITECTURE. No upstream code/dependencies were copied or
executed. None of these sources implements our exact12-feature end-to-end stack.

Generator v5 retains the v4 stateful journeys, resource/think-time distinction,
three real bot behaviors, measured-surge and label-evidence checks. New control
uses one seed per Gateway group across4scenarios, common population and transport
positions and nuisance draws. Mixed counterbalances Node legitimate/bot role
between groups. Dataset seed/environment hash are preserved and validated;
unequal conditions invalidate new preparation. Old v2/v3/v4/intermediate4.1
captures remain available but are excluded from new v5 preparation.

Scheduler now records offered/started/all-clients-busy/no-ready counters rather
than hiding missed dispatch capacity. It still drops ticks at its4client cap,
not a full k6 open executor. No public targets, saturation or capacity claims.

audit-training.py adds fixed RF full-feature and behavior-only evaluations,
transport/population-only baseline, per-group confusion matrices, Flash recall,
legitimate-window FPR and worst-group FPR. Warns about single-group holdouts,
transport-only shortcuts and absent unseen-tool/workload evidence. Fits only
train; validation/test never select model settings or change predictions.
Existing3567-row ZIP now flags transport/population shortcuts. Prior95-window
v4 smoke now flags the RF validation FPR failure rather than presenting test100%
as acceptance. Evidence: `.local-backups/dataset-audit-20261120/research-audit-final.json`
and `.local-backups/v4-sanity/research-audit-final.json`.

50 Node tests and3 Python tests PASS before final real v5 smoke. Tests cover
paired nuisance settings over100seeds, both Node roles in Mixed, experiment
hash export, paired-condition mismatch, exact FPR/group metrics and invariance
of fitted training results under changed holdout labels. Final runtime evidence
and cleanup follow after capture completes. No full model acceptance claimed.

Final v5 runtime receipt:
`.local-backups/traffic-batches/batch-41f49a7b-6252-4b70-824f-9e48d8d7e2a8/result.json`.
All8runs across2groups completed886requests with zero request errors/unjoined.
Verified each group's four scenarios have one seed/environment hash, dispatch
offered=started+all_busy+no_ready and started=requests; Node plays legitimate
and bot in the two Mixed runs. All test fixtures cleaned, no active lockfiles.
Aggregate v5 corpus includes additional trial captures (4groups/39eligible
windows), so it remains ready:false for volume. Intermediate4.1 sources are
retained/excluded. Model quality is not established by these small captures.

RF audit additionally calibrates a binary alarm using only validation, retaining
four-class argmax metrics separately. Score=P(class2)+P(class3); pick a strict
threshold maximizing validation attack recall under empirical FPR<=.01, freeze
for test. Missing validation class evidence leaves threshold unavailable;
recall is reported even if it falls to0. Tests verify test-label changes cannot
change threshold or training fit. On prior95-row diagnostic, RF argmax has
validation FPR50%; frozen binary alarm threshold.555833 gives empirical0FPR and
100%attack recall on validation/test (only8legitimate+8attack windows each).
This is small-sample calibration evidence, not a1%FPR guarantee or repaired
four-class model. Artifact `.local-backups/v4-sanity/calibrated-audit.json`.
Original XGBoost notebook/fit is still absent. No production/policy integration.

## v4 behavioral correction — 2026-11-23

User's v3 evaluation showed accuracy44.20%, macro-F1 39.23%, legitimate-window
FPR34.55% and Flash recall1/180. Root design review found v3 erased navigation
structure, overlapped baseline/surge demand, and let think-times flatten the
offered crowd surge. Scenario names still supplied labels for nearly identical
workloads. Reducing old shortcuts was insufficient validation of the generator.

v4 retains common3–4client populations, real Chrome/Node capture, bounded local
transport and common UA override sampling. Legitimate clients now execute an
ordered course-selection journey, optional cached assets, optional registration
of the actual selected course, then dwell. Normal baseline demand2–5actions/s
and inter-journey dwell1.8–4.5s differ from crowd8–16actions/s and0.3–1.4s dwell.
Within-journey assets/API fetches stay quick. Bots sample persistent poll,
cache-bust or repeated crawling behavior rather than independent random URLs.
Mixed combines the actual role implementations. All rates remain <=20actions/s,
<=4clients,<=300s on test DB/loopback; feature formulas are unchanged.

Per-request behavior/version evidence remains outside X and is required for
v4 export/preparation. Role/behavior disagreement invalidates labels. Mixed
windows require >=2requests per role and >=10% share from each role. Old v2/v3
captures remain on disk but are explicitly excluded from new training rather
than silently mixed with v4 semantics. Training/Markov group isolation remains.

49 Node tests and2 Python audit tests PASS. New regression verifies that
registration follows selection of the same course, baseline/crowd share the
same legitimate journey while inter-journey dwell differs, and bot families
emit their actual repeated/cache-busting behavior. Additional tests cover
mixed-label minimum evidence and non-destructive exclusion of obsolete data.
Preparation also checks that each paired Flash intervention increases actual
request goodput over Normal in the same Gateway group. An explicitly failed
surge fixture is rejected. First real batch completed all12 scenario runs,
zero unjoined, and produced48eligible windows across3Gateway groups. Normal
goodput2.78–3.10rps versus Flash8.04–10.77rps, all paired surge checks passed.
Initial fixed-model sanity had only16train/16validation/16test rows, one group
each: tree test accuracy50%, RF75%, RF validation50%. These preliminary scores
are recorded rather than hidden. Four more short groups are being collected
with fixed code/model settings to check workload variation before completion.
First receipt `.local-backups/traffic-batches/batch-2d13b1b1-2b6d-4453-9fa9-fc3432a3bff8/result.json`.
Diagnostic scripts/results remain in `.local-backups/v4-sanity/`; no training
X/y export gate has been lowered for these small-model smoke diagnostics.

Final additional batch completed4more groups with seed1700,15s/scenario:
`.local-backups/traffic-batches/batch-2c98cf47-fe42-4574-8644-19fd2bcfab93/result.json`.
Across both batches:7groups/28runs/3879requests,95eligible windows,zero unjoined,
all Live cleanup:true/no capture errors. All7paired surge checks pass:
Normal1.80–4.06rps, Flash7.69–11.28rps. Training preparation still ready:false
because7<25groups and95<2400windows. Actual median Markov scores are Normal-.404,
Flash-.444,DDoS-3.441,Mixed-1.716, consistent with shared legitimate journeys and
different observed bot/mixed transitions. No feature values were edited.

Fixed sklearn models used the existing group split and Normal-train-only Markov
reference:63train rows/5groups,16validation/1group,16test/1group. Depth3 tree
scores100% on validation/test. RF(n100,depth6,minleaf2,seed42) test100%, but
validation75% accuracy/macro-F1 .667 and legitimate FPR50% (4Flash windows
predicted Mixed). These tiny held-outs are inconclusive and the RF failure is
retained in `.local-backups/v4-sanity/evaluation.json` alongside initial results.
No model settings were tuned after looking at these holdouts. No claim of
production DDoS detection or achieved report KPIs; XGBoost is absent locally.
Generator semantics/regression checks are corrected, while broader model and
independent-workload validation remain pending. Changes remain local/uncommitted.

## Generator shortcut audit — 2026-11-20

User supplied batch-4d77f51e-440f-4afb-b989-c89b0d813789 ZIP from a teammate.
Actual corpus: 3567 rows, 29 Gateway groups; train2272/19groups,
validation583/5groups, test712/5groups. All X files contain only the 12 numeric
features. No exact duplicate vector, session ID or Gateway group crosses splits.
Markov reference groups are entirely in train. Original training notebook is
absent, so its fitting/preprocessing procedure cannot be certified.

Independent sklearn depth3/minleaf5 tree fitted on train reproduces accuracy
and macro-F1=1 on both holdouts using h_ip, r_ip and l_markov. rho_ja4 is exactly
1 for every Normal row and .5 in the other three classes; m_cross is exactly0
in Normal/Flash and positive in DDoS/Mixed. A separate20-run shuffled-train-label
check averaged test accuracy .27851. Exact-vector uniqueness and group splitting
therefore did not prevent highly stereotyped workloads. Old ready:true checked
minimum coverage/provenance/variation, and missed these shortcuts.

Generator traffic-behavior.v3 changes the traffic itself: all classes sample
3–4 actual peer clients, Normal offered rate2–10 and other classes4–12 overlap,
both engines appear in each class, shared route/query/static/registration/Node-UA
profiles vary by seed, and both roles have nonzero pauses and burst variation.
One Node transport per population keeps its count independent of class.
Dispatch jitter preserves >=50ms spacing, max4clients/max300s limits, origin/
token restrictions and test-DB-only fixtures. Batch scenario order is shuffled
per Gateway group. Labels remain controlled scenario/role intent, not proof of
real attack saturation. No feature noise or retrospective CSV/label editing.

prepare-training now writes dataset-diagnostics.json with per-class ranges,
class-dependent constants, duplicate vectors and generator versions. Warnings
are descriptive rather than automatic rejection of genuine easy separation.
Existing v2 data remains readable and is identified separately by provenance.
New audit-training.py accepts a prepared training directory or batch ZIP,
checks X/y/group alignment/schema/overlap/Markov groups and optionally runs
train-only shallow/single-feature trees and shuffled-label baseline using
installed numpy/sklearn. It never refits on holdouts or overwrites reports.
Reproducible audit and original20-run evidence are local under
`.local-backups/dataset-audit-20261120/`.

45 Node tests and2 Python regression tests PASS, including overlapping scenario
profiles, both-role endpoint/UA use, variable pauses, mixed-version diagnostics,
ZIP/directory equivalence, label-in-X and row-misalignment refusal, and unchanged
fitted tree rules when only holdout labels change. Initial20s/scenario smoke
completed454requests/zero unjoined and cleaned fixtures, receipt
`.local-backups/traffic-batches/batch-75712e07-23e3-4007-9593-03f45bcd960d/result.json`.
Final-code10s/scenario smoke also completed169requests (Flash23, DDoS55,
Mixed48, Normal43), zero request errors/unjoined, cleanup:true, no remaining
Live/generator locks or app listeners. Receipt:
`.local-backups/traffic-batches/batch-ef634b9e-76b2-4934-a0a7-466d15bbe431/result.json`.
Both short batches intentionally return exit1 for insufficient local corpus,
with state:completed/error:null. Docker PostgreSQL started only for these checks
is stopped afterward. New independent
corpus collection and new holdout model evaluation remain pending; no model
quality improvement or real-world generalization is claimed. Changes are local.

## Training telemetry v2 — 2026-11-08

Implemented request-weighted GREASE, exact-query keyed hashes, raw HTTP/2
stream-start counting, per-IP rates/sequences, seconds-based IAT and full-body
upstream response timing. Missing observations remain missing. Stream starts
are not instantaneous concurrent streams; response timing includes body reads.
Controlled pre-scenario Chrome/Node calibration supplies bounded UA/H2 profiles.

The bounded generator now mixes real Chrome and Node transports across all four
classes, uses genuine loopback source-IP aliases through restricted CONNECT
tunnels, records request ground truth, and includes static/query/browsing flows.
New collect-dataset.cjs and prepare-training.cjs preserve raw audit files, verify
joins/hashes/provenance, split by independent Gateway group, fit Markov only on
Normal training groups, and gate training CSV exports. No missing-value filling,
forced report ranges, model fitting, dependency upgrades or main DB writes.

Validation: 42 Node tests, Go tests/vet, Linux Docker Go race tests, dashboard
lint/build and six UI tests passed. Real feature lab passed with 12 requests,
10 observed H2 streams and two actual peer IPs. Three-group and final one-group
batches completed all four scenarios with fixture cleanup. Final receipt:
`.local-backups/traffic-batches/batch-34d5266e-6fb6-464a-91bd-0e9f6273b46e/result.json`.
Across retained successful pilots: five independent groups, 34 eligible windows,
all 12 features numeric and varying, and >=50% Chrome legitimate traffic in
applicable classes. Gate remains ready:false: requires >=25 groups and >=2400
eligible five-second windows. Training X/y files are deliberately withheld.
This establishes controlled-lab implementation evidence, not target-rate attack
validation, Internet diversity, model quality, inference or K3s integration.
Earlier checkpoints below are historical and may describe superseded gaps.

## Windows PowerShell Live preflight fix — 2026-11-08

User startup failed before any real port check: Windows PowerShell 5.1 stripped
JavaScript quotes from the native `node -e` argument, producing SyntaxError and
a misleading occupied-port exception. `scripts/team-live.ps1` now pipes an ASCII
here-string into Node stdin, preserving source bytes. Real listen failures retain
their original message; only EADDRINUSE suggests stopping a conflicting service.
No dependency versions, database data or application behavior changed by this fix.

Regression `node --test scripts/tests/team-live-preflight.test.cjs` reproduces the
original SyntaxError (RED), then verifies the real preflight block under
`powershell.exe` with an occupied and a free ephemeral loopback port (GREEN).
`team-live.ps1 -CheckOnly` PASS after refreshing the invoking process PATH;
`git diff --check` PASS. Full `team-live.ps1` startup then PASS: lockfile installs,
team setup, PostgreSQL startup and native builds completed; runner reported Live
ready on5173 with Gateway18444/backend13001 and opened its isolated Chrome lab.
No registration was submitted for this startup fix. Live left running for the user;
stop with `node scripts/dashboard-live.cjs stop --team-db` (DB data retained).

## CSV tổng theo yêu cầu người dùng — 2026-11-06

Gộp4lượt người dùng thành .local-backups/traffic/training_total.csv:
20dòng/23cột, ID đầu tiên, window_label thứ hai, sau đó12feature và metadata.
Giữ16complete/4partial, giá trị thiếu, split_group_id và tham chiếu log từng nguồn.
Đọc lại CSV đối soát toàn bộ giá trị, ID và phân bố5dòng/mỗi lớp PASS.

## Four-scenario generators — 2026-11-06

Added scripts/generate-traffic.cjs, lib/traffic-plan.cjs and3regressiontests.
All roles use installed Chrome1.64.1Playwright driver, directHTTPS/H2; human
thinktime500–1500ms, read/register workflow on ownedtestfixtures, bots repeatreads.
No remote-target input. Runner --traffic-lab requires --test-db and raises only
opt-in browser actionbound300/10s; default30/10s remains. Gatewayratebound test
checks both modes including refusal atlimit+1.8inflight guard retained.
Smoke10s each:
Normal traffic-a8f2eef8-df77-4c21-84be-8a49e6384b09:9requests(7x200,2x201).
Flash traffic-ff7e5d96-49d5-43ee-81cf-ae7dceddc43c:41requests(33x200,8x201).
DDoS traffic-8d695b60-3ad6-478c-970b-ace77ca05a6c:77requests(all200).
Mixed traffic-cdb4abf5-a78c-431b-91e6-ba99d8df29ce:77requests(73x200,4x201),
19legitimate/58attack recorded separately. All4 have0errors/0unjoined and3CSVrows,
including finalpartial. Stop test traffic-2369d02c-c9e0-41d0-baa7-c59773f947ba
interrupted cleanly with15requests,0unjoined. SourceLive1793932379439 stopped,
cleanup:true/no collectorError, bothgenerator/Live locksabsent. No mainDBwrites.
30Node regressionsPASS; Gotests3.573s/vet/race4.291s/buildPASS; syntax/diffPASS.
Final scheduler rounding and incomplete-join failure handling were reviewed;
Node regressions rerun in final verification. README/FEATURE_SPEC/API contract
and ARCHITECTURE record usage, labels, boundaries and collection limitations.
Each run has isolateddataset/groundtruth. split_group_id retains sharedLive group
to prevent leakage when reusing one runner. Default Markovfixture is not copied.
Onlypilot implemented; bulk varieddata/training and distributedIP topology pending.
No commit/push.

## M2 v1 acceptance — user GUI and crash recovery (2026-11-06)

User screenshot/transcript and retained session1793931659689 prove201/409HTTP2,
numeric12features in eligible windows,closed39rows,cleanup:true,0duplicates,
0latecompletions,0malformedlines,no collectorError and removed lock. Markov is
verification-uniform-v1 fixture, probabilities0.25; not training observations.
Agent replay of exact end2026-11-06T02:24:14.638Z matches original SHA256
a64040776ee3f92cdfebe84393ccdcc809cd77e87823fd596dc93f2d97131663.
Added scripts/tests/collector-crash.cjs. Actual isolated Node worker SIGKILL,
two durable events plus damaged tail recovered; stale CSV replaced and second
replay identical. Evidence .local-backups/m2/crash-1793931943854/recovery-result.json.
NoLive/DB/browser actions in this follow-up. M2-01/02 bounded lab v1 acceptance
complete; keep narrow fingerprints,100k-event/1hour limits and fixture caveats.
Next user-owned work is scenario collection and session-aware training/reference
preparation. Earlier IN_PROGRESS/GUI-stop notes below are historical.

## M2 GUI verification and capture completion — 2026-11-06

Computer-use skill applied through node_repl/@oai/sky. GUI session1793930731964
registered201 then duplicate409 with HTTP/2.0; real JA4/H2 events and periodic CSV
recorded. cleanup:true,67rows. Initial expired-cert attempt1793930635999 and
compile-failure attempt1793930708285 cleaned up. Test runner now creates own cert.
Added bounded UA family and numeric GREASE fields, exact reference profiles from
known GUI Chrome, optional versioned Markov fixture/train reference and four-class
label config. Reference snapshots stay with session. Added atomic manifest,
overwrite refusal, malformed-IP filtering and late-completion reporting.
Second session1793931318740 has11CSVrows, profile version and Markov fixture
recorded, cleanup:true. Computer Use refused further UI actions because it could
not confidently determine current Chrome URL. No more UI input was attempted.
Loopback integration feature-lab-1793931296098 PASS:12requests,2peerIPs,10H2
streams/clientIDs reconciled, query/static/upstream signals. First lab attempt
had a client ready-event timing assertion; corrected by reading ID on response.
8feature+5adapter tests PASS; Go tests3.438s/vet/race4.322s/build PASS.
All ownLive processes stopped; session.lock absent. No mainDBwrites/commit/push.
Still IN_PROGRESS: secondGUI/reference end-to-end and hard-kill recovery proof.
Native configured certificate remains expired; test mode has isolated valid pair.

## M2 pilot implementation — 2026-11-06

Added scripts/lib/feature-window.cjs, scripts/replay-features.cjs and4tests;
runner writes per-session dataset/events.jsonl, manifest.json and windows.csv.
Telemetry adds upstream timer/query presence/static flag and TLS cipher/extension
GREASE. FEATURE_SPEC records formulas, caps and remaining gaps. 23 Node tests PASS
outside sandbox (Windows temp rename initially EPERM); Go test/vet/build PASS
outside sandbox after schema assertion updated from19to22 and new fields asserted.
Initial sandbox Go test session did not return output; no PASS inferred from it.
No real browser/DB/traffic startup. M2 remains IN_PROGRESS: m_cross reference/UA,
all-source GREASE, stream reconciliation and two-session/crash pilot pending.
Pinned incremental skill fetch failed via web cache; repository guidance used.
No commit/push. Next implement and verify the remaining capture/reference gaps
before claiming a12-feature training-ready collector.

## 06/11/2026 — lập kế hoạch M2

Đã cập nhật kế hoạch M2-01/M2-02 sau phản biện ở đầu `tasks/current.md`: đơn vị phân loại là cửa sổ traffic bốn lớp, coverage theo đối tượng đo, CSV riêng mỗi phiên Live, đối soát/replay và phục hồi. Đầu ra dự kiến gồm bảng kiểm chứng 12 feature cùng mẫu CSV từ pilot nhỏ. Người dùng phụ trách thu đại trà và train. Hiện mới sửa kế hoạch. Bước triển khai đầu tiên là chốt hợp đồng cửa sổ và fixture IP/route trong FEATURE_SPEC.

## TEAM-LIVE complete prerequisites (2026-11-05)

Recipient's missing Go error showed setup guidance needed one complete checklist.
README now lists Windows/PowerShell, Git for clone, Node/npm>=22.19, Go>=1.27.3,
Chrome in Program Files, Docker Desktop+Compose v2/WSL2/Linux engine, refreshed
PATH, network access and reserved ports. No host PostgreSQL/extra CLIs required.
team-live now collects missing commands/version/Chrome/Docker errors together
before any installation/startup. `-CheckOnly` exits after read-only preflight.
Verification: scripts/tests/team-preflight.test.ps1 (isolated mocked PowerShell
scenarios: all tools missing; old Node/Go+Windows engine; success without any
install/start) PASS; PowerShell AST parse and git diff --check PASS. No actual
tool install, Docker runtime/startup or DB actions. Fresh-machine full Live flow
still unverified. No commit/push in this follow-up.

## TEAM-LIVE portable native runner prepared (2026-11-05)

User shared Git URL and wants recipients to run the same Live journey as
`node scripts/dashboard-live.cjs` on the author's machine. Recipient previously
failed on missing backend dependencies, then backend/.env; Docker UI was mock.
Added `scripts/team-live.ps1`: checks Windows prerequisites/free lab ports,
installs locked host dependencies, invokes existing team env/cert setup, starts
only Compose PostgreSQL and waits for TCP readiness (30 attempts/2seconds).
Then `--team-db` runs the existing native Live stack against loopback15433 with
TEAM_APP_PASSWORD and matching team TLS pair; no backend/.env copying/rewriting.
Default native5432 and gateway pair remain selected without the new flag.
Wrapper stop requests owned Live shutdown; DB/data remain until team.ps1 stop.

Validation: `node --test scripts/tests/dashboard-config.test.cjs
scripts/tests/dashboard-data.test.cjs dashboard/server/live-adapter.test.cjs`
13PASS; `node --check scripts/dashboard-live.cjs`, PowerShell AST parse of
team-live.ps1, and `git diff --check` PASS. Tests cover missing env/cert,
mode isolation, forbidden remote/native-port switch, placeholders, legacy TLS.
No Docker/service/DB runtime actions, application build, fresh-clone rehearsal,
actual registration/persistence/H2 observation on this new mode. Thus prepared,
not end-to-end verified. Full app lint/typecheck/build not rerun: only launcher,
config and docs changed; relevant scripts have syntax/tests, not a root lint job.
Pinned incremental skill retrieval failed (web cache miss and shell DNS failure);
used repository guidance without claiming skill application. GitHub page retrieval
also failed; changes reflect local source only. No commit/push. README/dashboard
guide/DEPLOYMENT/ARCHITECTURE updated; M2 and academic acceptance remain open.

TEAM-HANDOFF source package prepared (2026-11-01), user asked to stop excessive
verification. Added Windows scripts/team.ps1 setup/start/stop/status/logs, local
certificate generator and .env.team.example. New checkouts generate their own
secrets/cert; existing .env.team without TLS override preserves old cert mounts.
No Docker/test/smoke/rehearsal run. Source-only ZIP excludes secrets/dependencies/
builds/captures/backups. README explicitly records Docker dashboard preview-only,
Live integration pending; not a complete end-to-end release. No commit/push.


## TEAM-UI01 user container build PASS (2026-11-01)

User attachment e105f0ad-4964-48b4-ae36-aa0c4e6a23ea/Pasted text.txt shows dashboard
npmci/build/image export PASS and container healthy on127.0.0.1:5173. Four services
are running; postgres/backend/dashboard healthy, Gateway running (no container
healthcheck). This proves built SPA HTTP response, not actual browser route or
Live integration. User browser ambient URL is /dashboard; no rendered UI audit
performed here. Next TEAM-UI02: portable Live backend/Gateway API + telemetry
adapter/certificate handling with direct Chrome→Gateway preserved. Current image
remains static/mock; packaging and clean-clone handoff are not complete.
No agent runtime actions/tests or commit/push this evidence turn.


## TEAM-UI01 — container preview prepared, user build pending (2026-11-01)

User transcript confirms Compose API write201→backendrestart→count1/seats59→
duplicate409 for TEAM_DEMO001/course1. This is an actual write to Docker dacn2;
no agent DB/runtime actions or independent verification in this turn.

Added dashboard Dockerfile/allowlist context and Compose dashboard service at
host127.0.0.1:5173. Multi-stage pinned Node24, nonroot; built SPA served by Vite
preview for local team development only. No Live metadata/adapter injected:
Mock remains visibly labeled; Live remains unavailable. Health only verifies
UI serving, not Gateway/backend integration. Runtime includes Vite development
dependencies intentionally; no production hosting or hot reload claim. Source
edits require image rebuild. User build/browser checks pending; next implement
portable Live adapter/telemetry/auth/certificate wiring, then clean-clone setup.
No native runner used inside container; native runner still targets Windows DB.


## TEAM-GW02 user smoke PASS (2026-11-01)

User supplied Docker build/ps/curl transcript: Gateway image build PASS on
Go1.27.3-bookworm index d9b6a1beb9474adc2a1ce842573639b44b2a0dd49b6669f51d3821baf9ec37c9.
postgres/backend healthy; gateway started and actual certificate-verified HTTPS
GET /gateway/health returned dacn2-gateway ok; /courses returned5seed courses.
This confirms local Gatewaycontainer→backendcontainer→PostgreSQLcontainer read
path. No Compose write/restart persistence/browserH2/fingerprint/dashboard proof
in this transcript. No agent runtime actions/tests; evidence read from user
attachment e5d4b716-9ffd-4c1d-a3a9-49fcb9a90730/Pasted text.txt.
Team packaging remains incomplete: portable certificate/env/bootstrap procedure,
container dashboard/telemetry/browser integration and clean-clone rehearsal
pending. Native dashboard runner still targets Windows PG, not Compose.

## TEAM-GW02 — Gateway container prepared, user build pending (2026-11-01)

User reports TEAM-GW01 go test PASS3.419s and go vet no diagnostics. Added
Gateway Dockerfile and allowlist .dockerignore; official Go1.27.3-bookworm tag
verified against Docker Hub, matching go.mod. Static CGO0 runtime scratch, UID65534,
no certificate/private key embedded. Compose adds gateway→backend, depends healthy,
only127.0.0.1:18445 published; existing cert/key mounted read-only with
create_host_path:false. Readonly runtime/dropcaps/no-new-privileges. No agent
build/test/start performed: user runs build and certificate-verified GET smoke.
Docker Desktop file readability still unverified; Linux teams must grant only
appropriate read access to mounted key for container UID. Current cert is local;
new member certificate generation and dashboard integration are later steps.


## TEAM-GW01 — config ready, user tests pending (2026-11-01)

User delegated only Gateway config edit and will run tests. Moved the user's
partially inserted networkMode block inside readGatewayConfig; added opt-in
compose-team with exact0.0.0.0:8443 listener and http://backend:3000[/] upstream.
Other HTTP origin restrictions and native loopback defaults remain. Unknown
mode refused without echoing input. Added config boundary tests, preserving
existing assertions; fixed old getenv stub that returned listener text for any
unknown key. gofmt/diff whitespace check done; no tests/vet/build run by agent.
No Docker/runtime/DB/cert/Compose changes. User-supplied evidence previously
shows team PostgreSQL+backend healthy and5courses read; not reverified here.
Gateway Dockerfile and Compose integration still pending. No commit/push.


Cập nhật: 01/11/2026 (Asia/Bangkok). **M1 hoàn thành trong phạm vi lab local đã kiểm chứng.** Cluster giữ STOPPED, M2 chưa bắt đầu. Tracker duy nhất: tasks/current.md.

## CLEAN-02 COMPLETE — code organization and disposable artifacts (2026-11-01)

- User requested code cleanup/folder organization and a short code explanation.
  M1 remains local complete; this is maintenance, not M2 implementation.
- Scripts entrypoints remain at scripts/ so dashboard-live/backend-lab/integration/
  benchmark commands are unchanged. Shared modules moved to scripts/lib/;
  script regressions moved to scripts/tests/. Runtime/test imports and current
  README/deployment commands updated. Local reproducibility helpers referencing
  the moved modules updated; historical checkpoints retain their old paths.
- Removed unreachable mock=false branches inside MockDemo, which only renders
  in mock mode. Existing tests preserved. Backend/Gateway source, schema,
  dependencies/env/cert/DB data and K3s resource settings unchanged.
- Deleted1765 disposable files/726.15MiB: profiles from stopped clean UI sessions,
  old session Gateway binaries, duplicate backend image archives (same SHA256).
  Kept newest session binary, each distinct backend archive, PostgreSQL archive,
  tools, source backups/DB backups/captures/logs/results/screenshots/kubeconfig.
  Verified558 retained backup/evidence files by SHA256. Manifest:
  .local-backups/cleanup-20261101/result.json. Initial count double-enumerated
  individual file targets; corrected manifest, no additional deletion.
- Verification: frontend build/typecheck/lint+6React tests PASS;14Node tests PASS
  (scripts/tests/dashboard-data.test.cjs, scripts/tests/lab-command.test.cjs,
  dashboard/server/live-adapter.test.cjs);4staticChrome tests PASS; actualChrome
  directHTTPS/H2 registration201/duplicate-full409/fingerprints/features/axe/
  responsive PASS. QA session1793533492197 stopped cleanup:true (DBhash unchanged).
  Entrypoint/import syntax and module moves reviewed. No new cluster/load,
  full Go/backend suites, hosted CI, model/dataset or production validation.
- Root README now has Vietnamese folder map, key-file responsibilities and
  reading order. Used code-simplification guidance at project pin eb07f19f...
  (web fetch succeeded after shell DNS failure). No commit/push; previous local
  changes preserved. User self-runs node scripts/dashboard-live.cjs.

## UI-03c COMPLETE — lưu demo lâu dài và giải thích feature (01/11/2026)

- User chọn chỉ bước1–2; bước3 thu dataset/CSV làm sau. Default
  `node scripts/dashboard-live.cjs` nay dùng `dacn2`, lấy5môn canonical có sẵn,
  giữ ID/môn/đăng ký/số chỗ qua stop/start. Không insert fixture hoặc DELETE dữ
  liệu nghiệp vụ trong mode này; không đổi backend/.env, schema, grants hoặc
  Gateway/AI source. Không có lệnh reset trong slice. Stop chỉ dừng dịch vụ.
- `--test-db` giữ lifecycle QA fixture trong dacn2_test; live write test kiểm tra
  DB trước mọi POST. Setup fixture có transaction; cleanup kiểm ownership trước
  DELETE. Snapshot/UI ghi đúng DB và persistent, native mode vẫn không K3s.
- Dấu vân tay có2view: tín hiệu kết nối với đủ4JA4, H2 SETTINGS/window/priority/
  pseudo-order/Akamai text+hash và request liên quan; danh mục12feature tìm kiếm
  được, mỗi mục có ý nghĩa/đơn vị dự kiến/nguồn/lý do chưa tính. Metadata được
  allowlist+bounded; missing khác0/[]; TLS versions/ALPN/GREASE chưa có trường
  structured UI nên ghi unavailable. 12giá trị aggregate đều chưa triển khai;
  không lấy Gateway total latency làm t_up. Metadata CSV chỉ giải thích dự kiến.
- Verification: frontend typecheck/build/lint PASS;6RTL PASS;5adapter+3data-lifecycle
  regression PASS;4static Chrome tests PASS (3routes×3viewports, axe/theme/keyboard).
  Actual Chrome direct HTTPS/H2/testDB PASS201/duplicate409/full409, all4JA4/rawH2,
  feature12items/t_up reason, axe/nooverflow, screenshots1366/1920/390.
  QA sessions1793531606009 và1793531833818 stop cleanup:true, cả2DBhash giữ nguyên.
  Một lần rerun trên fixture1chỗ đã dùng hết trả409 đúng thiết kế; rerun phiên sạch PASS.
- Evidence main read-only: .local-backups/ui03c/main-readonly-1793531917813/result.json,
 2lần runner main start/stop có stable5courses/seats, database=dacn2/persistent=true,
  before/after hashes cả2DBkhớp. Không automated POST vào DBchính.
  Evidence retention: .local-backups/ui03c/retention-testdb-1793531993898/result.json:
  API201→backendstop→nhánh persistent cleanup không DELETE→restart đọc count1/
  duplicate409. Chỉ dùng testDB fixture, cleanup:true/hashkhớp. Điều này kiểm
  chứng lưu đăng ký thật qua restart mà không thêm bản ghi QA vào dacn2.
- Sandbox initial DBconnect EACCES và Vitest temp EPERM; rerun ngoài sandbox PASS.
  Skill incremental-implementation pinned không tải được (DNS/cachemiss), không
  claim đã áp dụng mới. Dùng project rules/checks. Tất cả phiênQA/mainproof đã
  stop; user tự chạy lệnh default để mở Chrome demo. UI-02/K3sUI/M2 chưa bắt đầu;
  hostedCI/academicacceptance vẫn pending. Không commit/push hoặc phát tải.
  Screenshots đã xem desktop signals/mobile features, giữ tại .local-backups/ui03c/screenshots/.
  Các checkpoint dacn2_test/fixture cleanup bên dưới là lịch sử UI-03b.

## Đọc trước ở chat mới — điểm dừng hiện tại

- **Checkpoint dừng theo yêu cầu user (31/10/2026):** chỉ cập nhật tài liệu, không triển khai phần mới. User đã tự demo UI-03b thành công: POST đăng ký HTTP 201, request `21110074ce07868d4cf1f0e0ef2330f7-18`, connection 3, HTTP/2.0; nhật ký cùng connection có GET 200 và POST 201. Dấu vân tay cùng connection: JA4 `t13i1516h2_8daaf6152771_cb7bf5808d99`, H2 `headers_observed`, Akamai `52d84b11737d980aef856699f885ca86`. Evidence là ảnh/log user gửi trong chat; đây là xác nhận thao tác thủ công, không phải một lượt automated test mới.
- **Dữ liệu demo:** đăng ký được ghi thật vào PostgreSQL `dacn2_test`, không ghi vào DB demo `dacn2`. Mỗi phiên tạo 3 môn thử riêng; dừng đúng cách sẽ dọn môn và đăng ký thuộc phiên. Vì phiên sau có course ID mới nên `DEMO001` có thể đăng ký lại; cùng mã/cùng môn trong một phiên trả 409. Chưa triển khai lưu đăng ký demo lâu dài; telemetry hiện phục vụ log/SSE theo phiên, chưa phải kho dữ liệu train hoàn chỉnh.
- **Trạng thái bàn giao lần dừng này:** không thấy `.local-backups/ui-live/session.lock` khi kiểm tra; không kiểm tra listener toàn máy nên không khẳng định mọi tiến trình đã dừng. Không khởi động hay dừng thêm tiến trình. Giữ nguyên mọi thay đổi local, không stage/commit/push. UI-02 animation, tích hợp dashboard với K3s và M2 chưa thực hiện. Lần sau đọc checkpoint này và tracker, đề xuất mã task/mục đích/phạm vi rồi chờ user chọn người làm trước phần triển khai tiếp theo. Không chạy lại test cho thay đổi tài liệu này.

- **UI-03b COMPLETE (31/10/2026):** user chọn Chrome→Gateway trực tiếp. Chỉnh Gateway có opt-in browser_lab CORS exact127.0.0.1:5173 +ephemeralsession/fixture/1KiB4s/30actions10s/8inflight, khôngforwardtoken. Defaultoff giữ native/K3s cũ. Thêm gateway_tls/gateway_h2 JSON chungconnection_id và gateway_request.protocol (schema1additive19fields). TLS listener cloneconfig perconnection đểjoinđúngID. Không sửa thuật toánJA4/H2, Backend/AI/.env/cert/key hoặc truststore.
- **Đường chạy UI-03b:** Chrome→HTTPS18444→NestJS Windows13001→dacn2_test. Vite5173 chỉUI/SSE; /api/live/courses bịdisable404, fetch điHTTPS trực tiếp. Script cũ tự mởChrome lab profile riêng, cho phép duy nhấtSPKIcertlab; kiểmtra dates/SAN trướcchạy, không ignoremọiHTTPS hay disablewebsecurity. Đây là exceptioncertlab, khôngtrustPKI production. Meta chứasessioncapabilitylocal, khônglog/argv. --no-browser đểQA. UI ghi Chrome trực tiếp, kết quả/journal cóconnection/protocol; fingerprinttab join requestIDs theoTLS/H2connection, giữmissing reason.
- **Evidence UI-03b:** .local-backups/ui-live/1793443487111/direct-proof.json: POST201/HTTP2.0/request9c3532b5c7c603f0187a6d3a4214b0a5-16/connection3/JA4t13i1516h2_8daaf6152771_cb7bf5808d99/H2headers_observed/Akamai52d84b11737d980aef856699f885ca86. ChromeCDP assertedprotocolh2/direct18444/zeroViteAPIproxy. Realbrowser success/duplicate/full/ID/privacy/axePASS; screenshots samefolder/screenshots. Go fulltests/vet/racePASS; frontendbuild/lint/5RTL/4adapter/4staticChromePASS. GUIChrome automaticlaunch session1793443711377 observedHTTP2/sameJA4H2; stopcleanup:true. Proxyuseroldsession1793442391708cleaned beforemigration; QA3487111and3711377cleaned hashesdemo5/3/test5/0khớp. Testsequencesadvance. Backup preedit .local-backups/ui03b-before/.
- **Runtime mới nhất:** mọi phiênUI-03b do agent mở đãstop, khônggiữserverđểuser tựchạy. Root node scripts/dashboard-live.cjs tự mở2tabChrome lab; dùng cửa sổnày, Chromechính cóthểtừchốicertselfsigned. Ctrl+C hoặc node scripts/dashboard-live.cjs stop dọn. ChưaUI-02 animation/K3sUIscope/AI/policy/load. Không commit/push; giữ toàn bộ local. Tài liệuhiện tại API_CONTRACT/DATA_MAPPING/ARCHITECTURE/DEPLOYMENT/dashboardREADME cập nhật; notesproxy/runtime phía dưới là lịch sử.

- **Mới nhất — user yêu cầu tự chạy:** đã dừng phiên1793441648186/exec43948 bằng stop command. Cleanup:true, demo5/3/test5/0 và hasheskhớp trước/sau; lockđãgỡ, cổng5173/13001/18444khôngcònlistener. Không còn dashboard/backend/Gateway do phiên này mở. Giữ PostgreSQL Windows của người dùng. User tự chạy root `node scripts/dashboard-live.cjs`, không cần npm start/go run riêng. Note “runtime đang chạy” bên dưới là lịch sử.

- **Runtime bàn giao UI-03:** phiên sạch1793441648186 đang chạy (exec43948), http://127.0.0.1:5173/demo và /dashboard. Snapshot kiểm tra source=live, gatewayHealth=true, backendHealth=true, database=dacn2_test, backendMode=native-test-db, events0 trước thao tác người dùng, readyPods=null. Không chạy thêm Vite5173. Dừng root `node scripts/dashboard-live.cjs stop`; đợi Cleanup:true. Phiên đang mở có3fixture riêng cho user, chưa cleanup vì còn phục vụ demo. Các phiênQA trước đều cleanup:true. Sau chỉnh cuối, build/lint/5RTL/3adapter/4staticChromePASS; actualChrome testPASS trước formatting, screenshots đã giữ ở evidence. Gateway/Backend source không đổi, scripts/backend-lab.cjs diff là RAM change cũ.

- **UI-03 native-proxy live slice COMPLETE (31/10/2026):** user yêu cầu kết nối backend/Gateway. Thêm scripts/dashboard-live.cjs và dashboard/server/live-adapter.cjs, hook/client SSE và giao diện đăng ký/metrics/events/JA4 thật. Không sửa Gateway/Backend/AI source, không đổi.env/CORS/K3s, không dependency mới. Phiên riêng web5173→proxy→Gateway18444→NestJS Windows13001→dacn2_test;3fixture20/20/1chỗ chỉ ghi test DB. Native scope +proxy JA4 ghi rõ trên UI; AI/policy/K3sReady/autoscale unavailable; không phát tải. User chọn tích hợp này trước UI-02; animation vẫn chưa làm.
- **Evidence UI-03:** actual Chrome flow PASS201/duplicate409/full409/ID/seats/journal/privacy/JA4/proxy label, axe và no-horizontal-scroll.3lượt kiểm chứng session1793441044936,1793441233764,1793441322759đã stop cleanup:true, demo5/3/test5/0 hasheskhớp; test sequencesadvance. Latest screenshots copy .local-backups/ui-live/1793441322759/screenshots/. Build/lint/5RTL/3adaptertests và4staticChromePASS; thêm realChrome test riêngPASS. Sửa tràn nền khi axe/focuscuộn container. Các kiểm tra cuối ghi ở note tiếp theo nếu có; không tuyên bố hostedCI/15minstability.
- **Cách tiếp tục:** root `node scripts/dashboard-live.cjs`, mở /demo và /dashboard trên127.0.0.1:5173. `node scripts/dashboard-live.cjs stop` (hoặcCtrl+C) yêu cầu đúng phiên dừng/cleanup; đóng tab không dừng. Không chạy staticVite cùngcổng. Singleton lock/busyportrefuse; không killuserprocess. Nếu forcekill/crash cònlock, cần kiểm tra result/process/fixture trước dọn, khôngauto-adopt. Proxy không bảo toàn browserTLS nên không dùng làm browserdataset; future directCORS/cert/K3s thuộc UI-03 còn lại. Bảngmapping/APIcontract/architecture/deployment/README cập nhật.

- **Runtime mới nhất:** frontend tiếng Việt đang chạy127.0.0.1:5173 (exec75835); mở /dashboard và refresh để xem. Không chạy thêm server cùng cổng. Các phiên79419/UI-01 và browser webServer đã dừng.

- **UI-01a COMPLETE — tiếng Việt & bố cục gọn:** user yêu cầu đổi tiếng Anh, tăng chữ và giảm scroll. Đã Việt hoá nhãn/ARIA/trạng thái/fixture, lang=vi, font Segoe UI/Arial; chữ nội dung/điều khiển khoảng13–15px, tên môn20–21px, tiêu đề26–34px. Tổng quan gom Sơ đồ/Lưu lượng/Nhật ký/Dấu vân tay vào tab có phím mũi tên/Home/End, thông tin phụ ở details, danh sách môn dạng hàng desktop. Không đổi API hay nguồn Live. Các phép đo mặc định Chrome:1920×1080 cả3trang cao1080px, 1366×768 cao816/828/837px; tổng quan cũ1738px→816px. Mobile vẫn cuộn tự nhiên1512/1625/1801px. Không ép overflow hidden để giấu nội dung.
- **Kiểm chứng UI-01a:** build/typecheck/lint PASS;5 RTL tests (thêm keyboard/tab) và4 Chrome tests PASS;9 ảnh mới trong dashboard/test-results/, đã xem tổng quan desktop/mobile và demo/simulation desktop. Axe/no-horizontal-overflow/no-API/no-JSerror, giới hạn chiều cao desktop≤1.25viewport, langvi/theme/motion/Live-unavailable kiểm chứng. Không dependency mới, không sửa Gateway/Backend/AI hoặc bật tải. Chuỗi dịch tự động ban đầu đụng tên identifier, đã khôi phục tên component/import trước build; tất cả kiểm tra cuối PASS. Tiếp theo UI-02 vẫn chờ user chọn. Runtime frontend sẽ bật lại loopback5173 sau browser tests; phiên79419 cũ đã dừng.

- **Runtime UI-01 khi bàn giao:** Vite dev server đang chạy loopback127.0.0.1:5173 (phiên exec79419), mở /dashboard để xem ngay; không chạy thêm npm run dev trên cùng cổng. Chỉ server frontend được bật trong phiên này; trạng thái cluster/DB không được đo lại. Lần khởi động thủ công sau dùng dashboard/README.md; Ctrl+C dừng nếu chạy trong terminal của bạn.

- **UI-01 COMPLETE (31/10/2026):** user chọn “ok làm đi” sau đề xuất UI-01. Đã tạo dashboard/ React/Vite/TS/Tailwind, 3 route /dashboard, /demo, /dashboard/simulation; glass sáng/dark, mobile menu, reduced motion, trạng thái loading/empty/offline. Mock Design/SIMULATED DATA rõ; Live ẩn fixture và hiện unavailable. Form chỉ preview, không POST/không báo201 giả; simulation Start/Stop khoá. Sơ đồ/biểu đồ static, chưa UI-02. Chỉ frontend mới +docs; giữ nguyên thay đổi local trước phiên; không sửa Gateway/Backend/AI, không bật K3s/phát tải/commit/push.
- **Kiểm chứng UI-01:** typecheck/build/lint PASS,4 RTL tests PASS,4 Chrome Playwright tests PASS;9 screenshot (3 route ×1920×1080/1366×768/390×844) tại dashboard/test-results/ignored. Đã xem ảnh desktop overview và mobile demo; axe light3routes/darkoverview không violation, không overflow/JSerror/APIcall, navigation/keyboard/theme/motion/Live kiểm chứng. Sandbox Vitest cache ban đầu EPERM, chạy ngoài sandbox PASS. npm audit0 sau nâng các bản vá và minimatch11.0.1 override; lockfile exact. Initial import/type/dependency errors đã sửa, không bỏ assertions. Chưa có CI hosted hay15min stability (UI-05). Skill incremental-implementation pinned eb07f19f… đã đọc qua HTTPS và áp dụng verification, project rules ưu tiên không tự commit.
- **Tiếp tục:** chạy `cd D:\DACN2\dashboard; npm run dev`, mở loopback5173, không cần Docker/PostgreSQL cho UI-01. Hướng dẫn dashboard/README.md và DEPLOYMENT.md. Next đề xuất UI-02 bounded animated topology theo spec, chờ user chọn. UI-03 còn thiếu CORS/cert và stream, fingerprint correlation; AI/policy/scale/controller vẫn unavailable. Không tự bắt đầu UI-02.

- **UI-00 COMPLETE (31/10/2026, documentation gate):** user yêu cầu audit/lập kế hoạch Glassmorphism; dừng trước UI-01. File yêu cầu DASHBOARD_DESIGN_SPEC.md ban đầu thiếu; đã đọc bản có sẵn DACN2_GLASS_SECURITY_DASHBOARD_SPEC.md, giữ nguyên bản user và thêm entry link. Đối chiếu PRODUCT/REQUIREMENTS/master plan, API/FEATURE_SPEC, ARCHITECTURE/DEPLOYMENT/checkpoint, controllers/bootstrap/Gateway telemetry/config/manifest/scripts. Chưa có frontend/AI/stream/controller. Đã thêm DASHBOARD_DATA_MAPPING.md, note kiến trúc vào ARCHITECTURE và tasks/current mục Dashboard UI work. Một app dashboard/ React/Vite/TS, ba route demo/overview/simulation; pearl glass, motion có giới hạn; Live/Replay/Mock Design tách rõ. Chưa cài package, chưa tạo UI, chưa sửa Gateway/Backend/AI, chưa bật runtime/phát tải. UI-00 không thay Prometheus/Grafana hay đánh dấu M2–M5 xong.
- **Các gap UI phải giữ:** CORS/TLS browser chưa hỗ trợ/kiểm chứng; log stdout không phải SSE/API; JA4 không có connection_id nên không join client giả; completion/attempted không đủ Incoming/Admitted/Blocked RPS. Null Akamai phải giữ reason. AI/block/challenge/scale unavailable. Vite/BFF proxy đổi fingerprint client quan sát được; hướng direct browser→Gateway cần scope riêng UI-03. Adapter local read-only mới là đề xuất. Không đưa kubeconfig/secrets vào UI. Tải lab UI-04 cần controller server-side/kill switch và test; không biến benchmark thành API web.
- **Xác minh UI-00:** source và contract audit, recorded integration .local-backups/m105h/1793436025955 PASS82.57s/20events/cleanup/clusterStopped; không có runtime check mới hoặc bằng chứng khởi động ở đúng3GiB. Kiểm tra docs/link/diff; không chạy app tests cho docs-only, không có screenshot UI vì chưa triển khai. Pinned planning skill fetch cache miss, không claim mới load/applied. Không commit/push; giữ thay đổi local trước phiên (backend-lab/DEPLOYMENT/PROGRESS/current và original dashboard spec). **Next UI-01:** mô tả design system/static3routes và chờ user chọn “bạn làm”/“tôi làm”; không tự tiến hành. Chi tiết backlog chỉ ở tasks/current, checkpoint chỉ PROGRESS, không tạo DASHBOARD_PROGRESS.md trùng lặp.

- **M1-RAM01 (31/10/2026):** user yêu cầu hạ ngưỡng RAM. `scripts/backend-lab.cjs` đổi preflight 5→3 GiB; integration/benchmark dùng chung helper nên áp dụng ngưỡng mới. Giữ dừng khẩn cấp dưới1GiB, quotas và cleanup. Đây là reserve thử nghiệm chưa đo minimum; chưa xác nhận lab chạy ổn khi khởi động ở3GiB. Điều kiện/evidence5GiB và probe cũ giữ nguyên lịch sử; demo hiện tại dùng `scripts/m1-integration.cjs`. Không tự khởi động cluster/phát tải.

- **Kiểm tra sau CLEAN-01:** backend build/8 unit và 6 child-process regression tests PASS; git diff --check PASS. Go test không hoàn tất trong lượt kiểm tra, đã ngắt cả lượt thường và lượt đặt timeout test 30s; chưa xác định nguyên nhân, không báo PASS mới. Docker engine chưa chạy nên không chạy K3s/integration/E2E/benchmark lại. Không đổi source ứng dụng hoặc xoá file tracked.

- **CLEAN-01 (31/10/2026):** rà soát toàn workspace, xoá 62.519 file sinh tự động (~997,66 MiB): 8 bản `backend-amd64.tar` có SHA256 giống bản mới nhất được giữ lại, 2 bộ `node_modules` của rehearsal M0-02b và 2 profile Chrome capture tạm. Đã kiểm tra đường dẫn/reparse point trước xoá và đối chiếu hash 381 file được bảo vệ sau xoá. Giữ nguyên source/tests, dependency backend đang dùng, env/cert/key, backup DB/source, capture/log/result, công cụ, private kubeconfig, binary demo và một archive backend + archive PostgreSQL (Docker chưa chạy nên chưa xác minh image cache). Workspace còn ~632 MiB; `.local-backups/cleanup-20261031/result.json` ghi danh sách đã xoá. Source Git không bị xoá; không commit/push. Scripts sẽ sinh lại archive/profile khi chạy; rehearsal cần `npm ci` nếu muốn chạy lại bản sao cũ.

- **Mới nhất — user tự chạy demo M1 PASS (30/10/2026):** transcript mới và file `.local-backups/m105h/1793369445009/result.json` đã đối chiếu: pass:true/83.996s, HTTP2h2/200;19HTTP1+1H2=20completionevents, requestIDs có. Đọc/ghi fixture trong dacn2_test, invalid400/success201/duplicate-full409, last-seat/duplicate concurrentrace và backend0→1 recovery PASS. Các502 xuất hiện đúng giai đoạn Recreate/Service propagation và backenddown, sau đó200; không phải lỗi cuối lượt. backendRestored DB_NAME=dacn2/replicas1, fixtureCleanup:true, demo5courses/3registrations/test5/0 và rowhashes trước/sau khớp; clusterStopped:true. Testsequencesadvance như thiết kế. Hai lượt RAMrefused/node.exeexit1 cũ trong phần đầu transcript là lịch sử; ghi chú bên dưới “userdemo chưaPASS” đã được thay thế bởi kết quả này. Lượt xác nhận chỉ đọc evidence/cập nhật PROGRESS+tracker, không chạy lại app/test/runtime, không sửa code hay commit/push. M2-01 vẫn chờ mô tả scope và user chọn cách làm.

- **Mới nhất — M1-FIX01 hoàn tất (30/10/2026):** user manual integration run `.local-backups/m105h/1793368878538` failed before requests; backend child `.local-backups/m105g/1793368878823` refused start at4.5247GiBfree. Parent hid cause asnode.exeexit1. User chose fix. Extracted runner scripts/lab-command.cjs; m1-integration now forwards sanitized child reason/exit/RAM/evidence into error+backendFailure. lab-command.test.cjs reproduces originalgenericmessage (2RED), then6testsPASS (RAMcause/evidence, plaintext/base64redaction, stdin/success, fallback, timeout,spawnerror). Historical realreport replay displays4.52GiB and exactevidence. No cluster/DB/service started, no5GiBgatelowering, no secrets printed, no full Go/backend/app suites rerun for this process-reporting fix. Earlier M1engineeringPASS remains historical; user fullmanualdemo notyetPASS. Retry same integration command after resource preflight succeeds; regression command node--test scripts/lab-command.test.cjs needs no services. DEPLOYMENT/currenttracker updated; preserve all localchanges/no commit/push. Next M2scope still requires user selection.

- **Chốt M1 (30/10/2026):** user yêu cầu hoàn thành M1 và chọn agent làm từng phần g/h/06. Đã có đường thật HTTPS/H2 Gateway→backendPodK3s→WindowsPG, telemetry/fingerprints, testDBwrite/races/recovery và benchmark1Pod. Không đồng nghĩa hoàn tất AI/DDoSdefense/scaling/monitoring/MVP/production/academic acceptance.
- **Artifact mới:** kubernetes/backend.yaml (namespace/Deployment1replica/NodePort30080), scripts/backend-lab.cjs (verify/start/check/stop), scripts/m1-integration.cjs (testDBfixture/races/recovery/cleanup), scripts/benchmark-m1.cjs (fixedlocalGET/bounds/repeats), gateway/config.go/config_test.go +mainwiring. Native defaults3000/8443; configurable loopbackupstream13000/listener18443. Secretpassword chỉ stdin→privateK8sSecret, không trackedYAML/argv/log; kubeconfigprivate/ignored. Không đổi.env/thêmdependency/HBA/firewall/WindowsDBservice hay userprocess.
- **Bugs/limits:** coldcluster EAI_AGAIN captured, fixed bằng no-secret DNSinitContainer45sretry/60shardstop; backend0restart assertion giữ. Recreate/Service propagation có502ngắn, ghi nhận và chờ actualtestfixture route trướcPOST; không claimzero-downtime. `/health`process-only, khôngcontinuousDBreadiness. CertlabCA/fingerprint đượcsmokeverify, chưa cài roottrust cho browser/system.
- **Integration cuối PASS:** `.local-backups/m105h/1793367774888/result.json`,20events=19HTTP1+1H2. Create201/input400/duplicatefull409, actualPod last-seat+duplicateraces mỗi case1success/1conflict/counter=actual1. Ownedbackend0→1:Gatewayhealth200/proxy502/recovered200, testwritepersisted. RestoreDB_NAMEdacn2/replicas1; ownfixturedeleted; demo5/3,test5/0 rowhashes unchanged, testsequencesadvance. Earlier g/h failedrun evidence retained honestly, latest PASS supersedes.
- **Benchmark cuối PASS:** `.local-backups/m106/1793367470786/` gồmresult.json/summary.csv/rawlatencies/gateway.log/environment.json.1Pod500m/192Mi/Node24.22.2, PG17.8/5courses, HTTP1keepalive, hostNode20.20.2.400RPSoffered cảdirect/Gateway;2×15svalidation mỗiđường, mỗi6000HTTP200/noerrors/shed. Direct399.64–399.83RPS/p953.29–3.37ms; Gateway399.97–399.99/p953.94–4.37ms. **C_work319RPS** theo floor(.8×minimumgoodput),20%headroom là lựa chọnproject; saturationNOT_REACHED400cap, khôngmaximum/universalcapacity.15946Gatewayevents reconcile,0restart/hashchanges. Active128.0s,total157.4s,≤32inflight, generatorpeak83.61MiB, RAMsamples≥5.80GiB; nofull5Podresource/AI-stackclaim. Source/binary/environmenthash collectedpostrun; conditions in FEATURE_SPEC beforemeasure. Không épC45để khớpReport; M2/M5phải chỉnhscenario/quota theođo thật.
- **Finalchecks PASS:** Gofmt/vet/fulltests/race/build; backend no-fixESLint/build/8unit/9E2E; manifest APIserverdryrun; rootNode scripts parse; security/scope/correctness review and cleanup. No hostedCIresult inferred; M0CI/academicquestionsremain. No commit/push/stage/reset/clean; toàn bộlocalchangesgiữnguyên.
- **Runtime khi dừng:** ownGateway18443/generator/guard đãdừng; dacn2-m105e server+toolsSTOPPED, namespace/Deployment/Service/privateSecret/image/volumes giữ. OriginalPGDockerstopped/intact; WindowsPGkhôngbịdừng. Scripts pin currentownedclusterID/privatekubeconfigpath, khôngfresh-machineinstaller. Hướngdẫndemo/test/build/stop trong DEPLOYMENT; startbackend + ownGateway terminal choPostman, automaticintegration chođọc/ghi/testfailures, benchmarkcommandtáchriêng.
- **Next proposed M2-01:** chốt và test12features trong FEATURE_SPEC (formula/unit/missing/capturequality/windowinputs), rồi mới M2-02aggregator/data. Trước phần mới mô tả mã/mụcđích/phạmvi/chờ “bạn làm”/“tôi làm”; chưa tự train/pháttải/bulkcollect. Các ghi chú “M1missingdeploy/benchmark/nextg-h” bên dưới là lịch sử.
- Kiểm tra cuối: root scripts/PowerShell docs syntax và gitdiffcheckPASS; secret plaintext/base64 scan128source/evidencetextfilesPASS (không scanarchives), cổng13000/16443/18443 và ownGatewayprocess đều đãnhả, defaultkubeconfigvẫnabsent. Dockerserver finalExit137 nhưng OOMKilledfalse/Runningfalse; không gọi đây là gracefulcontrolplaneshutdown. RAMfree cuối7.361GiB. Usernativeprocess/DB không bịstop. Code/data/runtime evidence ở trên là automated lab checks, chưa usermanualdemo/hostedCI/production.

- **Mới nhất — M1-05f DONE phạm vi actualPodDBprobe (30/10/2026):** user chọn agent. Reuse ownedcluster `dacn2-m105e`, kubeconfig riêng cũkhôngđổi. Cachedpostgres17-alpine importtag trực tiếp lỗi missingcontentdigest; đã export riênglinux/amd64 từcache rồi importarchive `--mode direct`, khôngpull/packageinstall/versionchange. Lượt thành công28.299s, initialRAM6.0527/final5.5933GiB,≥5gate giữ. Pod `dacn2-db-probe-1793365214835-bc3ea7` UIDae5c5acf-3eed-4912-b602-d66d32c15056/IP10.42.0.20: nonrootUID/GID65534/read-onlyrootfs/dropALL/noPrivilegeEscalation/seccompRuntimeDefault/noSAToken,64Mi/250m, Neverrestart/activeDeadline300s. DNSgetenthost.docker.internal trảIPv6fdc4:f303:9324::254 (không inventory A/AAAA hay bằng chứng địa chỉ libpq chọn); TCP5432pg_isreadyPASS. Packetstartup khôngcredentials nhậnSASL10/SCRAM-SHA-256; sauđó appdacn2_app login/SELECT cảdacn2 vàdacn2_testPASS. WindowsPG17.8 thấyserver/client127.0.0.1,sslfalse,read_onlyon. Demo5courses/3registrations/test5/0 và rowhash giống baseline trước/sau; khôngDBwrites/fixtures/schema/sequencecommands. Password execstdinonly→shortlivedprocessenv; khôngPodenv/spec/Secret/file/argv/log. OwnPodUID/runlabelverified/deleted/absencechecked trướcstopcluster. Cluster server/toolsđãSTOPPED, image/archiveimport giữ; defaultkubeconfigvẫnabsent, khôngHBA/firewall/WindowsDB/appenv/Gateway/userprocesschanges. Evidence `.local-backups/m105f/1793365214835-bc3ea7/result.json`+manifest/logs; helper `.local-backups/m105f/probe.cjs`; failedimport `.local-backups/m105f/1793365162887-0517b4/`. Noapplicationtests/benchmark/load/production/commit/push. ARCHITECTURE/DEPLOYMENT/tracker cập nhật. **Next proposed M1-05g:** backend1replica resourcebounded/privatecredentials + loopbackNodePort13000 health/list/detail readsmoke, chưaGatewayretarget/demoDBwrite/load; mô tả mã/mụcđích/phạmvi và chờ “bạn làm”/“tôi làm”. WholeM1-05 cònthiếu deployment/Gatewaypath/testDBwrite/recovery; hostedCI vẫn chưa evidence. Các ghi chú “PodDBpathunknown/nextM1-05f” bên dưới là lịch sử. Giữ mọi localchanges, no stage/reset/clean/commit/push.

- **Mới nhất — M1-05e DONE trong phạm vi emptycluster trial (30/10/2026):** user chọn agent, đóng apps gồmVSCode khi được báo RAMgate. Toolsk3d5.9.0/kubectl1.35.9 trong `.local-backups/tools/` checksumbytes/versionPASS; K3simage1.35.9-k3s1 pulled/digestPASS, standardk3dtoolsimage5.9.0 tựpull. Không globalPATH/install hay thay Dockerclient1.32.2. RAMearly4.9358GiBrefusecreate; sauuserclose6.71, retainedcreate6.3876GiB; gatekhônghạ. **Cluster `dacn2-m105e` đã tạo và hiện STOPPED**,1server+toolshelper, zeroagent/noLB/Traefik/ServiceLB, servercap3GiB không phải cap toànDocker/WSL/helper. APIreadyzOK/nodeReady/MemoryDiskPIDPressureFalse; CoreDNS/local-path/metrics-serverReady sau warmup và stop/start recovery. Metrics ban đầu chạy chưaReady, bổ sung wait90sPASS không configchange; serverOOMfalse/restarts0, Podcontainerrestarts0. API127.0.0.1:16443→6443 và futurebackend127.0.0.1:13000→30080 thật; chưa backendService/Pod. Retainedcreate+supplement143.532s<10min; sampledRAMmin5.6793/final5.6848GiB, không claim transientmin. Tools/server đều stopped, cluster network/volume/images giữ; originalPGcontainer/volume vẫnstopped/intact. Defaultkubeconfig absent before/after; adminconfig chỉ ignored/ACLrestricted, không in/merge. Mainresult `.local-backups/m105e/1793364531571/result.json`; all-system-ready/recovery result `.local-backups/m105e/1793364531571-resume-1793364615141/result.json`; kubeconfig cùngfolder, không đọc/in/share. Helper ignored `.local-backups/m105e/trial.cjs`. Lỗi đầu: noLBport cần`:direct`; helper đếmthiếutools và keyAPI6443khác6443/tcp; đã sửa theo source/metadata, ownfailedcluster dọn rồi rerun. Không giảm assertionsloopback/memory. No app/DB/env/firewall/HBA/WSLsettings/userprocess changes; no applicationtest/benchmark/load/commit/push. **Next proposed M1-05f:** một disposablePod probeWindowsDB DNS/TCP/SCRAM/readonlySELECT, cleanup ownPod/stopowncluster, chưa backenddeploy/write/Gatewayretarget; mô tảscope và chờ “bạn làm”/“tôi làm”. Hướng dẫn manualtest/cleanup tại DEPLOYMENT.md cuối file; ARCHITECTURE/tracker cập nhật. Giữ mọi localchanges; no commit/push. Các mục “chưa cài cluster/nextM1-05e” bên dưới là lịch sử. WholeM1-05/hostedCI/Podpath/capacity chưaDONE.

- **Mới nhất — M1-05d DONE phạm vi khảo sát/kế hoạch (30/10/2026):** user chọn agent; giải thích RAM thấp do mở nhiều ứng dụng, lúc cần sẽ đóng. Giữ đây là trạng thái tạm thời, không kết luận máy thiếu RAM cố định và không tự đóng ứng dụng. Đo mới free2.83GiB/15.77GiB, C20.75/D65.48GiBfree; Docker28.1.1/Linux guest~7.64GiB không cộng vào hostfree, no runningcontainers, oldDBcontainerstopped. Chỉ Dockerkubectl1.32.2 trên PATH, no contextnames, no .wslconfig, cổng16443/13000/3000/8443không listener, PG5432còn. Chọn candidate k3d5.9.0/K3s1.35.9+k3s1/kubectl1.35.9 project-local; officialrelease/source/expectedchecksums/registrymanifestdigest xác minh, chưa tải/chạy binary hay pullimage, runtimecompatibilityNOT_TESTED. Giữ kubectlDocker1.32.2 và defaultkubeconfig; skewquá±1minor nên không dùng cho API1.35. Trial plan1server/0agent/noLB/Traefik/ServiceLB,3072MiBcap, loopbackAPI16443/backendfuture13000, ignoredseparatetools/kubeconfig. Fresh≥5GiBfree là projectheuristic trước trial, không vendor minimum; create180s, Ready120s, overall10min, stop<1GiB/OOM/restarts/hostunresponsive/timeout. Emptycluster trial chưa có backendPod/DBSecret/write/Gateway/load. **Next proposed M1-05e:** công cụ project-local có checksum + emptyclusterReady/stop-startrecovery/stopowncluster, sau khi mô tả scope và chờ “bạn làm”/“tôi làm”; đo RAM lại khi user đóng bớt apps. Evidence ignored `.local-backups/m105d-survey.json`, `m105d-k3s-manifest.json`, `m105d-k3d-create.go`; versions/checksums/limits/sources trong ARCHITECTURE và DEPLOYMENT; tasks/current là tracker. Skill planning-and-task-breakdown cùng pin eb07f19f52c2669f2364897aaa293e2aaddd7b1c đã ghi routing. Chỉ sửa docs/tracker, không app/runtime/DB/env/firewall/HBA/WSLsetting; không applicationtests/commit/push. Giữ toàn bộ thay đổi M1-05c local. Các đề xuất “nextM1-05d” bên dưới là lịch sử; toàn bộM1-05/hostedCI chưa DONE.

- Kiểm tra cuối M1-05c: không còn container nhãn task; tại thời điểm kết thúc không có listener3000/8443. Agent chỉ start/stop server riêng13301/container13300, không start/stop user Gateway/backend. Không suy ra services hiện đang chạy từ ghi chú lịch sử. PowerShell blocks trong DEPLOYMENT parse PASS; env/helper vẫn ignored; git diff --check PASS.

- **Mới nhất — M1-05c DONE trong phạm vi container prep (30/10/2026):** user chọn “bạn làm”. `backend/src/main.ts` nhận HOST, giữ mặc định127.0.0.1; `.env.example` bổ sung HOST/PORT, không sửa `.env` thật. Thêm `backend/Dockerfile` multi-stage dùng lockfile/npmci/build/prune, official Node24-bookworm-slim pinned digest c86ecead9e55a5210ac1727de38a4ca840bf03dcaf34dc9749addbf383b1920c (actual24.22.2), runtime USERnode/UID1000/HOST0.0.0.0. `.dockerignore` allowlist chỉ source/config/package, context395.73kB; không gửi env/backups/artifacts. Không dependency/schema/API thay đổi. No-fix ESLint/build/8unit/9E2E PASS trên hostNode20.20.2; Dockerbuild PASS. Compiled native server riêng13301 xác minh listener127.0.0.1, health200. Container CMD mặc định, loopback13300→3000, DB_HOSThost.docker.internal5432; health/list/detail200, tiếng Việt đúng.192MiB/no-swap/0.5CPU/64PIDs/read-only/dropcaps/no-new-privileges; runtime không có .env/src/CLI. Demo5courses/3registrations và rowhash trước/sau khớp; own process/container gone, image/cache giữ. Evidence ignored `.local-backups/m105c/1793363254953/result.json`, logs cùng thư mục; helper `.local-backups/m105c/smoke.cjs` max60s. Lượt đầu helper chờ sai exitCode sau Windows signal khiến owncontainer còn; đã sửa kiểm signalCode, dọn đúng nhãn sở hữu, rerun PASS. User services8443/3000/DB không đổi. RAMfree đo đầu lát cắt1.63GiB; không cluster/benchmark/load/commit/push. Docker credentials chỉ runtime env-file, không build/image/log; runtime metadata inspectable bởi Dockeradmin cho đến cleanup. Full E2E Node24 chưa chạy; Podpath/cluster versions/hostedCI vẫn chưa xác minh. Hướng dẫn test/cleanup trong `docs/DEPLOYMENT.md`, backendREADME/ARCHITECTURE/tracker cập nhật. Skill incremental-implementation pin eb07f19f52c2669f2364897aaa293e2aaddd7b1c ghi trong SKILL_ROUTING. Git lúc bắt đầu: main/HEADd799839, sạch và khớp origin/main theo local ref (không fetch); cảnh báo modified/untracked trong checkpoint cũ là lịch sử. Sau lát cắt này có thay đổi local mới; giữ nguyên, không stage/reset/clean/commit/push. **Next proposed M1-05d:** resource/version preflight + kế hoạch trial K3s tối thiểu, không cài đặt trong lát cắt này; mô tả mã/mục đích/phạm vi và chờ “bạn làm”/“tôi làm”. M1-05 toàn bộ chưa DONE. Các mục “chưa bắt đầu M1-05c” bên dưới là lịch sử.

- **Chốt phiên theo yêu cầu người dùng (30/10/2026):** dừng công việc tại đây; chỉ cập nhật tài liệu, không bắt đầu M1-05c, không commit/push hoặc thay đổi tiến trình đang chạy. M0-01/02b/03 đã có bằng chứng local; M0-04 đã triển khai và rehearsal local PASS nhưng hosted GitHub Actions chưa có bằng chứng PASS. Backend dùng PostgreSQL Windows5432; bản Docker cũ dừng, backup/volume giữ nguyên. M1-03 extraction JA4/H2/Akamai và M1-04 health/request telemetry DONE trong phạm vi local đã kiểm chứng; M1-05a audit và M1-05b container→Windows DB read-only probe PASS. Chưa cài K3s/k3d, chưa có backend Pod/benchmark C, dataset/model/policy/scaling/monitoring. RAM khảo sát còn3.21–3.32GiB, cần đo lại trước thử cluster; container DB PASS không chứng minh Pod DB path. Bước tiếp đề xuất **M1-05c**: Dockerfile backend + HOST cấu hình được (mặc định loopback trên Windows), bounded single-container health/readDB smoke; không cài cluster trong lát cắt này. Trước phần mới phải mô tả mã task/mục đích/phạm vi và chờ “bạn làm” hoặc “tôi làm”; khi agent làm cần chỉ vị trí sửa để người dùng học, kết thúc giải thích và hướng dẫn test. Train model sau này trên Google Colab. Working tree còn nhiều file modified/untracked; giữ nguyên, không reset/clean/stage tự động. Evidence và kiểm tra PASS bên dưới là kết quả đã ghi nhận, không phải test chạy lại lúc chốt phiên. `.local-backups/`, `.env`, certificate/private key, TLS keylog, capture và binary không đưa vào commit; bằng chứng ignored chỉ có local, không được lưu theo Git. Đề xuất commit snapshot: `feat(gateway): add bounded JA4/H2 fingerprints and request telemetry` (gateway source/tests/modules + README/contracts/architecture/checkpoint liên quan). Academic acceptance và hosted CI vẫn mở.

- **Mới nhất — M1-05b PASS (30/10/2026):** user chọn agent làm. Container thật dùng image cached postgres17-alpine digest266d3c257594e195b309ae9d1805e54c788f1d7b375f56bf6c367aac6c917e7b, không pull/init DB. Container resolver host.docker.internal IPv4192.168.65.254/IPv6fdc4:f303:9324::254 khác distro-onlyprobe trước; TCP5432PASS, pre-auth yêu cầu password. Dùng app password từignored backend/.env qua stdin (không argv/Dockercreate-env/file/output), export tạm trongprocesspsql. Read-only default PGOPTIONS +5sstatement/3sconnect, SELECT haiDB Windows17.8 PASS: dacn2_app, read_onlyon, server/client_addr127.0.0.1,sslfalse. Hiện loopbackSCRAM đủ nhờ Docker Desktop path này, KHÔNG sửa HBA/firewall/hosts/DBdata/env. Demo5courses/3registrations/test5courses/0registrations. Nonroot65534/read-only/dropcaps/no-new-privileges/64MiB/0.25CPU/32PID/15s+--rm; owncontainers gone, originalPGcontainerstopped/volume retained, userWindowsPG/Gateway/backend untouched. Evidence .local-backups/m105b-1793352300802-c4bcef/result.json; helper .local-backups/probe-pg-container.cjs ignored/secret-freecode. Initial image inspect reported missing but re-inventory found cached ID and used immutable ID, no pull. No app source/tests/codechecks rerun (network/readSQL slice), no cluster/K3s/commit/push. Pod DNS/TCP/auth remains NOT_TESTED; RAM/version readiness still applies. Next proposed M1-05c backend container preparation (Dockerfile/bind HOST config, bounded health/readDB smoke), only after user chooses; no cluster install automatically. Detailed architecture latest section supersedes prior unresolved-container inference.

- **Mới nhất — M1-05a read-only preflight DONE (30/10/2026):** user chọn agent làm. Host RAM15.77GiB,available3.21–3.32GiB,Cfree18.15GiB/Dfree65.45GiB,6core12threads. Docker28.1.1/WSL2 chạy, guest total~7.64GiB không cộng vào free Windows; only docker-desktop distro, no .wslconfig, no running containers, oldPGcontainerstopped/volume retained. k3d/k3s/kind/minikube absentPATH, kubectl1.32.2/contextunset/no context names, no Dockerfile/manifests. Windows PG17.8 loaded listen_addresses*,5432,ssloff,max_connections100; app loopback loginPASS; hba fileinspected onlyloopbackSCRAM (not active-rules/firewall audit). ActualPGlistenersallinterfaces, not proof remote loginallowed. Distro host.docker.internal resolves addressnotassignedcurrentWindows; one2s TCPprobeFAIL; Windowsprobe sameaddressTIMEOUT, then no more probes to it. Verified WindowsWSLgateway172.20.48.1 also2sTCP5432FAIL. No credentials sent via probes; no rootcause claim or Pod DNS/TCP/auth proof. ARCHITECTURE records full measured/proposed/unknown and primary sources; ignored evidence .local-backups/m105a-survey-20261030.json. Conditional single-server k3d/noagent candidate only; still needs Docker. Suggest ~5GiB available before trial as project heuristic (not K3s minimum); diagnose container->host DB first. Backend bind127.0.0.1 must become configurable for Pod later, no code changed. Kubectl skew/version pinning pending; no installs/cluster/container creation/app-stop/config/HBA/firewall/DBdata/env edits/commit/push. Tests not run (audit-only), doc/evidence checks only. Next proposed M1-05b bounded disposable-container DNS/TCP/auth probe after user choice; do not auto-open DB or installcluster. M1-05 overall NOT_DONE.

- **User-run M1-04 runtime PASS (30/10/2026 16:08–16:09):** user restart Gateway và gửi4 JSON gateway_request cùng ảnh Postman. ID prefix a4e5bcc170053bbce5317882445987d2, suffix1..4, shared connection_id1. Hai /gateway/health requests local200/upstream_attempted=false/upstream_status=null/outcome gateway_local; hai /health proxied200/attemptedtrue/upstream_status200/outcome upstream_response. Bodybytes41, errorsnull; backend latency3.4681/1.0524ms, local0ms hợp lệ theo clock sample, không kết luận độ trễ vật lý bằng0. Screenshot ownhealth service=dacn2-gateway200; X-Request-ID đang đặt query param, chưa ảnh response header, cần chỉ user xem Headers phần response và bỏ query không cần thiết. Đây là Postman alpn[]/H1, H2 telemetry đã có integration evidence riêng. Không code/runtime/tests thay đổi trong lượt ghi nhận; M1-04 local complete, no benchmark/production/wholeM1 claim. Next proposed M1-05a read-only topology/resource/Windows-PostgreSQL connectivity review, không tự cài K3s; phải mô tả/chờ user chọn. Hosted M0 CI evidence còn thiếu.

- **Mới nhất — M1-04b implementation/local verification DONE (30/10/2026):** user chọn agent làm, giải thích handler/transport/writer để học. Thêm gateway/telemetry.go/telemetry_test.go; main.go dùng telemetry Handler, ConnContext join observedTLSConn.id và request JSON stdout không prefix. Own health GET/HEAD200/other405 không upstream; /health vẫn proxy. Startup random16-bytehex+counter IDs, overwrite request/response IDs; Rewrite strip spoof forwarding và rebuild XFF peerIP. Completion18fields gồm monotonic duration, committed status/body n, transport-attempt/status/error classes; bodyabort/clientcancel/partialwrite/panic log once. Re-panic normalized http.ErrAbortHandler để tránh arbitrary panic/stack output; proxy raw error logger discarded, classified JSON events thay thế. Writer Unwrap/FlushError giữ ResponseController, HEADbytes0/103 finalstatus đúng. gofmt/vet/full Go tests/race/build PASS; sau thêm real streaming-delivery/cancel tests chạy targeted telemetry/health suite race PASS. H1/H2 concurrent6/reuse, IDs/H2correlation, health/refusal/timeout/status4xx5xx/privacy/IP/routes/partial covered. Compiled copy chỉ đổi bind18443/upstream Node backend tạm:8requests localGET/HEAD200/POST405/proxy200/backenddown local200+proxy502/recovery200,8events/trustedheaders/noPRIVATEfields PASS. Evidence .local-backups/telemetry-smoke-1793351019191/result.json + logs; harness .local-backups/smoke-gateway-telemetry.cjs. Own processes stopped/keylog removed from testenv; original8443/3000/DB unchanged, user Gateway chưa restart. API/feature/architecture/README/tracker cập nhật. Normal HTTP lab scope; upgrade-tunnel accounting chưa verified. Không load/perf/window/dataset/K3s/commit/push. Next: user restart, test /gateway/health và proxied /health, gửi JSON gateway_request; sau đó chọn scope mới, M1-05 vẫn cần topology/resources review trước cài cluster.

- Verification contract M1-04a:4JSON examples parse, gateway_request example đủ18required fields, ID/latency hợp lệ, relative API contract anchor tồn tại; git diff --check PASS. Không chạy application tests vì chỉ sửa tài liệu.

- **Mới nhất — M1-04a contract-only DONE (30/10/2026):** user chọn agent làm, giải thích từng quyết định. docs/API_CONTRACT.md mở rộng backend+Gateway, giữ backend contract hiện có; Gateway section NOT_IMPLEMENTED định nghĩa exact /gateway/health GET/HEAD200/other405 không gọi upstream, /health giữ proxy; generated X-Request-ID overwrite inbound/upstream/response, connection_id join H2 context, direct peer IP (strip spoof forwarding), JSON request-completion schema1 với timestamps/monotoniclatency/status/bytes/upstream_attempted/outcome/error. Chốt lỗi backend4xx/5xx khác transporterror, cancel/abort/panic log1event/status/bytes thật, không raw URL/query/body/header/error text. FEATURE_SPEC giải thích measurement/window boundaries, ARCHITECTURE ghi decision. Không code/runtime/tests application thay đổi, chưa implementation/health thật. Cần M1-04b implement/test local health/request events theo contract sau khi mô tả scope và user chọn. Chưa collector5s/12features/dataset/K3s, chưa sửa namespace backend hay thêm logging service. Doc checks/schema example/links kiểm tra trong lượt này, không claim Go tests. M1-03 extraction DONE giữ evidence/lab limits bên dưới; certificate trust/hosted CI evidence vẫn chưa hoàn thiện.

- **Chốt M1-03 local extraction (30/10/2026 15:44:35 user-run):** Gateway mới đã xuất đủ JA4/JA4_r/JA4_o/JA4_ro. Phiên cuối có JA4 t13i1516h2_8daaf6152771_cb7bf5808d99, JA4_o t13i1516h2_acb858a92679_dcd40cef4fb1; Node tính SHA256 từ raw user gửi khớp cả cipher/extension sorted và original. Cùng phiên có H2 observation connection_id3, Akamai52d84b11737d980aef856699f885ca86, metadata khớp baseline. Hai handshake unknown-certificate phía trước thất bại riêng, không tính thành công; extension0029 chỉ có trong attempt đầu khiến count17/hash khác, không phải lỗi sorter. Đủ local M1-03 acceptance: fixtures, error/limit tests, browser capture độc lập, all variants runtime+offline verification. Đánh dấu M1-03 DONE trong tracker theo scope extraction TLS/TCP và mẫu browser đã test, không phải mọi transport/client, certificate trust hoàn chỉnh, window12features/dataset hay toàn bộ M1. Không code/runtime changes hoặc tests rerun trong lượt xác nhận này. Bước tiếp đề xuất M1-04a: contract event request/client/latency/proxy-error và Gateway-owned health; mô tả scope rồi chờ user chọn trước triển khai. Chưa K3s/dataset; hosted M0 CI evidence vẫn thiếu.

- **Mới nhất — M1-03i JA4 variants (30/10/2026):** user chọn agent làm, có giải thích khác nhau sorted/original. Refactor gateway/ja4.go tạo shared raw-list/hash helpers và ja4Variants, giữ JA4 cũ; gateway/main.go thêm log JA4_r/JA4_o/JA4_ro. JA4_r sorted bỏ SNI/ALPN, original giữ order+SNI/ALPN, tất cả bỏ GREASE, signature order giữ nguyên. ja4_test.go thêm published FoxIO4-variant fixtures, permutation/signature/GREASE/empty/no-signature/input-nonmutation, old regressions giữ nguyên. Pin primary FoxIO SHA c6469a7b0dbf8fe963810162429fbfd9d1acc4d5, technical_details/JA4.md và python/ja4.py đã đối chiếu. gofmt/vet/full Go tests/race/build PASS (ignored .local-backups/gateway-ja4-variants-check.exe). Offline ClientHello từ capture M1-03h (không TLS key/traffic mới): Go JA4/JA4_r khớp TShark4.6.9, JA4_o/JA4_ro khớp Node computation independent; sample JA4 t13i1516h2_8daaf6152771_cb7bf5808d99, JA4_o t13i1516h2_acb858a92679_866014123543. Evidence .local-backups/ja4-variants-offline-1793349598621/result.json, harness .local-backups/check-ja4-variants.cjs. Lần TShark đầu gõ sai field supported_version; đã tra -G fields sửa thành tls.handshake.extensions.supported_version, check PASS. Không restart/stop user Gateway/backend, không DB change/capture mới/commit/push. Bước tiếp ngay: user restart code mới và gửi log4variants để kiểm runtime trước khi chốt M1-03; sau đó rà task M1 tiếp theo, không tự nhảy dataset/K3s. Các ghi chú “JA4 variants thiếu” bên dưới là lịch sử.

- **Mới nhất — M1-03h same-session capture PASS (30/10/2026):** user chọn agent làm. Script ignored .local-backups/verify-h2-same-session.cjs build bản sao Gateway chỉ đổi127.0.0.1:8443→18443, các source/modules còn lại byte-identical, sourceSHA256 manifest trong result. Chrome156.0.8078.79 headless profile riêng, SPKI allowlist lab process, GET health qua Gateway tới backend3000. Dumpcap NPF_Loopback filter TCP18443/127.0.0.1, cap20s/1024KiB/200packet; thực35packet/0drop. TShark4.6.9 giải mã11H2 packets bằng keylog riêng, tcp.stream0 client49806, H2stream1, SETTINGS/WU frame12, requesthealth14, response22/status200. Một health request và một Gateway observation: SETTINGS/WU/standalone priorities[]/HEADERS priority và pseudo order đều khớp. Node tự serialize +MD5 từ TShark, không gọi hàm Go: text `1:65536;2:0;4:6291456;6:262144|15663105|0|m,a,s,p`, MD5 `52d84b11737d980aef856699f885ca86` khớp same-session Go event. Evidence .local-backups/h2-same-session-1793349076648/result.json,http2.json,gateway.log,dumpcap.log,chrome-health.pcapng; tls.keys riêng ignored, không in/embed/share. PCAP SHA2563ca176015673fba91c2a7207f68aa9a480905d1e55087da110804a86a4301636. Own Gateway/Chrome/capture đã dừng, port18443 bind lại được; original8443/3000 giữ nguyên. Không đổi app code, không rerun tests (capture-only), không DB writes/load/commit/push. Một Chrome headless sample, không mọi client hay benchmark. M1-03 còn Gateway JA4 raw/original variants; next proposed M1-03i triển khai/test JA4_r/JA4_o/JA4_ro theo source/fixtures chuẩn, phải mô tả scope rồi chờ user chọn.

- **User-run live Akamai M1-03g (30/10/2026 15:28:14):** user restart Gateway sau khi bỏ DACN2_TLS_KEYLOG rồi gửi terminal log. H2 observation connection_id4/status=headers_observed có text `1:65536;2:0;4:6291456;6:262144|15663105|0|m,a,s,p`, MD5 `52d84b11737d980aef856699f885ca86`, khớp fixture đã kiểm chứng. Metadata: frames3/bytes579, SETTINGS1/2/4/6, WU15663105, standalone priorities[], HEADERS priority stream1/exclusive=true/dependency0/weight256, pseudo order method/authority/scheme/path. Hai unknown-certificate attempts trước đó là các handshake thất bại riêng, không phải observer failure; phiên sau đã đọc H2 thành công. Đây là user-provided live evidence, không phải capture độc lập cùng phiên hay ảnh health200 của request này. Không sửa code/runtime hoặc chạy tests trong lượt ghi bằng chứng. Next proposed scope: bounded independent capture/reconcile same-session H2 metadata/Akamai; JA4 raw/original vẫn thiếu. M1-03 chưa DONE, cần mô tả scope/chờ user chọn trước phần mới.

- **Mới nhất — M1-03g (30/10/2026):** user chọn agent làm serializer/hash. Thêm gateway/akamai.go/akamai_test.go, h2_live.go emit tạo akamai snapshot (format/text/md5) hoặc null+akamai_reason, bổ sung assertions ở live integration test. Đã đọc primary Akamai paper/curl_cffi docs và TrackMe commit9d2e865ad663ae114e28c33ddc08a4797b4ecaa8 (format, chỉ standalone priorities, weight+1, MD5 call). Profile akamai-h2-four-field-v1 giữ settings/pseudo wire order, priority empty=>0; HEADERS priority không gộp. Strict missing policy: WU nil/partial/unavailable/error/unsupported pseudo không hash, không fabricate0. Chrome baseline text `1:65536;2:0;4:6291456;6:262144|15663105|0|m,a,s,p`, MD5 `52d84b11737d980aef856699f885ca86`. Firefox paper fixture và Chrome tests, MD5 đối chiếu Node crypto độc lập, missing/order/duplicates/unknown/priority semantics và live snapshots PASS. gofmt/vet/full tests/race/build PASS; build ignored .local-backups/gateway-akamai-check.exe. Không restart user Gateway/backend, không capture/load/DB writes/commit/push. Cần user restart code mới rồi gửi H2 observation có akamai; same-session independent capture/hash comparison vẫn thiếu, JA4 raw/original còn thiếu nên M1-03 chưa DONE. Feature spec và README cập nhật; các ghi chú “hash chưa có” bên dưới là lịch sử.

- **User-run live smoke M1-03f (30/10/2026):** user gửi terminal log và ảnh Postman GET https://127.0.0.1:8443/health trả200 body status=ok/service=dacn2-backend. Log15:19:14 có H2 observation connection_id4/status=headers_observed: SETTINGS [(1,65536),(2,0),(4,6291456),(6,262144)], window_increment15663105, priorities[], headers_priority(stream1/exclusive=true/dependency0/weight256), pseudo_headers[:method,:authority,:scheme,:path], frames3/bytes588. Các metadata khớp baseline Chrome capture cũ, không phải capture độc lập mới. Hai TLS unknown-certificate attempts trước phiên H2 thành công là các handshake thất bại riêng. Log15:14 có H2 observation tương tự nhưng upstream3000 refused, không gọi phiên đó proxy success. Screenshot200 là Postman (alpn[] trong log), chưa có Chrome Network h2/200 của lần live này. Source đã được user restart thật; ghi đè tình trạng “chưa restart” của checkpoint triển khai bên dưới. Chưa Akamai serialization/hash/capture mới/JA4 variants, M1-03 chưa DONE. Không đổi code/runtime/tests ở lượt đọc bằng chứng này; next proposed scope cần user chọn.

- **Mới nhất — M1-03f (30/10/2026):** user chọn agent làm với cập nhật để học. Thêm gateway/h2_live.go/h2_live_test.go, sửa main.go dùng observedTLSListener + Server.Serve và ALPN h2/http/1.1. TLS wrapper giữ handshake/state methods, quản lý parser theo connection qua mutex; channel128 slots, 129th observation_unavailable/capacity nhưng vẫn proxy. Timer2s bắt đầu trước Read H2 đầu tiên sau handshake (kể cả chưa có byte), chỉ ngừng observer, không thay deadline/đóng network. terminal/Close/read-error/timer giải phóng parser/timer/slot đúng một lần; snapshot JSON chỉ metadata/names, không giá trị header/body/keys. Nested JSON field names thống nhất lowercase ở h2_initial.go/h2_frames.go. Tests production listener H1/H2 proxy200, saturated slots proxy200, silent TLS peer idle timeout không ngắt Read, concurrent Close, exact128/129/reuse/cleanup PASS. gofmt/vet/full Go tests/race/build PASS; sau thêm admission test đã chạy targeted live suite với race PASS. Build artifact ignored .local-backups/gateway-live-check.exe. Không restart/stop Gateway/backend người dùng, không DB writes/Chrome capture/load/commit/push. Chưa smoke binary8443/backend thật, chưa đối chiếu live Chrome/Akamai hash. Root README có restart/manual test. Next proposed M1-03g: restart code mới và bounded Chrome capture/đối chiếu metadata, rồi chốt Akamai serialization/hash; user cần chọn scope trước phần mới. JA4 raw/original còn thiếu. M1-03 vẫn IN_PROGRESS.

- **Mới nhất — M1-03e (30/10/2026):** user báo M1-03d tests PASS rồi chọn agent làm tiếp, có giải thích từng hàm để học. HPACK/CONTINUATION đã thêm vào h2_frames.go, h2_hpack_test.go; cập nhật frame/integration tests cho header block hoàn chỉnh. Thêm dependency trực tiếp golang.org/x/net v0.62.0 (hpack), go.sum, đã kiểm source/API official và go mod verify PASS. Parser chờ END_HEADERS, cấm chen frame/đổi stream; giữ pseudo-header names đúng thứ tự, không giữ giá trị sau decode. Buffer nén <=16KiB, dynamic table4096, string8192, decodedlist16KiB/128fields, shared64KiB/32frames/2s. HPACK có giá trị tạm thời trong block/decoder; bỏ references khi kết thúc, không log/file giá trị, không khẳng định secure erase. Status headers_observed chưa là fingerprint hoàn chỉnh/HTTP semantic validator; WU thiếu vẫn nil. RFC7541 C.3.1/C.4.1 fixtures độc lập, Huffman/indexed/dynamic, splits/EOF/CONTINUATION sequence/errors/limits/cleanup tests PASS. Go-client TLS proxy H1/H2 PASS, real observed order [:authority :method :path :scheme]; order/frame count có thể thay đổi theo phiên/client. gofmt/vet/full tests/race/mod verify PASS. Không sửa main.go/backend/DB, không Chrome capture/load/commit/push. Next proposed M1-03f: live owner/admission128/idle timer/cleanup + tích hợp TLS wrapper, rồi capture Chrome độc lập; Akamai text/hash và JA4 raw/original vẫn thiếu. Trước phần mới mô tả scope và chờ user chọn.

- **Mới nhất — M1-03d (30/10/2026):** user chọn agent làm, tiếp tục giải thích file/hàm để học. Thêm gateway/h2_frames.go và h2_frames_test.go, giữ h2_initial.go làm parser SETTINGS riêng. Observer tiếp tục qua WINDOW_UPDATE/PRIORITY tới cuối HEADERS đầu tiên; shared budget 64 KiB/2s/32 frames tính cả SETTINGS, lưu <=6 byte metadata/frame, không buffer payload/HPACK. Increment connection là WU stream0 đầu tiên, nil=chưa thấy; standalone priorities và HEADERS priority riêng, weight=wire+1, PADDED/PRIORITY validation. Status first_headers_observed KHÔNG là fingerprint đầy đủ; giữ END_HEADERS để biết còn CONTINUATION. Metadata trước lỗi có thể còn nhưng không được hash. Test wrapper dùng observer mới, Go client thật tới HEADERS (4 frames, stream1 END_HEADERS=true), proxy H1/H2 200. Tests splits/EOF/malformed/missing/reserved/padding/biên32frames/64KiB/timeout PASS; gofmt/vet/full tests/race PASS. Fixture ban đầu gõ nhầm EE thay vì EF cho 15663105, test bắt được, đã sửa thành 00 EF 00 01 và chạy lại PASS. Không sửa main.go/backend/DB, không capture Chrome/load/commit/push. Chưa HPACK/pseudo-header/Akamai, chưa idle timer/128-slot owner/live integration. Bước tiếp đề xuất M1-03e: HPACK/CONTINUATION có giới hạn và thứ tự pseudo-header, cần mô tả scope rồi chờ user chọn.

- Bổ sung verification M1-03c: `go test -race -count=1 -timeout 60s ./...` PASS trên Windows, ngoài full tests/vet đã ghi bên dưới. Chỉ kiểm chứng các đường chạy hiện có, chưa chứng minh live observer hoàn chỉnh.

- **Mới nhất — M1-03c (30/10/2026):** người dùng chọn agent làm, tiếp tục giải thích từng vị trí để học. Thêm gateway/h2_initial.go và h2_initial_test.go: parser độc lập cho preface/header/SETTINGS đầu tiên, giữ wire order/duplicates/unknown ID/zero, phân biệt empty với missing; sai định dạng/giá trị được kiểm tra ghi invalid, EOF/timeout/limit ghi incomplete và bỏ partial settings. Trần input 64 KiB, SETTINGS 64 mục (lab cap, không phải chuẩn); deadline 2 giây kiểm tra qua feed, owner phải bổ sung idle timer sau. Chưa parser WINDOW_UPDATE/priority/HPACK/pseudo-header, chưa 32-frame/128-connection admission và chưa main.go integration. Test wrapper gọi parser trên plaintext Go client thật: settings [{2 0},{4 4194304},{5 1048576},{6 10485760}], H1 bypass/H2 proxy health PASS. gofmt/vet/full Go tests PASS; parser tests bao phủ splits/EOF mọi vị trí, malformed/value/limit/deadline và wire semantics. Không dùng backend/DB thật/keylog, không chạy Chrome/capture hay commit/push. M1-03 vẫn IN_PROGRESS. Phần kế tiếp đề xuất: mở rộng quan sát WINDOW_UPDATE/priority và chốt điểm kết thúc trước HPACK, cần mô tả scope và chờ user chọn.

- **Mới nhất — M1-03a/b (30/10/2026):** người dùng chọn agent làm và giải thích từng chỗ để học. Người dùng tạo docs/FEATURE_SPEC.md, agent bổ sung giới hạn thử nghiệm 64 KiB/32 frame/2 giây/128 observer slots và trạng thái incomplete/unavailable. Đây là draft, chưa observer thực thi các giới hạn. Agent thêm gateway/observer_conn_test.go: test-only listener bọc *tls.Conn, quan sát plaintext qua Read, giữ HandshakeContext/ConnectionState; không sửa main.go. Go 1.27.3 Server.Serve nhận H2 qua kiểu bọc khi NextProtos khai báo h2. Hai GET health/giao thức qua proxy tới upstream test loopback PASS, H1 ALPN=http/1.1 không quan sát, H2 ALPN=h2 có đúng preface 24 byte. gofmt/vet/full Go tests PASS. Sandbox chặn dial loopback, chạy lại với quyền local; lần đầu assertion H1 ALPN rỗng do client không quảng bá ALPN, đã cấu hình client rõ ràng và kiểm tra lại PASS. Server/transport test đóng bằng cleanup; không dùng keylog/cert thật hay backend/DB demo. Chưa chạy Chrome/capture, chưa parser/HPACK/Akamai, chưa thay Gateway đang chạy. Phần tiếp theo đề xuất: M1-03c parser frame đầu vào có giới hạn và tests chia byte/missing/error, cần mô tả scope rồi chờ chọn cách làm. FEATURE_SPEC vẫn untracked; không commit/push. Các checkpoint bên dưới giữ làm lịch sử.

- **Ưu tiên mới 30/10/2026 — M0-02b chuyển PostgreSQL Windows DONE.** Người dùng chuyển từ tự thao tác sang yêu cầu agent thực hiện chuyển DB và đưa dữ liệu cũ sang. PostgreSQL Windows đã có tại `127.0.0.1:5432`, data `C:/Program Files/PostgreSQL/17/data`; không cài lại, không sửa DACN1. Dùng pgAdmin đã đăng nhập để bootstrap hai role, restore qua CLI vào hai DB mới. `dacn2_admin` cuối cùng NOLOGIN/NOCREATEDB/NOSUPERUSER; `dacn2_app` LOGIN không quyền quản trị, giữ mật khẩu app cũ. `backend/.env` chỉ đổi DB_PORT 15432 → 5432; example và README đã cập nhật. Không sửa logic API.
- Backup người dùng tạo: `.local-backups/postgres-to-windows-20261030-140813/dacn2.dump` (7125 bytes), `dacn2_test.dump` (6722 bytes). `pg_restore --single-transaction --exit-on-error` PASS; full row hashes của hai bảng và identity sequences khớp Docker ở cả hai DB. Demo giữ **5 môn/3 đăng ký**, test **5 môn/0 đăng ký**. Không thêm bản ghi mẫu tùy ý; “thêm dữ liệu” được hiểu là nhập dữ liệu backup hiện có. Backup env cũ và JSON đối chiếu/smoke cùng thư mục ignored; bootstrap/password tạm đã dọn, không in secrets. Không có backup global role/password.
- Verification thực tế phiên chuyển DB: ESLint không --fix/build PASS; unit **8/8**, E2E **9/9** trên Windows `dacn2_test` PASS; test cleanup giữ 5 môn/0 đăng ký. Docker PostgreSQL đã `docker compose stop postgres`, Exited(0), không xóa container/volume. Sau khi dừng Docker DB, app login + compiled server 3300 health/list/detail đều 200; demo 5 môn/3 đăng ký, sum registered_count=3. Smoke server đã dừng. Không tự tắt Docker Desktop hay service PostgreSQL Windows (cũng phục vụ DACN1). Docker Desktop có thể thoát thủ công khi không cần; K3s sau này vẫn cần topology riêng.
- HEAD hiện kiểm tra `1dab3c8` (đã khác checkpoint cũ 052704e); không kiểm tra remote/hosted CI trong phiên này. Không commit/push/reset/clean. M1-03 tiếp tục còn H2 observer/Akamai và raw/original JA4; chưa làm thêm M1. Các trạng thái/PID/cổng 15432 bên dưới là lịch sử, không dùng làm trạng thái runtime hiện tại. Trước phần mới tiếp tục mô tả scope và chờ chọn cách làm theo yêu cầu người dùng. Local CLI phải chạy với quyền kết nối localhost; sandbox trả EACCES không đồng nghĩa DB hỏng. Lần truy vấn sequence đầu dùng row_to_json(sequence) thất bại trước tạo DB; đã sửa thành json_build_object(last_value,is_called), chạy restore/đối chiếu lại PASS.

- Rà soát trước push theo yêu cầu riêng của người dùng: đã bổ sung .gitignore cho TLS session keys (*.keys/*.keylog/sslkeylog*), raw captures (*.pcap/*.pcapng/*.cap/*.etl), Go binaries/test executables và *.tsbuildinfo. Kiểm chứng git check-ignore từng đường dẫn; .env.example, workflow, source Go và package-lock vẫn được đưa vào Git. Danh sách tracked/untracked không có env thật/private-key/capture/binary; scan nhẹ private-key/GitHub-token không thấy match (không phải full secret audit). Không stage/commit/push, không tiếp tục tính năng; mọi thay đổi local giữ nguyên.

- Backend đã đủ làm workload API cho lab, giữ 5 file nguồn; không mở rộng nghiệp vụ, tài khoản hay frontend. Backend/DB và setup M0 không làm lại.
- Gateway có HTTPS proxy trên 8443, ClientHello và JA4. JA4 Postman đối chiếu độc lập bằng TShark PASS; Chrome headful cũng có JA4 Wireshark/Gateway khớp và DevTools health 200/protocol h2. Chi tiết bằng chứng nằm bên dưới.
- H2 mới xong **kiểm chứng nguồn dữ liệu**: capture Chrome thật, dùng key log lab để Wireshark đọc SETTINGS/WINDOW_UPDATE/pseudo-header order/priority metadata. Chưa có chức năng thu fingerprint H2 tự động trong Gateway, chưa tính Akamai text/hash. Không gọi M1-03 DONE; chưa có dataset/model/mitigation/scaling/K3s/monitoring. Training sau này trên Google Colab.
- Kiểm tra runtime read-only khi chốt phiên: Gateway đang chạy lại trên 127.0.0.1:8443 PID 13316, backend trên 127.0.0.1:3000 PID 9432; không có process dumpcap. Agent giữ nguyên các tiến trình này theo trạng thái quan sát, không dừng thêm. PID thay đổi sau restart; cần kiểm tra lại ở phiên sau.
- Trước đó agent đã dừng Gateway PID 10340 sau capture để kết thúc ghi khóa; nay có Gateway mới PID 13316. Không kiểm tra env của process mới, nên không khẳng định key logging đã tắt. Mặc định code không ghi khóa nếu DACN2_TLS_KEYLOG không được đặt. Khi chạy lại bình thường, bỏ biến bằng Remove-Item Env:DACN2_TLS_KEYLOG -ErrorAction SilentlyContinue rồi go run . từ gateway.
- Evidence/capture/key log đều nằm trong .local-backups ignored. Không đọc/in/gửi khóa; không xóa capture, khóa hay backup cũ khi chưa được yêu cầu. Wireshark/TShark 4.6.9 và Npcap 1.88 đã cài.
- Checks gần nhất: Go fmt/vet PASS, 2 test functions/6 JA4 subtests PASS; backend gần nhất lint/build/8 unit/9 E2E PASS. Phiên ghi checkpoint này không chạy lại tests, không tạo traffic/capture mới. Hosted CI chưa có kết quả được ghi nhận vào tracker, không tự coi PASS.
- Git HEAD local 052704e; nhiều modified/untracked, gồm gateway/ và workflow/docs. Agent chưa commit/push; không reset/clean hay suy ra chúng đã có trên remote. Chỉ sửa docs/PROGRESS.md và tasks/current.md để chốt lần này.
- Người dùng chưa quen Wireshark và cần **giải thích mục đích trước thao tác**, chỉ từng bước nhỏ, tránh đưa nhiều thay đổi/code cùng lúc. Test API ưu tiên Postman. Trước mỗi phần mới mô tả mã task/mục đích/phạm vi, chờ chọn “bạn làm” hoặc “tôi làm”; chưa được tự tiếp tục sau yêu cầu dừng.
- Bước đề xuất khi người dùng quay lại: giải thích và chốt phạm vi nhỏ M1-03 contract/observer H2, kiểm tra cơ chế lấy frame của Go và missing/error handling trước code. Dùng capture hiện có làm đối chiếu; không dùng TLS key logging thường trực làm giải pháp Gateway. Raw/original JA4 variants còn thiếu; giữ mục tiêu 12 features và các câu hỏi nghiệm thu trong tracker.

## M1-03 — H2 capture chẩn đoán đã giải mã PASS

- Người dùng tự thêm TLSConfig.KeyLogWriter có opt-in qua DACN2_TLS_KEYLOG, sau đó yêu cầu agent tiếp quản vì Explorer hiển thị file 0 KB. Khi agent kiểm tra, .local-backups/h2-lab.keys đã có 2528 bytes; mã opt-in đúng, không cần sửa. File chỉ ghi khi có bắt tay TLS, không phải mỗi request. Phiên Chrome mới làm file tăng lên 3160 bytes; không in nội dung khóa.
- Dùng Chrome 156 headless thật với profile thử riêng trong thư mục ignored, chỉ allowlist SPKI certificate lab cho process này; không đổi profile/cấu hình Chrome đang mở. GET /health trả status=ok/service=dacn2-backend; Chrome tự gọi thêm /favicon.ico trả 404 (không phải lỗi health). Không POST hay phát tải.
- dumpcap NPF_Loopback filter TCP 8443/host 127.0.0.1, tối đa 25 giây/1024 KB/200 packets. Capture thực 35 packets/0 drop, một tcp.stream 0. TShark 4.6.9 dùng tls.keylog_file đọc được 11 packet chứa H2, response HEADERS /health :status=200 ở frame 22.
- Dữ liệu client thực: frame 12 SETTINGS theo thứ tự 1:65536, 2:0, 4:6291456, 6:262144; WINDOW_UPDATE stream 0 increment=15663105. Frame 14 HEADERS stream 1 có thứ tự :method,:authority,:scheme,:path; priority flag=1, exclusive=1, dependency=0, weight thực=256. Không thấy standalone PRIORITY frame trong phiên này, nhưng CÓ priority metadata trong HEADERS; không đánh đồng hai loại.
- Artifact ignored: .local-backups/h2-capture-1793294875724/chrome-health.pcapng, http2.json, http2-frames.tsv, h2-observations.json, result.txt, dumpcap.log; script local .local-backups/capture-h2-lab.cjs. Khóa nằm riêng ở .local-backups/h2-lab.keys, không embed vào pcap/không commit. Đã mở Wireshark với -o tls.keylog_file cho phiên xem này và filter http2; không cần đổi preference lâu dài. Đối chiếu cách đọc frame theo RFC 9113 và hướng dẫn TLS decryption của Wireshark.
- Cleanup: capture và Chrome thử đã kết thúc. Agent dừng đúng Gateway PID 10340 để chấm dứt ghi khóa; cổng 8443 không còn listener, backend PID 9432 vẫn chạy trên 3000. Không thể xóa biến env của terminal PowerShell cha từ agent: trước khi người dùng chạy lại, cần Remove-Item Env:DACN2_TLS_KEYLOG -ErrorAction SilentlyContinue rồi go run . từ gateway. Không khởi động server nền khác.
- Kiểm tra thực: go fmt/vet PASS; 2 test functions/6 JA4 subtests PASS. Agent không thay thuật toán/source; chỉ kiểm tra phần KeyLogWriter do người dùng viết và tạo artifact local. Chưa có live H2 frame observer trong Gateway, Akamai text/hash chưa tính (null trong observations), chưa bulk dataset/model/mitigation. Không gọi M1-03 DONE.
- Bằng chứng user tự làm trước đó: Chrome headful JA4 t13i1516h2_8daaf6152771_cb7bf5808d99 khớp Wireshark/Gateway; ảnh Chrome Network health status=200/protocol=h2. Có một TLS attempt unknown certificate trước request thành công; không tính failed attempt là phiên HTTPS thành công. Browser fingerprint có thể khác giữa headful/headless/version; không coi tất cả Chrome là một giá trị cố định.

## M1-03 — JA4 Postman đối chiếu capture độc lập PASS

- Người dùng hoàn tất wizard sau khi Windows admin boundary chặn tool điều khiển installer. Đã xác minh TShark/Wireshark 4.6.9, Npcap 1.88/libpcap 1.10.6, service running và NPF_Loopback hoạt động. Không còn chờ cài prerequisite.
- Agent dùng dumpcap bắt riêng `tcp port 8443 and host 127.0.0.1` trên loopback, snaplen đầy đủ, tự dừng sau tối đa 30 giây/1024 KB/200 packets. Qua Postman UI gửi đúng một GET tới https://127.0.0.1:8443/health, nhận 200 và body status=ok/service=dacn2-backend. Giữ nguyên URL/collection; không POST, phát tải hay ghi TLS session keys.
- Capture thực có 49 packets, received/dropped 49/0. TShark đọc pcap (decode port 8443 as TLS), ClientHello frame 4/tcp.stream 0, tự tính JA4 **t13i180900_5d04281c6031_78e6aca7449b**: khớp nguyên fingerprint Gateway người dùng báo trước capture. Đây là đối chiếu với prior Gateway log của cùng loại client; chưa ghép log live theo connection ID.
- Artifact ignored: .local-backups/ja4-capture-20261030-postman/postman-health.pcapng; clienthello.json (fields/JA4/JA4_r do TShark xuất); result.txt; dumpcap.log. PCAP SHA256 DA05B247F10EA93C2EB4D9A9F10FB6C2F91573642A52E020988290A3EF713800. TShark xuất JA4_r độc lập không có nghĩa Gateway đã có raw/original variants.
- Capture PID 4696 đã tự kết thúc; không dừng Gateway/backend do người dùng đang chạy. Không sửa application code/dependencies, không commit/push và không chạy lại unit/backend checks không liên quan. Go JA4 fixture tests PASS là bằng chứng phiên fix trước.
- Phạm vi kết luận: verified một ClientHello Postman/TLS-over-TCP. Chưa real-browser capture, Akamai H2, raw/original variants của Gateway, bulk dataset, model hay chặn DDoS. M1-03 vẫn IN_PROGRESS. Bước đề xuất tiếp theo: real-browser ClientHello/ALPN và kiểm tra HTTP/2, phải mô tả phạm vi rồi chờ người dùng chọn.

## M0-04 — CI tối thiểu

- Người dùng chọn “bạn làm”, cho biết đã push Git. Đã xác minh HEAD và remote main cùng 052704e8cee8c868d43949560ecd095df67ae7f8; còn các docs/env example local chưa commit, đã giữ nguyên. Không agent commit/push.
- Chỉ thêm .github/workflows/backend-ci.yml và cập nhật hướng dẫn/checkpoint/tracker. Một job Ubuntu, Node 20.20.2, PostgreSQL 17 tạm; push/PR/manual trigger, permissions contents:read, timeout 10 phút. Actions checkout/setup-node v7 được xác minh bằng official GitHub API và pin SHA. Không dùng credential hay DB local, không sửa 5 file backend.
- Workflow: npm ci → role/schema/seed/test-only grants → read-only lint → build → unit → E2E → compiled health smoke. Health chạy node dist/main.js trên 3300, retry có giới hạn, kiểm tra process còn sống và trap dừng khi thoát. Quy ước console Nest LOG/ERROR ghi trong backend/README.md, không thêm logging framework.
- PASS local: parse YAML; chạy nguyên bootstrap và smoke script lấy từ YAML qua Git Bash, cộng ESLint/build/8 unit/9 E2E. Dùng container mới dacn2-ci-check-1793289320634 với CI-only credentials và DB test trên 25432; test fixture cleanup còn 5 môn/0 đăng ký. Container/anonymous volume đã xóa, process smoke đã dừng. Không tác động DB demo. npm ci đã có clean-install evidence M0-02b; không cài lại dependencies ở working tree đang dùng trong lượt này.
- Evidence ignored: .local-backups/dacn2-ci-check-1793289320634/result.txt và checks.log; harness verify-backend-ci.cjs. Đây là rehearsal Windows/Git Bash, chưa phải hosted Ubuntu/GitHub Actions PASS.
- GitHub CLI trong sandbox báo token invalid; retry read-only ngoài sandbox xác nhận keyring login hợp lệ. Remote gh run list trả []; workflow mới chưa commit/push, nên hosted CI NOT_RUN. Người dùng có thể commit/push bằng giao diện Git rồi mở GitHub → Actions → Backend CI; chỉ đánh dấu hosted CI PASS khi mọi bước xanh.

## Ngữ cảnh các bước đã thực hiện

- Sau capture H2, Gateway PID 10340 đã được dừng để kết thúc ghi khóa; runtime mới nhất khi chốt phiên được ghi ở mục đầu (Gateway đã chạy lại). Không bật key logging mặc định hoặc dùng làm cơ chế capture production. Phần tiếp theo cần chọn riêng là contract/observer H2 trong Gateway, không chỉ tiếp tục giải mã pcap rồi gọi feature DONE.

- Capture Postman đã PASS, prerequisite Wireshark/Npcap đã cài và xác minh; xem mục mới nhất phía trên. Tiếp tục giữ phạm vi Gateway nhỏ và phân biệt Postman với real-browser/H2 evidence.

- M1 đang được người dùng tự triển khai có hướng dẫn: Gateway HTTP → HTTPS trên 8443, ClientHello và JA4 đã có trong gateway/main.go, ja4.go, ja4_test.go. Người dùng báo đã test proxy/read/write/input/backend-stop-recovery bằng Postman và TLS metadata; đó là user-reported evidence. Go 1.27.3 có ClientHelloInfo.Extensions, đã đối chiếu installed source; không cần tự parse TLS chỉ để lấy extension IDs.
- Fix `llog.Printf` → `log.Printf` đã qua go fmt/vet/tests PASS, 2 test functions/6 subtests gồm fixture FoxIO chuẩn. JA4 đã đối chiếu với Postman và Chrome; capture H2 diagnostic cũng đã có. Chưa có JA4 raw-original variants của Gateway và live H2 observer/Akamai fingerprint; không đánh dấu M1-03 DONE.

- Backend chỉ là **API tạo tải đọc/ghi PostgreSQL cho lab DDoS**. Không mở rộng nghiệp vụ đăng ký, tài khoản, frontend, vé phim hay mua hàng. Công việc chính tiếp theo thuộc Gateway/AI/data/scaling.
- Người dùng thấy quá nhiều file và yêu cầu gom/xóa phần thừa. Đã gom backend/src từ 16 file TS (kể cả unit cũ) còn 5: main.ts, app.module.ts, courses.controller.ts, courses.service.ts, database.service.ts. Bản đồ tác dụng từng file nằm đầu backend/README.md.
- Tests gom thành test/backend.spec.ts và test/backend.e2e-spec.ts; vẫn giữ 8 unit/9 E2E. setup-env.ts buộc DB test; SQL fixture grants giữ để cleanup an toàn. Không bỏ các kiểm tra lỗi/concurrency/rollback để làm tests pass.
- Bỏ scaffold Hello World (GET / hiện 404), app service/controller riêng, 2 module trung gian, 2 pipe và 2 file interface riêng. Logic validation/types được chuyển vào controller/service tương ứng. Health/list/detail/registration giữ nguyên contract.
- CI/log conventions/health-smoke đã triển khai ở mức tối thiểu; hosted CI chưa có output ghi vào tracker. M1 Gateway/JA4 đang làm. Trước mỗi phần mới: mô tả mã task, mục đích/phạm vi và chờ người dùng chọn “bạn làm” hoặc “tôi làm”. Không tự mở rộng backend.
- Giữ local chưa commit/push; không reset/clean hay ghi đè env. Có bản sao source/tests/README/package trước gom ở .local-backups/backend-before-simplify-20261029/ (ignored); cả nội dung local chưa commit đã được giữ tại đó. Bản sao là artifact phục hồi, không phải source đang chạy.

## Kiểm chứng sau rút gọn

- ESLint không --fix PASS; npm run build PASS; npm test -- --runInBand PASS: 1 suite/8 tests.
- npm run test:e2e -- --runInBand PASS: 1 suite/9 tests trên dacn2_test. E2E vẫn kiểm tra input, thiếu môn, duplicate/full, last-seat race, duplicate race, rollback và cleanup. Test Hello World đã thay bằng kiểm tra health thực.
- Smoke bản build qua node dist/main.js trên loopback 3300: health/list/detail 200, tên tiếng Việt đúng; GET / trả 404. Server thử đã dừng. Không POST smoke lên DB demo.
- Trong lần gom đầu, build/lint bắt được 2 import interface cũ; đã xóa import sau khi interface được chuyển cùng service, chạy lại PASS. E2E sandbox ban đầu EACCES trên 15432; chạy lại với quyền kết nối local PASS. Log rollback failed trong unit là nhánh giả lập có chủ đích.
- Không cài/nâng dependency, sửa schema/migrations/env/Compose hay phát tải. Không đo hiệu năng, train/deploy, production hoặc real-user validation.

## Tiến độ đã có

- M0-01 khảo sát DONE. NestJS/PostgreSQL và M0-03 backend local DONE; M0-02b setup DONE.
- M0-02b: README root, root/backend env examples, hướng dẫn role/password/migrations/start-stop/checks đã có; không làm lại. Rehearsal sạch dùng project dacn2-m002b-945797ca, volume mới, bản sao source + npm ci; ESLint/build/8 unit/9 E2E/compiled smoke PASS. Project/volume/server thử đã dọn. Evidence ignored: .local-backups/dacn2-m002b-945797ca/result.txt và checks.log. Chỉ kiểm chứng trên Windows/Docker host hiện có, chưa cài OS/prerequisite trên máy khác.
- M0-02a còn câu hỏi nghiệm thu; M0-04 đã có implementation/local evidence, hosted CI chờ commit/push. M0 tổng thể chưa DONE.
- Go Gateway HTTPS/JA4 đã có, H2 có diagnostic capture baseline. Chưa có dataset/model, inference, policy, K3s, scale hay monitoring. Chưa cài k3d/K3s. Training sẽ dùng Google Colab.

## Môi trường cần nhớ

- Backend loopback 127.0.0.1:3000; PostgreSQL loopback 15432. DB demo dacn2, test dacn2_test; app role dacn2_app, admin dacn2_admin. Mật khẩu nằm trong env ignored; không in secrets.
- Migrations 001–003 đã áp dụng ở DB hiện tại. Không chạy lại 001 trên schema có sẵn, không xóa volume. Copy SQL nguyên file bằng docker compose cp rồi psql -f để giữ UTF-8.
- Docker data đã chuyển qua Docker Desktop tới D:\DockerData\DockerDesktopWSL. Backup pg_dump ở .local-backups/postgres-20261029-220228/; chưa restore rehearsal, không có backup global-role/password. Không xóa các backup này.
- Windows 11, RAM 15.8 GB; snapshot available trước khoảng 2 GB. Go/Node/Python/Docker/WSL/kubectl có, cluster chưa cài. Chi tiết survey và giới hạn ở docs/ARCHITECTURE.md.
- studentCode là mã lab giả lập do client đưa vào, chưa phải xác thực danh tính. Chỉ phát tải vào mục tiêu lab được phép, có giới hạn và cleanup. Thiết kế network/trusted-client boundary trước triển khai qua mạng.

## Chạy và tự kiểm tra

Từ root: docker compose up -d postgres; docker compose ps. Từ backend: npm run start:dev. Terminal khác gọi GET http://127.0.0.1:3000/health và /courses. Dừng server bằng Ctrl+C; docker compose stop postgres giữ volume.

Từ backend: npm run build; npm test -- --runInBand; npm run test:e2e -- --runInBand. Lint không sửa file: npx --no-install eslint "src/**/*.ts" "test/**/*.ts". Mong đợi 8 unit/9 E2E. E2E chỉ ghi fixture vào dacn2_test và tự dọn.

## Điểm tiếp tục

Đang dừng theo yêu cầu người dùng. Khi được yêu cầu tiếp tục, dùng điểm dừng ở đầu file: backend/proxy/TLS/JA4 cơ bản đã có, không triển khai lại M1-01. Phần còn thiếu chính là live H2 observer/contract/Akamai serialization và raw/original JA4 variants. Đọc scope rồi chờ chọn cách làm; giữ capture diagnostic làm mẫu đối chiếu, chưa thu dataset đại trà hay cài cluster. Hosted CI vẫn cần bằng chứng thực trước khi gọi PASS.

Câu hỏi 12 features, nghiệm thu lab/production, nguồn lực và skill revision còn mở trong tasks/current.md. Kiến trúc Go/Python/NestJS/PostgreSQL/K3s/Prometheus/Grafana giữ nguyên. HEAD/remote main đã xác minh 052704e; không suy ra workflow/docs local đã lên remote. Agent chưa commit/push.
