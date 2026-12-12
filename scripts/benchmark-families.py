"""Unseen-attack-family benchmark with shortcut checks. Saves no model.

Usage: python scripts/benchmark-families.py FOLDS_DIRECTORY NEW_REPORT.json

For each family, every session containing it leaves train and validation, and it
is scored only in held-out Gateway groups. The control arm drops the same number
of random attack sessions per label, separating "unseen" from "less data".
"""

import argparse
from collections import defaultdict
import json
from pathlib import Path

import numpy as np
import xgboost as xgb

SEEDS = range(5)


def load(folder):
    folds = []
    for file in sorted(Path(folder).glob("fold-*.json")):
        raw = json.loads(file.read_text(encoding="utf-8"))
        rows = raw["rows"]
        families = sorted({name for row in rows for name in row["families"]})
        fold = {"features": raw["features"], "x": np.array([r["x"] for r in rows], float),
                "y": np.array([r["target"] for r in rows]),
                "part": np.array([r["partition"] for r in rows]),
                "session": np.array([r["session"] for r in rows]),
                "group": np.array([r["group"] for r in rows]),
                "has": {f: np.array([f in r["families"] for r in rows]) for f in families}}
        train = set(fold["group"][fold["part"] == "train"])
        if not set(raw["markov_groups"]) <= train:
            raise ValueError("Markov reference uses non-training groups")
        for other in ("validation", "test"):
            if train & set(fold["group"][fold["part"] == other]):
                raise ValueError("Gateway group crosses partitions")
        folds.append(fold)
    if not folds:
        raise ValueError("No folds found")
    return folds


def control_drop(fold, family, rng):
    """Drop as many random attack sessions per partition/label as the family arm does."""
    drop = np.zeros(len(fold["y"]), bool)
    for part in ("train", "validation"):
        for label in (2, 3):
            scope = (fold["part"] == part) & (fold["y"] == label)
            count = len(set(fold["session"][scope & fold["has"][family]]))
            chosen = rng.choice(sorted(set(fold["session"][scope])), count, replace=False)
            drop |= np.isin(fold["session"], chosen)
    return drop


def fit(fold, drop, seed, columns=None, y=None):
    y = fold["y"] if y is None else y
    columns = list(range(fold["x"].shape[1])) if columns is None else columns
    x = fold["x"][:, columns]
    train, val = ((fold["part"] == p) & ~drop for p in ("train", "validation"))
    if set(y[train]) != {0, 1, 2, 3}:
        return None
    # Equal class weight: removing a family must not also change the class prior.
    weight = (1 / np.maximum(np.bincount(y[train], minlength=4), 1))[y[train]]
    model = xgb.XGBClassifier(
        objective="multi:softprob", num_class=4, tree_method="hist", n_jobs=4, n_estimators=400,
        max_depth=4, learning_rate=.05, min_child_weight=5, subsample=.8, colsample_bytree=.8,
        reg_lambda=5, reg_alpha=.1, random_state=seed, eval_metric="mlogloss", early_stopping_rounds=30)
    model.fit(x[train], y[train], sample_weight=weight * train.sum() / 4, eval_set=[(x[val], y[val])], verbose=False)
    return model.predict(x)


def score(fold, predicted, family=None):
    test, y = fold["part"] == "test", fold["y"]
    legit, attack = test & (y < 2), test & (y >= 2)
    if family:
        attack = attack & fold["has"][family]
    alarm = predicted >= 2
    result = {"fpr": float(alarm[legit].mean()), "recall": float(alarm[attack].mean())}
    for label, name in ((2, "pure"), (3, "mixed")):
        scope = attack & (y == label)
        if scope.any():
            result[name + "_recall"] = float(alarm[scope].mean())
            result[name + "_exact"] = float((predicted[scope] == label).mean())
    if not family:
        result["accuracy"] = float((predicted[test] == y[test]).mean())
    return result


def summarise(rows):
    """Mean over folds and seeds; worst is the worst fold after averaging seeds."""
    result = {}
    for key in sorted({k for row in rows for k in row if k != "fold"}):
        by_fold = defaultdict(list)
        for row in rows:
            if key in row:
                by_fold[row["fold"]].append(row[key])
        means = [float(np.mean(v)) for v in by_fold.values()]
        worst = max(means) if key == "fpr" else min(means)
        result[key] = {"mean": round(float(np.mean(means)), 4), "worst_fold": round(worst, 4),
                       "seed_std": round(float(np.mean([np.std(v) for v in by_fold.values()])), 4)}
    result["fits"] = len(rows)
    return result


def benchmark(folds):
    names = folds[0]["features"]
    nothing = [np.zeros(len(f["y"]), bool) for f in folds]

    def run(job, seeds=SEEDS, family=None):
        rows = []
        for i, fold in enumerate(folds):
            for seed in seeds:
                predicted = job(i, fold, seed)
                if predicted is not None:
                    rows.append({"fold": i, **score(fold, predicted, family)})
        return summarise(rows) if rows else None

    report = {"windows": len(folds[0]["y"]), "folds": len(folds), "seeds": len(SEEDS),
              "known_families": run(lambda i, f, s: fit(f, nothing[i], s)), "unseen_family": {}}
    for family in folds[0]["has"]:
        report["unseen_family"][family] = {
            "train_attack_sessions_left": [len(set(f["session"][(f["part"] == "train") & (f["y"] >= 2) & ~f["has"][family]])) for f in folds],
            "unseen": run(lambda i, f, s: fit(f, f["has"][family], s), family=family),
            "same_size_control": run(lambda i, f, s: fit(f, control_drop(f, family, np.random.default_rng(s)), s), family=family)}
    report["worst_unseen_recall"] = min(r["unseen"]["recall"]["mean"] for r in report["unseen_family"].values())

    def shuffled(i, fold, seed):
        # Windows in one session are near-copies, so labels move per session.
        sessions, first = np.unique(fold["session"], return_index=True)
        labels = np.random.default_rng(seed).permutation(fold["y"][first])
        return fit(fold, nothing[i], seed, y=labels[np.searchsorted(sessions, fold["session"])])
    report["shuffled_labels"] = run(shuffled)
    few = range(2)
    every = list(range(len(names)))
    report["single_feature"] = {n: run(lambda i, f, s: fit(f, nothing[i], s, [c]), few) for c, n in enumerate(names)}
    report["without_feature"] = {n: run(lambda i, f, s: fit(f, nothing[i], s, [k for k in every if k != c]), few) for c, n in enumerate(names)}
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folds", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    if args.output.exists():
        parser.exit(1, "Choose a new report file; existing reports are preserved\n")
    try:
        report = benchmark(load(args.folds))
    except (ValueError, OSError, KeyError) as error:
        parser.exit(1, str(error) + "\n")
    args.output.write_text(json.dumps(report, indent=2, allow_nan=False), encoding="utf-8")
    print(json.dumps(report, indent=1))


if __name__ == "__main__":
    main()
