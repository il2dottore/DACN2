"""Official model's dataset (all splits) to one Excel workbook. Needs openpyxl; run from the repo root."""
import csv, json
from pathlib import Path
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / ".local-backups/combined-v5v6/training-12f"
schema = json.loads((DATA / "schema.json").read_text())
FEATURES, LABELS = schema["feature_order"], [schema["label_map"][str(i)] for i in range(4)]
SPLITS = ["train", "validation", "test"]
BOLD, NORMAL = Font(name="Arial", bold=True), Font(name="Arial")

def add(ws, row, bold=False):
    ws.append(row)
    for cell in ws[ws.max_row]:
        cell.font = BOLD if bold else NORMAL

book = Workbook()
summary = book.active
summary.title = "Summary"
add(summary, ["Label", *SPLITS, "Total"], True)
counts = {}
for split in SPLITS:
    ws = book.create_sheet(split)
    add(ws, ["session_id", "split_group_id", "window_start", *FEATURES, "target", "label"], True)
    X = list(csv.DictReader((DATA / f"{split}-X.csv").open()))
    y = [int(r["target"]) for r in csv.DictReader((DATA / f"{split}-y.csv").open())]
    groups = [json.loads(line) for line in (DATA / f"{split}-groups.jsonl").open()]
    assert len(X) == len(y) == len(groups)
    for x, target, g in zip(X, y, groups):
        add(ws, [g["session_id"], g["split_group_id"], g["window_start"],
                 *[float(x[f]) for f in FEATURES], target, LABELS[target]])
    ws.freeze_panes = "D2"
    ws.auto_filter.ref = ws.dimensions
    for i, column in enumerate(ws.iter_cols(min_row=1, max_row=1), 1):
        letter = column[0].column_letter
        ws.column_dimensions[letter].width = 46 if i == 1 else max(16, len(column[0].value) + 4)
    counts[split] = len(y)

label_column = book["train"].max_column
from openpyxl.utils import get_column_letter
L = get_column_letter(label_column)
for i, label in enumerate(LABELS):
    r = i + 2
    add(summary, [label, *[f'=COUNTIF({s}!${L}$2:${L}${counts[s] + 1},$A{r})' for s in SPLITS], f"=SUM(B{r}:D{r})"])
add(summary, ["Total", *[f"=SUM({c}2:{c}5)" for c in "BCDE"]], True)
add(summary, [])
add(summary, ["Source: .local-backups/combined-v5v6/training-12f (model dacn2-v8-12f). One row = one 5-second window; lab-generated traffic."])
summary.column_dimensions["A"].width = 22
for c in "BCDE":
    summary.column_dimensions[c].width = 14
# Plain-language version of docs/FEATURE_SPEC.md; gain comes from feature_importance.csv.
# name: (what it tells, when it looks suspicious). Listed: whole-traffic features, then per-visitor ones.
INFO = {
    "r_ip": ("Trung bình mỗi địa chỉ IP gửi bao nhiêu yêu cầu trong một giây.", "Số cao: gửi dồn dập."),
    "l_markov": ("Thứ tự mở các trang có giống người dùng bình thường không. Số luôn từ 0 trở xuống.", "Số càng âm: thứ tự mở trang càng lạ."),
    "h_query": ("Phần sau dấu ? trên địa chỉ web thay đổi nhiều hay ít.", "Số cao: đổi liên tục, thường để ép server xử lý lại từ đầu."),
    "t_up": ("Server mất bao nhiêu giây để trả lời.", "Số cao: server đang chậm."),
    "r_no_grease": ("Tỷ lệ yêu cầu đến từ phần mềm có vẻ không phải trình duyệt thông thường.", "Số cao: nhiều công cụ tự động."),
    "client_min_repeat_route": ("Người ít lặp nhất có mở đi mở lại cùng một trang không.", "Số cao: ai cũng đang lặp."),
    "client_min_rest": ("Người nghỉ ít nhất thì lần nghỉ lâu nhất của họ là mấy giây.", "Số thấp: có người gửi liên tục, gần như không nghỉ."),
    "client_max_pause_fraction": ("Người hay dừng nhất có bao nhiêu phần thời gian chờ dài hơn nửa giây.", "Số thấp: không ai dừng lại như người đang đọc."),
    "client_max_unique_query_per_request": ("Người đổi phần sau dấu ? nhiều nhất: bao nhiêu phần yêu cầu của họ là kiểu mới.", "Gần 1: lần nào cũng đổi."),
    "client_max_repeat_route": ("Người lặp nhiều nhất mở lại cùng một trang thường xuyên đến đâu.", "Số cao: có người chỉ gọi mãi một trang."),
    "client_min_gap_cv": ("Nhịp gửi của người đều nhất đều đến mức nào.", "Số thấp: đều như máy."),
    "client_min_unique_query_per_query": ("Người đổi phần sau dấu ? ít nhất: trong các lần có dùng, bao nhiêu phần là kiểu mới.", "Gần 1: ai cũng đổi mỗi lần."),
}
assert set(INFO) == set(FEATURES)
gain = {r["feature"]: float(r["gain_percent"]) / 100 for r in csv.DictReader((ROOT / "report_result/feature_importance.csv").open())}
info = book.create_sheet("Features", 1)
add(info, ["Feature", "Cho biết điều gì", "Khi nào đáng ngờ", "Mức model dựa vào"], True)
for name, texts in INFO.items():
    add(info, [name, *texts, gain[name]])
for row in info.iter_rows(min_row=1, max_row=len(INFO) + 1):
    for cell in row:
        cell.alignment = Alignment(wrap_text=True, vertical="top")
    if row[0].row > 1:
        row[3].number_format = "0.0%"
for letter, width in zip("ABCD", (38, 70, 48, 20)):
    info.column_dimensions[letter].width = width
info.freeze_panes = "B2"
add(info, [])
for note in ("Số liệu được tính trên từng đoạn 5 giây.",
             "“Người” ở đây là một địa chỉ IP. Các feature bắt đầu bằng client_ xét riêng từng người trong 15 giây gần nhất, rồi lấy người thấp nhất (min) hoặc cao nhất (max).",
             "Model xét nhiều dấu hiệu cùng lúc, một dấu hiệu riêng lẻ chưa đủ để kết luận."):
    add(info, [note])
book.save(ROOT / "report_result/dataset_v8-12f.xlsx")
