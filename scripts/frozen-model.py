"""Frozen-model lab inference. No fitting, resplitting or threshold selection.

Invoked by test-model.cjs; window features are produced by the existing Node
replayer with the model's saved Markov reference. Truth is used only for scoring.
"""

import argparse
from collections import Counter
import csv
import hashlib
import importlib.util
import json
from math import isfinite
from pathlib import Path

import numpy as np
from sklearn.metrics import accuracy_score, confusion_matrix, f1_score
from threadpoolctl import threadpool_limits
import xgboost as xgb

spec = importlib.util.spec_from_file_location("audit_training", Path(__file__).with_name("audit-training.py"))
audit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)
LABELS = ("Normal", "Flash_Crowd", "Pure_L7_DDoS", "Mixed_Traffic")


def seen_groups(folder, meta):
    """Gateway groups the model has already used, always from hash-verified provenance."""
    names = [part + "-groups.jsonl" for part in audit.PARTITIONS]
    # Prefer copies bundled with the model: the training machine's path is not portable.
    source = folder if any((folder / name).exists() for name in names) else Path(meta["dataset"])
    files = {name: source / name for name in names}
    if any(file.exists() for file in files.values()):
        seen = set()
        for name, file in files.items():
            if hashlib.sha256(file.read_bytes()).hexdigest() != meta["input_sha256"][name]:
                raise ValueError("Original partition provenance changed")
            seen.update(json.loads(line)["split_group_id"] for line in file.read_text(encoding="utf-8").splitlines() if line)
        return seen
    # A model trained elsewhere (Colab) ships without its partitions. Its v6
    # diagnostics list every source session and are pinned by the same metadata.
    raw = (folder / "dataset-diagnostics.json").read_bytes()
    if hashlib.sha256(raw).hexdigest() != meta["input_sha256"]["dataset-diagnostics.json"]:
        raise ValueError("Frozen artifact hash mismatch: dataset-diagnostics.json")
    diagnostics = json.loads(raw)
    seen = {row["split_group_id"] for row in diagnostics.get("provenance", [])}
    if not seen or len(seen) != sum(diagnostics["coverage"][part]["groups"] for part in audit.PARTITIONS):
        raise ValueError("Original partitions are missing and diagnostics do not list every used Gateway group")
    return seen


def check(folder):
    folder = Path(folder)
    schema = json.loads((folder / "schema.json").read_text(encoding="utf-8"))
    meta = json.loads((folder / "metadata.json").read_text(encoding="utf-8"))
    order = tuple(schema.get("feature_order", []))
    if (order not in audit.FEATURE_SETS or tuple(meta.get("feature_order", [])) != order or
            schema.get("label_map") != {str(i): label for i, label in enumerate(LABELS)} or
            schema.get("schema_version") != "traffic-window.v2"):
        raise ValueError("Frozen model schema/labels mismatch")
    for name in ("schema.json", "markov-reference.json"):
        if hashlib.sha256((folder / name).read_bytes()).hexdigest() != meta["input_sha256"][name]:
            raise ValueError("Frozen artifact hash mismatch: " + name)
    reference = json.loads((folder / "markov-reference.json").read_text(encoding="utf-8"))
    if reference.get("kind") != "train_reference":
        raise ValueError("Need the frozen training Markov reference")
    seen = seen_groups(folder, meta)
    model = xgb.XGBClassifier(n_jobs=2)
    model.load_model(folder / "model.ubj")
    model.set_params(n_jobs=2, device="cpu")
    if model.n_features_in_ != len(order):
        raise ValueError("Model input width disagrees with its schema")
    return {"seen_groups": sorted(seen), "feature_order": order,
            "model_sha256": hashlib.sha256((folder / "model.ubj").read_bytes()).hexdigest()}, model


def window_vector(row, coverage, order):
    """Model input for one complete, fully observed window; raises when it must be skipped."""
    vector = [float(row[name]) for name in order]
    if (row["window_status"] != "complete" or not all(map(isfinite, vector)) or
            any(vector[order.index(key)] < 0 for key in order if key != "l_markov") or
            vector[order.index("l_markov")] > 0 or
            any(vector[order.index(key)] > 1 for key in ("r_no_grease", "m_cross", "r_static") if key in order) or
            coverage.get("requests", 0) < 2 or coverage.get("h2_capture_errors") != 0 or
            coverage.get("h2_streams", 0) <= 0 or
            any(coverage.get(key) != coverage["requests"] for key in ("ip", "query", "static", "grease", "m_cross"))):
        raise ValueError("partial/missing/invalid capture")
    return vector


def score(windows):
    observed = [row for row in windows if row["expected"] in LABELS and row["predicted"] in LABELS]
    if not observed:
        return {"rows": 0, "accuracy": None, "macro_f1": None, "legitimate_window_fpr": None, "confusion_matrix": None}
    truth = [LABELS.index(row["expected"]) for row in observed]
    predicted = [LABELS.index(row["predicted"]) for row in observed]
    matrix = confusion_matrix(truth, predicted, labels=range(4))
    legitimate = int(matrix[:2].sum())
    return {"rows": len(observed), "accuracy": float(accuracy_score(truth, predicted)),
            "macro_f1": float(f1_score(truth, predicted, labels=range(4), average="macro", zero_division=0)),
            "legitimate_window_fpr": float(matrix[:2, 2:].sum() / legitimate) if legitimate else None,
            "label_order": LABELS, "confusion_matrix": matrix.tolist()}


