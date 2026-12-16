"""Derive the 12-feature training directory from the full 30-column corpus.

Usage: python scripts/select-features.py SOURCE OUTPUT
Columns are picked by name and copied as text. Labels, groups, Markov reference and
reports are copied byte for byte, so training and reporting work unchanged.
"""

import argparse
import csv
import importlib.util
import json
from pathlib import Path
import shutil

spec = importlib.util.spec_from_file_location("audit_training", Path(__file__).with_name("audit-training.py"))
audit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)


def select(source, output):
    source, output = Path(source), Path(output)
    if output.exists():
        raise ValueError("Output already exists; existing data is preserved")
    tables = {}
    for part in audit.PARTITIONS:
        with (source / (part + "-X.csv")).open(newline="", encoding="utf-8-sig") as handle:
            header, *rows = list(csv.reader(handle))
        missing = [name for name in audit.SELECTED_FEATURES if name not in header]
        if missing:
            raise ValueError(part + " lacks selected columns: " + ", ".join(missing))
        columns = [header.index(name) for name in audit.SELECTED_FEATURES]
        tables[part] = [[row[i] for i in columns] for row in rows]
    schema = json.loads((source / "schema.json").read_text(encoding="utf-8-sig"))
    schema["feature_order"] = list(audit.SELECTED_FEATURES)
    output.mkdir(parents=True)
    for part, rows in tables.items():
        with (output / (part + "-X.csv")).open("w", newline="", encoding="utf-8") as handle:
            writer = csv.writer(handle, lineterminator="\n")
            writer.writerow(audit.SELECTED_FEATURES)
            writer.writerows(rows)
        for suffix in ("-y.csv", "-groups.jsonl"):
            shutil.copyfile(source / (part + suffix), output / (part + suffix))
    for name in ("markov-reference.json", "dataset-diagnostics.json", "quality-report.json"):
        shutil.copyfile(source / name, output / name)
    (output / "schema.json").write_text(json.dumps(schema, indent=2), encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    try:
        select(args.source, args.output)
    except (ValueError, OSError) as error:
        parser.exit(1, str(error) + "\n")
