import importlib
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
ce = importlib.import_module("crowd_evidence")


def feed(watch, ip, rows):
    for i, (route, query) in enumerate(rows):
        watch.add(ip, 5 * i, route, query)


POLL = [("/courses/:id", None)] * 10
BUST = [("/courses/:id" if i % 2 else "/courses", f"q{i}") for i in range(10)]
PERSON = [("/lab/page", None), ("/courses", "v"), ("/courses/:id", None)] * 4


class CrowdTests(unittest.TestCase):
    def decide(self, groups):
        watch = ce.CrowdWatch()
        for name, count, rows in groups:
            for i in range(count):
                feed(watch, f"{name}{i}", rows)
        self.assertEqual(watch.evaluate(55), {})  # one window is never enough
        return watch, {ip.rstrip("0123456789") for ip in watch.evaluate(56)}

    def test_shared_pattern_blocks_only_its_own_clients(self):
        self.assertEqual(self.decide([("bot", 10, POLL), ("person", 10, PERSON)])[1], {"bot"})

    def test_few_odd_clients_raise_no_alarm(self):
        for groups in ([("bot", 4, POLL)], [("bot", 5, POLL), ("person", 30, PERSON)]):
            watch, flagged = self.decide(groups)
            self.assertEqual((watch.alarm, flagged), (False, set()))

    def test_one_pattern_never_convicts_another(self):
        self.assertEqual(self.decide([("buster", 10, BUST), ("poller", 3, POLL), ("person", 5, PERSON)])[1], {"buster"})

    def test_memory_is_released(self):
        watch, _ = self.decide([("bot", 10, POLL)])
        watch.evaluate(1000)
        self.assertEqual((len(watch.rows), watch.strikes, watch.alarm), (0, {}, False))


if __name__ == "__main__":
    unittest.main()
