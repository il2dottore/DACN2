"""Cross-client evidence for distributed, slow attacks (optional: --crowd-evidence).

One slow client proves little, so nothing happens until many addresses show the same
automation pattern at once over a trailing minute. Only those addresses are then blocked.
"""

from collections import Counter, defaultdict, deque

HORIZON = 60.0
MIN_REQUESTS, MIN_REPEAT, MIN_FRESH_QUERIES = 8, .5, 3
MIN_CLIENTS, MIN_SHARE, CONFIRM = 5, .25, 2
EVIDENCE = ("repeats_without_page", "fresh_queries_slow")
PAGE = "/lab/page"


def evidence(rows):
    """Reasons for one client's (time, route, query hash or None) rows."""
    if len(rows) < MIN_REQUESTS:
        return []
    routes = [route for _, route, _ in rows]
    queries = [query for _, _, query in rows if query]
    reasons = []
    if PAGE not in routes and sum(a == b for a, b in zip(routes, routes[1:])) >= MIN_REPEAT * (len(routes) - 1):
        reasons.append(EVIDENCE[0])
    if len(queries) >= MIN_FRESH_QUERIES and len(set(queries)) == len(queries):
        reasons.append(EVIDENCE[1])
    return reasons


class CrowdWatch:
    def __init__(self):
        self.rows, self.strikes, self.alarm = defaultdict(deque), {}, False

    def add(self, ip, at, route, query):
        self.rows[ip].append((at, route, query))

    def evaluate(self, now):
        """Call once per window. Returns {ip: reasons} of the clients to block now."""
        for ip in list(self.rows):
            rows = self.rows[ip]
            while rows and rows[0][0] <= now - HORIZON:
                rows.popleft()
            if not rows:
                del self.rows[ip]
        found = {ip: reasons for ip, rows in self.rows.items() if (reasons := evidence(sorted(rows, key=lambda row: row[0])))}
        # Each pattern must be widespread by itself: one pattern never convicts clients showing another.
        count = Counter(reason for reasons in found.values() for reason in reasons)
        common = {r for r, n in count.items() if n >= MIN_CLIENTS and n >= MIN_SHARE * len(self.rows)}
        self.alarm = bool(common)
        found = {ip: kept for ip, reasons in found.items() if (kept := [r for r in reasons if r in common])}
        self.strikes = {ip: self.strikes.get(ip, 0) + 1 for ip in found}
        return {ip: reasons for ip, reasons in found.items() if self.strikes[ip] >= CONFIRM}
