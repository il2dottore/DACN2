import csv
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location("select_features", Path(__file__).resolve().parents[1] / "select-features.py")
selection = importlib.util.module_from_spec(spec)
spec.loader.exec_module(selection)
audit = selection.audit
ALL = audit.FEATURES + audit.CLIENT_FEATURES
COPIED = ["markov-reference.json", "dataset-diagnostics.json", "quality-report.json"] + [
    part + suffix for part in audit.PARTITIONS for suffix in ("-y.csv", "-groups.jsonl")]


def fixture(root, names):
    root.mkdir()
    for name in COPIED:
        (root / name).write_bytes(("original " + name + "\r\n").encode())
    (root / "schema.json").write_text(json.dumps({"schema_version": "traffic-window.v2", "feature_order": list(names)}))
    for part in audit.PARTITIONS:
        with (root / (part + "-X.csv")).open("w", newline="") as handle:
            writer = csv.writer(handle)
            writer.writerow(names)
            writer.writerows([[str(i) for i in range(len(names))]] * 3)


class SelectFeaturesTests(unittest.TestCase):
    def test_keeps_rows_and_order_and_refuses_bad_input(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source, output = root / "data", root / "out"
            fixture(source, ALL)
            selection.select(source, output)
            for part in audit.PARTITIONS:
                with (output / (part + "-X.csv")).open(newline="") as handle:
                    rows = list(csv.reader(handle))
                self.assertEqual(tuple(rows[0]), audit.SELECTED_FEATURES)
                self.assertEqual(rows[1:], [[str(ALL.index(n)) for n in audit.SELECTED_FEATURES]] * 3)
            schema = json.loads((output / "schema.json").read_text())
            self.assertEqual(schema["feature_order"], list(audit.SELECTED_FEATURES))
            self.assertEqual(schema["schema_version"], "traffic-window.v2")
            for name in COPIED:
                self.assertEqual((output / name).read_bytes(), (source / name).read_bytes())

            before = {f.name: f.read_bytes() for f in output.iterdir()}
            with self.assertRaisesRegex(ValueError, "exists"):
                selection.select(source, output)
            self.assertEqual({f.name: f.read_bytes() for f in output.iterdir()}, before)

            narrow = root / "narrow"
            fixture(narrow, audit.FEATURES)
            with self.assertRaisesRegex(ValueError, "lacks"):
                selection.select(narrow, root / "none")
            self.assertFalse((root / "none").exists())


if __name__ == "__main__":
    unittest.main()
