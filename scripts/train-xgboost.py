"""Train one bounded XGBoost baseline from an approved, group-split directory.

Usage: python scripts/train-xgboost.py TRAINING_DIRECTORY NEW_MODEL_DIRECTORY
"""

import argparse
from collections import Counter
import csv
import hashlib
import importlib.util
import json
from itertools import combinations
from pathlib import Path
import shutil
import time

import numpy as np
import sklearn
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix, f1_score
from threadpoolctl import threadpool_limits
import xgboost as xgb

spec = importlib.util.spec_from_file_location("audit_training", Path(__file__).with_name("audit-training.py"))
audit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)
LABELS = ("Normal", "Flash_Crowd", "Pure_L7_DDoS", "Mixed_Traffic")


def validate(source):
    quality = json.loads((source / "quality-report.json").read_text(encoding="utf-8-sig"))
    if quality.get("ready") is not True or quality.get("issues"):
        raise ValueError("Dataset must pass prepare-training.cjs with ready:true and no issues")
    schema = json.loads((source / "schema.json").read_text(encoding="utf-8-sig"))
    if (schema.get("schema_version") != "traffic-window.v2" or
            tuple(schema.get("feature_order", [])) not in audit.FEATURE_SETS or
            schema.get("label_map") != {str(i): label for i, label in enumerate(LABELS)}):
        raise ValueError("Unexpected feature schema or label mapping")
    data, reference = audit.load(source)
    if any(len(x[0]) != len(schema["feature_order"]) for x, _, _ in data.values()):
        raise ValueError("Schema feature order disagrees with the partition columns")
    for part, (_, y, _) in data.items():
        if set(y) != {0, 1, 2, 3}:
            raise ValueError(part + " must contain all four classes")
    for left, right in combinations(audit.PARTITIONS, 2):
        for key in ("split_group_id", "session_id"):
            if {r[key] for r in data[left][2]} & {r[key] for r in data[right][2]}:
                raise ValueError("Partition leakage: " + key + " overlaps " + left + "/" + right)
    train_groups = {r["split_group_id"] for r in data["train"][2]}
    train_sessions = {r["session_id"] for r in data["train"][2]}
    if (not reference.get("train_group_ids") or
            not set(reference["train_group_ids"]) <= train_groups or
            not reference.get("train_session_ids") or
            not set(reference["train_session_ids"]) <= train_sessions):
        raise ValueError("Markov reference must originate only from training groups/sessions")
    return data


def balance(y, groups):
    """Equal weight per class within each generator version; larger corpora must not dominate."""
    keys = [(row.get("generator_version"), int(label)) for row, label in zip(groups, y)]
    counts = Counter(keys)
    return np.asarray([len(keys) / (len(counts) * counts[key]) for key in keys])


def metrics(truth, predicted):
    matrix = confusion_matrix(truth, predicted, labels=range(4))
    legitimate = int(matrix[:2].sum())
    return {
        "rows": len(truth), "accuracy": float(accuracy_score(truth, predicted)),
        "macro_f1": float(f1_score(truth, predicted, labels=range(4), average="macro", zero_division=0)),
        "legitimate_window_fpr": float(matrix[:2, 2:].sum() / legitimate) if legitimate else None,
        "confusion_matrix": matrix.tolist(),
        "per_class": classification_report(truth, predicted, labels=range(4), target_names=LABELS,
                                           output_dict=True, zero_division=0),
    }


