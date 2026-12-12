"""Render a four-panel PNG/SVG evaluation from an existing model, without fitting.

Usage: python scripts/report-xgboost.py MODEL_DIRECTORY
Requires the original prepared dataset referenced in metadata.json.
"""

import argparse
import hashlib
import importlib.util
import json
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.ticker import PercentFormatter
import numpy as np
from sklearn.metrics import confusion_matrix, log_loss
from threadpoolctl import threadpool_limits
import xgboost as xgb

spec = importlib.util.spec_from_file_location("train_xgboost", Path(__file__).with_name("train-xgboost.py"))
training = importlib.util.module_from_spec(spec)
spec.loader.exec_module(training)
DISPLAY_LABELS = ("Normal", "Flash\nCrowd", "L7 DDoS", "Mixed")


def report(model_directory):
    folder = Path(model_directory).resolve()
    outputs = [folder / ("evaluation-report." + extension) for extension in ("png", "svg")]
    if any(file.exists() for file in outputs):
        raise ValueError("Report already exists; keep it or rename it before generating again")
    metadata = json.loads((folder / "metadata.json").read_text(encoding="utf-8"))
    scores = json.loads((folder / "metrics.json").read_text(encoding="utf-8"))
    diagnostics = json.loads((folder / "dataset-diagnostics.json").read_text(encoding="utf-8"))
    versions = sorted(diagnostics.get("generator_versions", {}))
    generator_title = ", ".join(version.replace("traffic-behavior.", "Generator ") for version in versions) or "Lab generator"
    source = Path(metadata["dataset"])
    for name, expected in metadata["input_sha256"].items():
        if Path(name).name != name:
            raise ValueError("Invalid input manifest filename")
        if hashlib.sha256((source / name).read_bytes()).hexdigest() != expected:
            raise ValueError("Original training input has changed: " + name)
    data = training.validate(source)
    features = metadata["feature_order"]
    if tuple(features) not in training.audit.FEATURE_SETS:
        raise ValueError("Model feature order does not match training schema")
    booster = xgb.Booster(params={"nthread": 2})
    booster.load_model(folder / "model.ubj")
    booster.set_param({"nthread": 2, "device": "cpu"})
    rounds = booster.num_boosted_rounds()
    if rounds != scores["best_iteration"] + 1:
        raise ValueError("Saved model does not match the selected round in metrics.json")

    # Replay prefixes of the saved model. The old training run logged validation
    # only, so reconstruct the train curve rather than inventing missing values.
    curves = {}
    with threadpool_limits(limits=2):
        for partition in ("train", "validation"):
            x, y, groups = data[partition]
            matrix = xgb.DMatrix(np.asarray(x), nthread=2)
            # Older metadata has no weighting; replay each model with its own objective.
            weights = training.balance(y, groups) if "sample_weight" in metadata else None
            curves[partition] = [float(log_loss(y, booster.predict(matrix, iteration_range=(0, end)), labels=range(4),
                                                sample_weight=weights)) for end in range(1, rounds + 1)]
        x, y, _ = data["test"]
        prediction = booster.predict(xgb.DMatrix(np.asarray(x), nthread=2)).argmax(axis=1)
    matrix = confusion_matrix(y, prediction, labels=range(4))
    test = scores["splits"]["test"]
    if not np.array_equal(matrix, test["confusion_matrix"]) or int(matrix.sum()) != test["rows"]:
        raise ValueError("Saved model test predictions disagree with metrics.json")
    recorded_validation = scores["learning_curve"]["validation_0"]["mlogloss"][:rounds]
    if not np.allclose(curves["validation"], recorded_validation, atol=1e-6, rtol=1e-5):
        raise ValueError("Replayed validation curve disagrees with recorded training history")
    normalized = np.divide(matrix, matrix.sum(axis=1, keepdims=True),
                           out=np.zeros_like(matrix, dtype=float), where=matrix.sum(axis=1, keepdims=True) != 0)
    gain = booster.get_score(importance_type="gain")
    gains = np.asarray([gain.get(name, gain.get("f" + str(i), 0.)) for i, name in enumerate(features)])
    # Thirty labels overlap in this panel; show the twelve strongest.
    order = np.argsort(-gains, kind="stable")[:12]

    with plt.rc_context({"font.family": "DejaVu Sans", "font.size": 12,
                         "axes.titlesize": 15, "axes.titleweight": "bold",
                         "axes.spines.top": False, "axes.spines.right": False,
                         "svg.fonttype": "none"}):
        fig, axes = plt.subplots(2, 2, figsize=(20, 14))
        fig.subplots_adjust(left=.08, right=.96, bottom=.09, top=.79, wspace=.32, hspace=.38)
        fig.text(.5, .975, generator_title + " · XGBoost evaluation", ha="center", va="top", size=23, weight="bold")
        fig.text(.5, .939,
                 f"Test accuracy {test['accuracy']:.2%}   |   Macro-F1 {test['macro_f1']:.2%}   |   Legitimate-window FPR {test['legitimate_window_fpr']:.2%}",
                 ha="center", va="top", size=19, weight="bold")
        fig.text(.5, .905, f"{test['rows']} test windows · {len(test['groups'])} independent Gateway groups · controlled lab traffic",
                 ha="center", va="top", size=15)
        fig.text(.5, .874, "Near-perfect lab scores require shortcut checks and fresh unseen-workload evaluation.",
                 ha="center", va="top", size=13, color="#9a4a12")

        ax = axes[0, 0]
        heatmap = ax.imshow(normalized, cmap="Blues", vmin=0, vmax=1)
        ax.set_xticks(range(4), DISPLAY_LABELS)
        ax.set_yticks(range(4), DISPLAY_LABELS)
        ax.set_xlabel("Predicted class")
        ax.set_ylabel("True class")
        ax.set_title(f"Test confusion matrix · {test['rows']} windows", pad=15)
        for i in range(4):
            for j in range(4):
                ax.text(j, i, f"{matrix[i, j]}\n{normalized[i, j]:.1%}", ha="center", va="center",
                        color="white" if normalized[i, j] > .5 else "#233748", size=13)
        colorbar = fig.colorbar(heatmap, ax=ax, fraction=.045, pad=.035)
        colorbar.set_label("Share within each true class")

        ax = axes[0, 1]
        positions = np.arange(4)
        for offset, (key, label, color) in enumerate((("precision", "Precision", "#2563eb"),
                                                     ("recall", "Recall", "#14b8a6"),
                                                     ("f1-score", "F1", "#e58a36"))):
            values = [test["per_class"][name][key] for name in training.LABELS]
            bars = ax.bar(positions + (offset - 1) * .24, values, width=.24, label=label, color=color)
            ax.bar_label(bars, labels=[f"{value:.1%}" for value in values], padding=5, rotation=90, size=10)
        ax.set_xticks(positions, DISPLAY_LABELS)
        ax.set_ylim(0, 1.30)
        ax.set_yticks(np.linspace(0, 1, 6))
        ax.yaxis.set_major_formatter(PercentFormatter(1))
        ax.set_ylabel("Score")
        ax.set_title("Held-out test · per-class performance", pad=15)
        ax.legend(loc="upper center", ncol=3, frameon=False)
        ax.grid(axis="y", alpha=.2)
        ax.set_axisbelow(True)

        ax = axes[1, 0]
        ax.plot(range(1, rounds + 1), curves["train"], label="Train", color="#2563eb", linewidth=2)
        ax.plot(range(1, rounds + 1), curves["validation"], label="Validation", color="#14b8a6", linewidth=2)
        ax.axvline(rounds, color="#64748b", linestyle="--", label=f"Selected round {rounds}")
        ax.set_title("Saved model · boosting-round log-loss", pad=15)
        ax.set_xlabel("Boosting round (1-based)")
        ax.set_ylabel("Multiclass log-loss (lower is better)")
        ax.legend(frameon=False)
        ax.grid(alpha=.2)

        ax = axes[1, 1]
        bars = ax.barh([features[i].replace("client_", "client ").replace("unique_query_per_", "uniq query/") for i in order], gains[order], color="#2563eb")
        ax.invert_yaxis()
        ax.set_title(f"Training feature importance · top {len(order)} of {len(features)}", pad=15)
        ax.set_xlabel("Average gain; association, not causal evidence")
        ax.bar_label(bars, fmt="%.2f", padding=4, size=10)
        ax.set_xlim(0, max(float(gains.max()) * 1.17, 1))
        ax.grid(axis="x", alpha=.2)
        ax.set_axisbelow(True)

        fig.text(.5, .035,
                 "FPR counts Normal/Flash windows predicted as DDoS/Mixed; it is not client false blocking.\n"
                 "Curves replay the retained model; selection used validation only. Test was evaluated after fitting.",
                 ha="center", va="center", size=11, color="#475569")
        for file in outputs:
            fig.savefig(file, dpi=180, facecolor="white")
        plt.close(fig)
    return outputs


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model_directory", type=Path)
    args = parser.parse_args()
    try:
        outputs = report(args.model_directory)
    except (ValueError, OSError) as error:
        parser.exit(1, str(error) + "\n")
    print(json.dumps({"reports": [str(file) for file in outputs]}))


if __name__ == "__main__":
    main()
