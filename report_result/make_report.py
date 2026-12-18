"""Charts and training results of the official model, read from saved artifacts (no retraining).

Run from the repo root:  python report_result/make_report.py   (needs matplotlib, xgboost)
"""
import csv, json, shutil
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.colors import LinearSegmentedColormap
import xgboost as xgb

ROOT = Path(__file__).resolve().parents[1]
MODEL = ROOT / "models/dacn2-v8-12f"
OUT = ROOT / "report_result"
metrics = json.loads((MODEL / "metrics.json").read_text())
meta = json.loads((MODEL / "metadata.json").read_text())
LABELS, FEATURES = metrics["label_order"], meta["feature_order"]
SPLITS = ["train", "validation", "test"]
BLUE, ORANGE, AQUA, GREY = "#257de0", "#f47230", "#00b894", "#666666"
plt.rcParams.update({"font.size": 10, "axes.spines.top": False, "axes.spines.right": False,
                     "axes.grid": True, "grid.color": "#e6e6e6", "axes.axisbelow": True,
                     "legend.frameon": False, "savefig.dpi": 200, "savefig.bbox": "tight"})

def save(fig, name):
    fig.savefig(OUT / name)
    plt.close(fig)

def grouped(ax, names, series):
    width = .8 / len(series)
    for i, ((label, values), color) in enumerate(zip(series.items(), (BLUE, ORANGE, AQUA))):
        bars = ax.bar([x + (i - (len(series) - 1) / 2) * width for x in range(len(names))], values,
                      width, label=label, color=color, edgecolor="white", linewidth=1)
        ax.bar_label(bars, fmt="%.3g", fontsize=8, padding=2)
    ax.set_xticks(range(len(names)), names)
    ax.grid(axis="x", visible=False)

# 1. Learning curve: only the validation set was passed as eval_set during training.
loss = metrics["learning_curve"]["validation_0"]["mlogloss"]
best = metrics["best_iteration"]
fig, ax = plt.subplots(figsize=(7, 4))
ax.plot(range(len(loss)), loss, color=BLUE, lw=2)
ax.axvline(best, color=GREY, ls="--", lw=1)
ax.annotate(f"Best iteration {best}\nmlogloss = {loss[best]:.4f}", (best, loss[best]),
            xytext=(-12, 40), textcoords="offset points", ha="right", color=GREY)
ax.set(xlabel="Boosting round", ylabel="mlogloss (validation)", title="Learning curve")
save(fig, "01_learning_curve.png")

# 2. Accuracy and macro-F1 per split.
fig, ax = plt.subplots(figsize=(7, 4))
grouped(ax, SPLITS, {"Accuracy": [metrics["splits"][s]["accuracy"] for s in SPLITS],
                     "Macro-F1": [metrics["splits"][s]["macro_f1"] for s in SPLITS]})
ax.set_ylim(0, 1.12)
ax.set_title("Accuracy and macro-F1 per split")
ax.legend(loc="upper center", bbox_to_anchor=(.5, -.09), ncol=2)
save(fig, "02_accuracy_f1.png")

# 3. Confusion matrices (colour = share of the true class).
cmap = LinearSegmentedColormap.from_list("blue", ["#ffffff", BLUE, "#0b3a70"])
for split in SPLITS:
    matrix = metrics["splits"][split]["confusion_matrix"]
    fig, ax = plt.subplots(figsize=(5.6, 4.8))
    image = ax.imshow([[v / sum(row) for v in row] for row in matrix], cmap=cmap, vmin=0, vmax=1)
    for i, row in enumerate(matrix):
        for j, value in enumerate(row):
            ax.text(j, i, value, ha="center", va="center", color="white" if value / sum(row) > .5 else "black")
    ax.set_xticks(range(4), LABELS, rotation=30, ha="right")
    ax.set_yticks(range(4), LABELS)
    ax.set(xlabel="Predicted", ylabel="True", title=f"Confusion matrix ({split})")
    ax.grid(False)
    fig.colorbar(image, label="Share of true class")
    save(fig, f"03_confusion_{split}.png")

# 4. Per-class precision / recall / F1 on test.
per_class = metrics["splits"]["test"]["per_class"]
fig, ax = plt.subplots(figsize=(9, 4.2))
grouped(ax, LABELS, {name: [per_class[c][key] for c in LABELS]
                     for name, key in (("Precision", "precision"), ("Recall", "recall"), ("F1", "f1-score"))})
ax.set_ylim(0, 1.12)
ax.set_title("Per-class metrics (test)")
ax.legend(loc="upper center", bbox_to_anchor=(.5, -.09), ncol=3)
save(fig, "04_per_class_test.png")