def train(source, output):
    started = time.monotonic()
    source, output = Path(source).resolve(), Path(output).resolve()
    if output.exists():
        raise ValueError("Choose a new output directory; existing models are preserved")
    data = validate(source)
    # Freeze one configuration before observing test metrics. No row-wise resplit.
    model = xgb.XGBClassifier(
        objective="multi:softprob", num_class=4, tree_method="hist", device="cpu", n_jobs=2,
        n_estimators=400, max_depth=4, learning_rate=.05, min_child_weight=5,
        subsample=.8, colsample_bytree=.8, reg_lambda=5, reg_alpha=.1,
        random_state=42, eval_metric="mlogloss",
        callbacks=[xgb.callback.EarlyStopping(rounds=30, save_best=True)],
    )
    arrays = {part: (np.asarray(x), np.asarray(y)) for part, (x, y, _) in data.items()}
    with threadpool_limits(limits=2):
        model.fit(*arrays["train"], sample_weight=balance(arrays["train"][1], data["train"][2]),
                  eval_set=[arrays["validation"]],
                  sample_weight_eval_set=[balance(arrays["validation"][1], data["validation"][2])], verbose=False)
        validation_probs = model.predict_proba(arrays["validation"][0])
        threshold = audit.alarm_threshold(data["validation"][1], validation_probs[:, 2:].sum(axis=1).tolist())
        report = {"scope": "Offline controlled-lab baseline; not deployment acceptance or client attribution",
                  "label_order": LABELS, "best_iteration": int(model.best_iteration),
                  "selection_partition": "validation", "splits": {},
                  "binary_alarm": {"threshold": threshold, "operator": ">", "fit_partition": "validation",
                                   "max_validation_fpr": .01, "splits": {}}}
        test_probs = None
        for part, (x, y) in arrays.items():
            probabilities = model.predict_proba(x)
            prediction = probabilities.argmax(axis=1)
            scores = metrics(y, prediction)
            group_ids = np.asarray([r["split_group_id"] for r in data[part][2]])
            scores["groups"] = {group: metrics(y[group_ids == group], prediction[group_ids == group])
                                for group in sorted(set(group_ids))}
            report["splits"][part] = scores
            if threshold is not None:
                alert, attack = probabilities[:, 2:].sum(axis=1) > threshold, y >= 2
                report["binary_alarm"]["splits"][part] = {
                    "legitimate_window_fpr": float(alert[~attack].mean()),
                    "attack_recall": float(alert[attack].mean()),
                }
            if part == "test":
                test_probs = probabilities
    output.mkdir(parents=True, exist_ok=False)
    model.save_model(output / "model.ubj")
    for name in ("schema.json", "markov-reference.json", "dataset-diagnostics.json"):
        shutil.copyfile(source / name, output / name)
    inputs = ["quality-report.json", "schema.json", "markov-reference.json", "dataset-diagnostics.json"]
    inputs += [part + suffix for part in audit.PARTITIONS for suffix in ("-X.csv", "-y.csv", "-groups.jsonl")]
    order = json.loads((source / "schema.json").read_text(encoding="utf-8-sig"))["feature_order"]
    metadata = {"dataset": str(source), "feature_order": order, "label_order": LABELS,
                "versions": {"xgboost": xgb.__version__, "numpy": np.__version__, "scikit-learn": sklearn.__version__},
                "parameters": model.get_xgb_params(), "seed": 42, "cpu_threads": 2,
                "sample_weight": "equal per class within each generator version",
                "preprocessing": "none; preserve feature order and units; reuse saved train-only Markov reference",
                "input_sha256": {name: hashlib.sha256((source / name).read_bytes()).hexdigest() for name in inputs}}
    report["elapsed_seconds"] = round(time.monotonic() - started, 3)
    report["learning_curve"] = model.evals_result()
    report["warnings"] = ["Group-disjoint lab evaluation does not establish unseen-workload generalization; no client blocking is authorized by a window prediction"]
    if all(report["splits"][part]["macro_f1"] >= .99 for part in ("validation", "test")):
        report["warnings"].append("Near-perfect holdouts require generator-shortcut inspection and fresh independent workloads; do not tune on this test set")
    for name, value in (("metadata.json", metadata), ("metrics.json", report)):
        (output / name).write_text(json.dumps(value, indent=2, allow_nan=False), encoding="utf-8")
    with (output / "test-predictions.csv").open("x", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(["row_index", "true_target", "predicted_target", *["p_" + label for label in LABELS]])
        for i, (truth, probabilities) in enumerate(zip(data["test"][1], test_probs)):
            writer.writerow([i, truth, int(probabilities.argmax()), *map(float, probabilities)])
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    try:
        report = train(args.input, args.output)
    except (ValueError, OSError) as error:
        parser.exit(1, str(error) + "\n")
    print(json.dumps({"model_directory": str(args.output.resolve()), "test": {
        key: report["splits"]["test"][key] for key in ("rows", "accuracy", "macro_f1", "legitimate_window_fpr")},
        "best_iteration": report["best_iteration"], "elapsed_seconds": report["elapsed_seconds"]}))


if __name__ == "__main__":
    main()