def phase(model_directory, directory, truth_file):
    directory, truth_file = Path(directory), Path(truth_file)
    if (directory / "phase-result.json").exists() or (directory / "predictions.csv").exists():
        raise ValueError("Existing predictions are preserved")
    checked, model = check(model_directory)
    manifest = json.loads((directory / "manifest.json").read_text(encoding="utf-8"))
    truth = json.loads(truth_file.read_text(encoding="utf-8"))
    if (manifest.get("split_role") != "holdout" or
            manifest.get("split_group_id") in checked["seen_groups"] or
            manifest.get("split_group_id") != truth.get("source_gateway_session_id") or
            manifest.get("session_id") != truth.get("session_id") or truth.get("data_quality") != "joined"):
        raise ValueError("Need a new, joined Gateway holdout independent of original train/validation/test")
    windows, skipped = [], []
    candidates, vectors = [], []
    with (directory / "windows.csv").open(encoding="utf-8-sig", newline="") as handle:
        rows = csv.DictReader(handle)
        order = checked["feature_order"]
        if any(feature not in (rows.fieldnames or []) for feature in order):
            raise ValueError("Window CSV is missing required features")
        for i, row in enumerate(rows):
            try:
                vector = window_vector(row, json.loads(row["coverage"]), order)
            except (ValueError, TypeError, KeyError) as error:
                skipped.append({"window_start": row.get("window_start"), "reason": str(error)[:100]})
                continue
            candidates.append((i, row))
            vectors.append(vector)
    if vectors:
        # This is the only input to predict: numeric schema measurements, no truth.
        with threadpool_limits(limits=2):
            probabilities = model.predict_proba(np.asarray(vectors))
        for (i, row), probabilities_row in zip(candidates, probabilities):
            windows.append({"window_start": row["window_start"], "window_end": row["window_end"],
                            "predicted": LABELS[int(probabilities_row.argmax())],
                            "probabilities": [float(value) for value in probabilities_row],
                            "expected": truth.get("window_labels", {}).get(str(i))})
    result = {"capture": str(truth_file.parent), "split_group_id": manifest["split_group_id"],
              "requested_scenario": truth.get("requested_scenario"), "model_sha256": checked["model_sha256"],
              "workload_profile": truth.get("workload_profile") or "standard",
              "inference_mode": "phase_end_replay_not_realtime", "frozen_markov": True,
              "predictions": dict(Counter(row["predicted"] for row in windows)),
              "skipped": skipped, "windows": windows, "metrics": score(windows)}
    with (directory / "predictions.csv").open("x", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(["window_start", "window_end", "expected", "predicted", *["p_" + name for name in LABELS]])
        for row in windows:
            writer.writerow([row["window_start"], row["window_end"], row["expected"], row["predicted"], *row["probabilities"]])
    (directory / "phase-result.json").write_text(json.dumps(result, indent=2, allow_nan=False), encoding="utf-8")
    return {"rows": result["metrics"]["rows"], "predictions": result["predictions"], "skipped": len(skipped),
            "phase_report": str(directory / "phase-result.json")}


def summary(directory):
    directory = Path(directory)
    if (directory / "evaluation.json").exists():
        raise ValueError("Existing evaluation is preserved")
    phases = [json.loads(file.read_text(encoding="utf-8")) for file in sorted(directory.glob("phase-*/phase-result.json"))]
    if len(phases) != 4 or len({row["model_sha256"] for row in phases}) != 1 or len({row["split_group_id"] for row in phases}) != 1:
        raise ValueError("Need four complete phases with one unchanged model and new Gateway group")
    if set(row["requested_scenario"] for row in phases) != set(LABELS) or any(not row["metrics"]["rows"] for row in phases):
        raise ValueError("Each of the four scenarios must have labelled eligible windows")
    profiles = {row.get("workload_profile", "standard") for row in phases}
    if len(profiles) != 1:
        raise ValueError("One evaluation must use one workload profile")
    result = {"scope": "Fresh controlled-lab capture; not a production evaluation", "workload_profile": profiles.pop(),
              "inference_mode": "phase_end_replay_not_realtime", "model_sha256": phases[0]["model_sha256"],
              "per_scenario": {row["requested_scenario"]: row["metrics"] for row in phases},
              "skipped_windows": sum(len(row["skipped"]) for row in phases),
              **score([window for row in phases for window in row["windows"]])}
    (directory / "evaluation.json").write_text(json.dumps(result, indent=2, allow_nan=False), encoding="utf-8")
    return {key: result[key] for key in ("rows", "accuracy", "macro_f1", "legitimate_window_fpr", "skipped_windows")}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("check").add_argument("model", type=Path)
    phase_parser = sub.add_parser("phase")
    for name in ("model", "directory", "truth"):
        phase_parser.add_argument(name, type=Path)
    sub.add_parser("summary").add_argument("directory", type=Path)
    args = parser.parse_args()
    try:
        if args.command == "check":
            result = check(args.model)[0]
        elif args.command == "phase":
            result = phase(args.model, args.directory, args.truth)
        else:
            result = summary(args.directory)
    except (ValueError, OSError, KeyError) as error:
        parser.exit(1, str(error) + "\n")
    print(json.dumps(result, allow_nan=False))


if __name__ == "__main__":
    main()
