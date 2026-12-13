'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseOptions, clientPlans } = require('../lib/traffic-plan.cjs');

test('crowd is bounded and shares one total rate', () => {
  assert.throws(() => parseOptions(['Normal', '--clients=101']));
  assert.throws(() => parseOptions(['Normal', '--clients=50', '--rps=21']));
  for (const clients of [10, 100]) {
    const plans = clientPlans(parseOptions(['Pure_L7_DDoS', '--clients=' + clients]));
    const rate = plans.reduce((sum, p) => sum + 1000 / p.pause_ms, 0);
    assert.equal(plans.length, clients);
    assert.ok(rate > 12 && rate <= 20, 'offered ' + rate);
  }
});

test('engine does not reveal the role in a mixed crowd', () => {
  const plans = clientPlans(parseOptions(['Mixed_Traffic', '--clients=100']));
  const chrome = role => plans.filter(p => p.role === role && p.engine === 'chrome').length;
  assert.deepEqual([plans.filter(p => p.role === 'bot').length, chrome('human'), chrome('bot')], [50, 10, 10]);
});
