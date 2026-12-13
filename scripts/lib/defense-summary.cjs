'use strict';
const percentile = (values, q) => values.length
  ? [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.ceil(q * values.length) - 1)] : null;

// Pure function over recorded files, so a finished session can be scored again.
function summarize(phase, records, decisions, events) {
  const from = Date.parse(phase.started_at), to = Date.parse(phase.ended_at);
  const during = decisions.filter(d => d.time * 1000 > from && d.time * 1000 <= to + 5000);
  // The lab guard also answers 429, so ask the Gateway's own record which ones the firewall refused.
  const refusedIds = new Set(events.filter(e => /^(policy|fallback)_/.test(e.outcome)).map(e => e.request_id));
  const refused = row => refusedIds.has(row.request_id);
  const side = truth => {
    const rows = records.filter(row => row.ground_truth === truth);
    const clients = new Set(rows.map(row => row.client_id));
    const firstRefusal = rows.filter(refused).map(row => Date.parse(row.started_at))[0];
    return { requests: rows.length, refused: rows.filter(refused).length, clients: clients.size,
      clients_refused: new Set(rows.filter(refused).map(row => row.client_id)).size,
      first_refusal_s: firstRefusal === undefined ? null : (firstRefusal - from) / 1000,
      failed: rows.filter(row => row.status === null || row.status >= 500).length };
  };
  const ids = new Set(records.filter(row => row.ground_truth === 'legitimate' && !refused(row)).map(row => row.request_id));
  const latency = events.filter(e => ids.has(e.request_id)).map(e => e.latency_ms);
  const states = {};
  for (const d of during) states[d.state] = (states[d.state] || 0) + 1;
  return { scenario: phase.scenario, human: side('legitimate'), bot: side('attack'),
    human_latency_ms: { p50: percentile(latency, .5), p95: percentile(latency, .95) },
    states, max_rules: Math.max(0, ...during.map(d => d.rules.length)),
    max_ready_pods: Math.max(0, ...during.map(d => d.replicas?.ready ?? 0)),
    crowd_alarm_cycles: during.filter(d => d.crowd?.alarm).length,
    controller_errors: during.flatMap(d => d.errors) };
}

module.exports = { summarize };
