import csv
import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

import test_train_xgboost as fixtures

spec = importlib.util.spec_from_file_location("frozen_model", Path(__file__).resolve().parents[1] / "frozen-model.py")
frozen = importlib.util.module_from_spec(spec)
spec.loader.exec_module(frozen)


class FrozenModelTests(unittest.TestCase):
    def fixture(self, root):
        source = root / "data"
        source.mkdir()
        fixtures.TrainXGBoostTests().fixture(source)
        reference = source / 'markov-reference.json'
        reference.write_text(json.dumps({**json.loads(reference.read_text()), "kind": "train_reference"}))
        model = root / "model"
        fixtures.training.train(source, model)
        truth = root / "truth.json"
        truth.write_text(json.dumps({"source_gateway_session_id": "new", "session_id": "new-capture",
                                     "data_quality": "joined", "requested_scenario": "Pure_L7_DDoS",
                                     "window_labels": {"0": "Pure_L7_DDoS", "1": "Pure_L7_DDoS"}}))
        return model, truth

    def windows(self, directory):
        directory.mkdir()
        (directory / "manifest.json").write_text(json.dumps({"split_group_id": "new", "session_id": "new-capture", "split_role": "holdout"}))
        coverage = {key: 10 for key in ("requests", "ip", "query", "static", "grease", "m_cross", "h2_streams")}
        coverage["h2_capture_errors"] = 0
        vector = [.3, .5, 0., 4., 1., 2., 0., .2, 1., .8, -1., .01]
        with (directory / "windows.csv").open("w", newline="") as handle:
            writer = csv.writer(handle)
            writer.writerow(["window_start", "window_end", "window_status", "coverage", *frozen.audit.FEATURES])
            writer.writerow(["2026-11-24T00:00:00Z", "2026-11-24T00:00:05Z", "complete", json.dumps(coverage), *vector])
            writer.writerow(["2026-11-24T00:00:05Z", "2026-11-24T00:00:06Z", "partial", json.dumps(coverage), *vector])

    def test_truth_never_changes_prediction_partial_capture_is_skipped_and_model_stays_frozen(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            model, truth = self.fixture(root)
            first, second = root / "first", root / "second"
            self.windows(first)
            self.windows(second)
            model_before = (model / "model.ubj").read_bytes()
            a = frozen.phase(model, first, truth)
            labels = json.loads(truth.read_text())
            labels["window_labels"]["0"] = "Normal"
            truth.write_text(json.dumps(labels))
            frozen.phase(model, second, truth)
            left = json.loads((first / "phase-result.json").read_text())
            right = json.loads((second / "phase-result.json").read_text())
            self.assertEqual(a["rows"], 1)
            self.assertEqual(a["skipped"], 1)
            self.assertEqual(left["windows"][0]["probabilities"], right["windows"][0]["probabilities"])
            self.assertEqual((model / "model.ubj").read_bytes(), model_before)
            with self.assertRaisesRegex(ValueError, "preserved"):
                frozen.phase(model, first, truth)

    def test_selected_features_are_accepted_and_still_require_full_capture(self):
        order = frozen.audit.SELECTED_FEATURES
        self.assertEqual(len(order), 12)
        self.assertIn(order, frozen.audit.FEATURE_SETS)
        row = {**dict.fromkeys(order, .5), "l_markov": -1., "window_status": "complete"}
        coverage = {**dict.fromkeys(("requests", "ip", "query", "static", "grease", "m_cross", "h2_streams"), 9),
                    "h2_capture_errors": 0}
        self.assertEqual(len(frozen.window_vector(row, coverage, order)), 12)
        for bad_row, bad_coverage in (({**row, "client_min_rest": None}, coverage),
                                      (row, {**coverage, "m_cross": 8}),
                                      ({**row, "r_no_grease": 2.}, coverage)):
            with self.assertRaises((ValueError, TypeError)):
                frozen.window_vector(bad_row, bad_coverage, order)

    def test_rejects_seen_gateway_group_and_changed_frozen_markov(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            model, truth = self.fixture(root)
            phase = root / "phase"
            self.windows(phase)
            (phase / "manifest.json").write_text('{"split_role":"holdout","split_group_id":"train"}')
            with self.assertRaisesRegex(ValueError, "new, joined Gateway"):
                frozen.phase(model, phase, truth)
            (model / "markov-reference.json").write_text('{}')
            with self.assertRaisesRegex(ValueError, "hash mismatch"):
                frozen.check(model)

    def test_model_shipped_without_partitions_uses_only_complete_hashed_provenance(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            model, _ = self.fixture(root)
            metadata = json.loads((model / "metadata.json").read_text())
            metadata["dataset"] = str(root / "not-shipped")
            diagnostics = model / "dataset-diagnostics.json"

            def ship(groups):
                diagnostics.write_text(json.dumps({
                    "provenance": [{"split_group_id": group} for group in groups],
                    "coverage": {part: {"groups": 1} for part in frozen.audit.PARTITIONS}}))
                metadata["input_sha256"]["dataset-diagnostics.json"] = hashlib.sha256(diagnostics.read_bytes()).hexdigest()
                (model / "metadata.json").write_text(json.dumps(metadata))

            ship(["train", "validation", "test"])
            self.assertEqual(frozen.check(model)[0]["seen_groups"], ["test", "train", "validation"])
            ship(["train", "validation"])
            with self.assertRaisesRegex(ValueError, "every used Gateway group"):
                frozen.check(model)
            diagnostics.write_text("{}")
            with self.assertRaisesRegex(ValueError, "hash mismatch"):
                frozen.check(model)

    def test_partition_groups_bundled_with_a_moved_model_are_still_hash_checked(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            model, _ = self.fixture(root)
            for part in frozen.audit.PARTITIONS:
                (root / "data" / (part + "-groups.jsonl")).rename(model / (part + "-groups.jsonl"))
            self.assertEqual(frozen.check(model)[0]["seen_groups"], ["test", "train", "validation"])
            with (model / "test-groups.jsonl").open("a") as handle:
                handle.write("\n")
            with self.assertRaisesRegex(ValueError, "provenance changed"):
                frozen.check(model)


if __name__ == "__main__":
    unittest.main()
