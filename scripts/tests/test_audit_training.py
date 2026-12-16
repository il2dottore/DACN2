import csv
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from zipfile import ZipFile

spec = importlib.util.spec_from_file_location("audit_training", Path(__file__).resolve().parents[1] / "audit-training.py")
audit_training = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit_training)


class AuditTrainingTests(unittest.TestCase):
    def test_alarm_threshold_uses_validation_only_and_reports_an_uninformative_case(self):
        self.assertEqual(audit_training.alarm_threshold([0, 1, 2, 3], [.1, .4, .5, .7]), .4)
        self.assertEqual(audit_training.alarm_threshold([0, 1, 2, 3], [.9, .9, .2, .2]), .9)
        self.assertIsNone(audit_training.alarm_threshold([0, 1], [.1, .2]))

    def fixture(self, root):
        for part in audit_training.PARTITIONS:
            with (root / (part + "-X.csv")).open("w", newline="") as output:
                writer = csv.writer(output)
                writer.writerow(audit_training.FEATURES)
                writer.writerows([[label] * 12 for label in range(4) for _ in range(10)])
            (root / (part + "-y.csv")).write_text("target\n" + "".join(str(label) + "\n" for label in range(4) for _ in range(10)))
            (root / (part + "-groups.jsonl")).write_text("".join(json.dumps({"session_id": part, "split_group_id": part}) + "\n" for _ in range(40)))
        (root / "markov-reference.json").write_text(json.dumps({"train_group_ids": ["train"]}))

    def test_zip_and_directory_agree_and_holdout_labels_never_fit_rules(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.fixture(root)
            data, reference = audit_training.load(root)
            result = audit_training.audit(data, reference)
            self.assertEqual(result["overlaps"]["train_test"]["split_group_id"], 0)
            self.assertEqual(result["overlaps"]["train_test"]["exact_feature_vectors"], 4)
            self.assertTrue(result["markov_group_provenance_valid"])
            archive = root / "batch.zip"
            with ZipFile(archive, "w") as output:
                for source in root.glob("*.csv"):
                    output.write(source, "training/" + source.name)
                for source in root.glob("*.json*"):
                    output.write(source, "training/" + source.name)
            self.assertEqual(audit_training.load(archive), (data, reference))
            if result["baseline"]["available"]:
                self.assertEqual(result["baseline"]["scores"]["test"]["accuracy"], 1)
                score = result["random_forest"]["all_features"]["scores"]["test"]
                self.assertEqual(score["legitimate_fpr"], 0)
                self.assertEqual(score["flash_recall"], 1)
                self.assertEqual(result["random_forest"]["all_features"]["per_group"]["test"]["test"]["rows"], 40)
                x, y, groups = data["test"]
                data["test"] = (x, [(label + 1) % 4 for label in y], groups)
                changed = audit_training.audit(data, reference)
                self.assertEqual(result["baseline"]["rules"], changed["baseline"]["rules"])
                self.assertEqual(changed["baseline"]["scores"]["test"]["accuracy"], 0)
                self.assertEqual(changed["baseline"]["scores"]["test"]["legitimate_fpr"], .5)
                self.assertEqual(changed["baseline"]["scores"]["test"]["worst_group_legitimate_fpr"], .5)
                self.assertEqual(result["random_forest"]["all_features"]["scores"]["train"],
                                 changed["random_forest"]["all_features"]["scores"]["train"])
                self.assertEqual(result["random_forest"]["all_features"]["validation_calibrated_attack_alarm"]["threshold"],
                                 changed["random_forest"]["all_features"]["validation_calibrated_attack_alarm"]["threshold"])

    def test_cli_refuses_the_selected_contract_it_would_mislabel(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.fixture(root)
            for part in audit_training.PARTITIONS:
                file = root / (part + "-X.csv")
                rows = file.read_text().splitlines()[1:]
                file.write_text("\n".join([",".join(audit_training.SELECTED_FEATURES), *rows]) + "\n")
            audit_training.load(root)  # training still reads it
            run = subprocess.run([sys.executable, audit_training.__file__, str(root), str(root / "report.json")],
                                 capture_output=True, text=True)
            self.assertNotEqual(run.returncode, 0)
            self.assertIn("feature columns", run.stderr)
            self.assertFalse((root / "report.json").exists())

    def test_label_column_in_x_and_row_misalignment_are_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.fixture(root)
            file = root / "test-X.csv"
            file.write_text(file.read_text().replace("t_up", "target", 1))
            with self.assertRaisesRegex(ValueError, "12 feature columns"):
                audit_training.load(root)
            self.fixture(root)
            (root / "test-y.csv").write_text("target\n0\n")
            with self.assertRaisesRegex(ValueError, "equal nonzero row counts"):
                audit_training.load(root)


if __name__ == "__main__":
    unittest.main()
