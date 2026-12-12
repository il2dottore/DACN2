import importlib.util
from pathlib import Path
import unittest

import numpy as np

spec = importlib.util.spec_from_file_location("benchmark_families", Path(__file__).resolve().parents[1] / "benchmark-families.py")
bench = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bench)


class BenchmarkFamiliesTests(unittest.TestCase):
    def fold(self):
        rows = [(part, label, f"{part}-{label}-{s}", s) for part in ("train", "validation", "test")
                for label in range(4) for s in range(6) for _ in range(5)]
        y = np.array([r[1] for r in rows])
        poll = np.array([r[1] >= 2 and r[3] < 2 for r in rows])
        x = np.repeat(y[:, None].astype(float), 12, axis=1)
        x[poll] = 0.  # this family looks exactly like Normal
        return {"x": x, "y": y, "part": np.array([r[0] for r in rows]), "session": np.array([r[2] for r in rows]),
                "has": {"poll": poll, "cache_bust": (y >= 2) & ~poll, "crawl": y < 0}}

    def test_control_removes_the_same_number_of_sessions_but_never_test_data(self):
        fold = self.fold()
        drop = bench.control_drop(fold, "poll", np.random.default_rng(0))
        for part in ("train", "validation"):
            scope = fold["part"] == part
            self.assertEqual(len(set(fold["session"][scope & drop])), len(set(fold["session"][scope & fold["has"]["poll"]])))
        self.assertFalse((drop & ((fold["part"] == "test") | (fold["y"] < 2))).any())

    def test_family_that_mimics_normal_is_reported_as_missed(self):
        fold = self.fold()
        predicted = bench.fit(fold, fold["has"]["poll"], 0)
        self.assertEqual(bench.score(fold, predicted, "poll")["recall"], 0)
        self.assertEqual(bench.score(fold, predicted, "cache_bust")["recall"], 1)
        self.assertEqual(bench.score(fold, predicted, "poll")["fpr"], 0)


if __name__ == "__main__":
    unittest.main()
