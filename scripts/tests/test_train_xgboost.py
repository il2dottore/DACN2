import csv
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

import numpy as np
import xgboost as xgb

spec = importlib.util.spec_from_file_location("train_xgboost", Path(__file__).resolve().parents[1] / "train-xgboost.py")
training = importlib.util.module_from_spec(spec)
spec.loader.exec_module(training)


class TrainXGBoostTests(unittest.TestCase):
    def fixture(self, root):
        (root / "quality-report.json").write_text(json.dumps({"ready": True, "issues": []}))
        (root / "schema.json").write_text(json.dumps({
            "schema_version": "traffic-window.v2", "feature_order": training.audit.FEATURES,
            "label_map": {str(i): label for i, label in enumerate(training.LABELS)},
        }))
        (root / "markov-reference.json").write_text(json.dumps({
            "train_group_ids": ["train"], "train_session_ids": ["train"],
        }))
        (root / "dataset-diagnostics.json").write_text("{}")
        for part in training.audit.PARTITIONS:
            with (root / (part + "-X.csv")).open("w", newline="") as handle:
                writer = csv.writer(handle)
                writer.writerow(training.audit.FEATURES)
                writer.writerows([[label + i / 100] * 12 for label in range(4) for i in range(20)])
            (root / (part + "-y.csv")).write_text("target\n" + "".join(str(i) + "\n" for i in range(4) for _ in range(20)))
            (root / (part + "-groups.jsonl")).write_text("".join(
                json.dumps({"split_group_id": part, "session_id": part}) + "\n" for _ in range(80)))

    def test_rejects_failed_quality_cross_split_groups_and_nontrain_markov(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.fixture(root)
            (root / "quality-report.json").write_text('{"ready":false}')
            with self.assertRaisesRegex(ValueError, "ready:true"):
                training.validate(root)
            self.fixture(root)
            file = root / "test-groups.jsonl"
            file.write_text(file.read_text().replace('"test"', '"train"'))
            with self.assertRaisesRegex(ValueError, "leakage"):
                training.validate(root)
            self.fixture(root)
            (root / "markov-reference.json").write_text('{"train_group_ids":["test"]}')
            with self.assertRaisesRegex(ValueError, "Markov"):
                training.validate(root)

    def test_saved_model_matches_predictions_and_test_labels_cannot_select_model(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = root / "data"
            source.mkdir()
            self.fixture(source)
            first = root / "first"
            report = training.train(source, first)
            model = xgb.XGBClassifier()
            model.load_model(first / "model.ubj")
            data = training.audit.load(source)[0]
            predicted = model.predict(np.asarray(data["test"][0]))
            with (first / "test-predictions.csv").open() as handle:
                saved = list(csv.DictReader(handle))
            np.testing.assert_array_equal(predicted, [int(r["predicted_target"]) for r in saved])
            self.assertEqual(report["selection_partition"], "validation")
            self.assertEqual(report["splits"]["test"]["rows"], 80)
            self.assertEqual(json.loads((first / "metadata.json").read_text())["cpu_threads"], 2)
            # Changing only test answers must leave the fitted model unchanged.
            (source / "test-y.csv").write_text("target\n" + "".join(str((i + 1) % 4) + "\n" for i in range(4) for _ in range(20)))
            second = root / "second"
            changed = training.train(source, second)
            self.assertEqual((first / "model.ubj").read_bytes(), (second / "model.ubj").read_bytes())
            self.assertEqual(report["best_iteration"], changed["best_iteration"])
            with self.assertRaisesRegex(ValueError, "preserved"):
                training.train(source, first)


    def test_weights_balance_classes_inside_each_generator_version(self):
        groups = [{"generator_version": "v5"}] * 6 + [{"generator_version": "v6"}] * 2
        weights = training.balance([0, 0, 0, 0, 1, 1, 0, 1], groups)
        self.assertAlmostEqual(weights.sum(), 8)
        for part in (weights[:4], weights[4:6], weights[6:7], weights[7:]):
            self.assertAlmostEqual(part.sum(), 2)


if __name__ == "__main__":
    unittest.main()
