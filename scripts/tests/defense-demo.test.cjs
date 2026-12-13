'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { resumedJa4 } = require('../generate-traffic.cjs');
const { parse, summarize } = require('../defense-demo.cjs');

test('resumed JA4 matches what Chrome 159 sent after a real reconnect', () => {
  const full = 't13i1516h2_002f,0035,009c,009d,1301,1302,1303,c013,c014,c02b,c02c,c02f,c030,cca8,cca9_0005,000a,000b,000d,0012,0017,001b,0023,002b,002d,0033,44cd,ca34,fe0d,ff01_0904,0905,0906,0403,0804,0401,0503,0805,0501,0806,0601';
  assert.equal(resumedJa4(full), 't13i1517h2_8daaf6152771_e2d80978ab2e');
  assert.equal(resumedJa4(full.replace('0023,', '0023,0029,')), null);
});

test('demo summary separates refused humans from refused bots', () => {
  const at = s => new Date(Date.UTC(2026, 0, 1, 0, 0, s)).toISOString();
  const row = (client_id, ground_truth, status, s) => ({ client_id, ground_truth, status, started_at: at(s), request_id: client_id + s });
  const result = summarize({ scenario: 'Mixed_Traffic', started_at: at(0), ended_at: at(20) },
    [row('h', 'legitimate', 200, 1), row('b', 'attack', 200, 2), row('b', 'attack', 429, 9)],
    [{ time: Date.parse(at(10)) / 1000, state: 'Mixed_Traffic', rules: [{}], replicas: { ready: 2 }, errors: [] }],
    [{ request_id: 'h1', latency_ms: 4, outcome: 'upstream_response' }, { request_id: 'b2', latency_ms: 900, outcome: 'upstream_response' },
      { request_id: 'b9', latency_ms: 1, outcome: 'policy_blocked' }]);
  assert.deepEqual([result.human.refused, result.bot.refused, result.bot.first_refusal_s], [0, 1, 9]);
  assert.equal(result.human_latency_ms.p95, 4);
  assert.deepEqual([result.max_ready_pods, result.states], [2, { Mixed_Traffic: 1 }]);
});

test('demo options stay bounded', () => {
  assert.throws(() => parse(['--seconds=1000']));
  assert.throws(() => parse(['--target=example.com']));
});