# 5. Feature importance (total-normalised average gain).
booster = xgb.Booster()
booster.load_model(MODEL / "model.ubj")
gain = booster.get_score(importance_type="gain")
names = booster.feature_names or [f"f{i}" for i in range(len(FEATURES))]
share = sorted(((gain.get(n, 0), f) for n, f in zip(names, FEATURES)))
total = sum(v for v, _ in share)
fig, ax = plt.subplots(figsize=(8, 5))
bars = ax.barh([f for _, f in share], [100 * v / total for v, _ in share], color=BLUE)
ax.bar_label(bars, fmt="%.1f%%", padding=3, fontsize=8)
ax.grid(axis="y", visible=False)
ax.set(xlabel="Share of gain (%)", title="Feature importance (gain)")
save(fig, "05_feature_importance.png")
with (OUT / "feature_importance.csv").open("w", newline="") as f:
    csv.writer(f).writerows([["feature", "gain_percent"]] + [[n, round(100 * v / total, 2)] for v, n in share[::-1]])

# 6. Class distribution per split.
fig, ax = plt.subplots(figsize=(8, 4.2))
grouped(ax, LABELS, {s: [sum(r) for r in metrics["splits"][s]["confusion_matrix"]] for s in SPLITS})
ax.set(ylabel="5-second windows", title="Class distribution per split")
ax.legend()
save(fig, "06_class_distribution.png")

# 7. ROC of the attack alarm (score = P(DDoS) + P(Mixed)), test split.
rows = list(csv.DictReader((MODEL / "test-predictions.csv").open()))
pairs = sorted(((float(r["p_Pure_L7_DDoS"]) + float(r["p_Mixed_Traffic"]), int(r["true_target"]) >= 2) for r in rows), reverse=True)
positives = sum(a for _, a in pairs)
negatives = len(pairs) - positives
fpr, tpr, tp, fp = [0], [0], 0, 0
for i, (score, attack) in enumerate(pairs):
    tp += attack
    fp += not attack
    if i + 1 == len(pairs) or pairs[i + 1][0] != score:
        fpr.append(fp / negatives)
        tpr.append(tp / positives)
auc = sum((fpr[i] - fpr[i - 1]) * (tpr[i] + tpr[i - 1]) / 2 for i in range(1, len(fpr)))
alarm = metrics["binary_alarm"]
x = sum(s > alarm["threshold"] and not a for s, a in pairs) / negatives
y = sum(s > alarm["threshold"] and a for s, a in pairs) / positives
# The reconstructed score must reproduce the recorded operating point.
assert abs(x - alarm["splits"]["test"]["legitimate_window_fpr"]) < 1e-6
assert abs(y - alarm["splits"]["test"]["attack_recall"]) < 1e-6
fig, ax = plt.subplots(figsize=(5.6, 5))
ax.plot(fpr, tpr, color=BLUE, lw=2)
ax.plot([0, 1], [0, 1], color=GREY, ls="--", lw=1)
ax.plot(x, y, "o", color=ORANGE, ms=8, mec="white")
ax.annotate(f"Threshold {alarm['threshold']:.3f}\nFPR {x:.3f}, recall {y:.3f}", (x, y),
            xytext=(30, -45), textcoords="offset points", arrowprops={"arrowstyle": "-", "color": GREY})
ax.set(xlabel="False positive rate", ylabel="Attack recall", title=f"ROC of attack alarm (test), AUC = {auc:.4f}")
save(fig, "07_roc_attack_test.png")

# Raw training results and a readable summary.
for name in ("metrics.json", "metadata.json", "test-predictions.csv", "dataset-diagnostics.json"):
    shutil.copy2(MODEL / name, OUT / name)
lines = ["# Kết quả train `dacn2-v8-12f`", "", "| Tập | Cửa sổ | Accuracy | Macro-F1 | FPR cửa sổ hợp lệ |", "|---|---|---|---|---|"]
for s in SPLITS:
    m = metrics["splits"][s]
    lines.append(f"| {s} | {m['rows']} | {m['accuracy']:.4f} | {m['macro_f1']:.4f} | {m['legitimate_window_fpr']:.4f} |")
lines += ["", "| Lớp (test) | Precision | Recall | F1 |", "|---|---|---|---|"]
for c in LABELS:
    p = per_class[c]
    lines.append(f"| {c} | {p['precision']:.4f} | {p['recall']:.4f} | {p['f1-score']:.4f} |")
lines += ["", f"- Best iteration: {best}; mlogloss validation: {loss[best]:.4f}",
          f"- Cảnh báo tấn công (test): ngưỡng {alarm['threshold']:.3f}, FPR {x:.4f}, recall {y:.4f}, AUC {auc:.4f}",
          "- Giới hạn: traffic do bộ sinh tạo trong lab; chưa đo với người dùng thật hay bot chưa thấy."]
(OUT / "summary.md").write_text("\n".join(lines) + "\n")
print("\n".join(lines))
