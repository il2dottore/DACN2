'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { once } = require('node:events');
const { createApp, plan } = require('../server.cjs');
const { parseOptions } = require('../../scripts/lib/traffic-plan.cjs');

const form = { scenario: 'all', seconds: '20', seed: '11', profile: 'standard' };
const relay = { host: '127.0.0.1', port: 1 };

async function open(t, run) {
  const app = createApp({ run, relay });
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  t.after(() => app.server.close());
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const post = (route, body, headers = { 'X-DACN2-App': '1' }) => fetch(base + route, { method: 'POST', headers, body: JSON.stringify(body ?? {}) });
  return { app, base, post };
}

test('the form maps to the seeds used by defense-demo', () => {
  assert.deepEqual(plan(form).map(args => args[2]), ['--seed=11', '--seed=12', '--seed=13', '--seed=14']);
  assert.deepEqual(plan({ ...form, scenario: 'Pure_L7_DDoS' })[0].slice(0, 3), ['Pure_L7_DDoS', '--seconds=20', '--seed=14']);
  assert.ok(plan({ ...form, clients: '25' }).every(args => parseOptions(args).human + parseOptions(args).bot <= 4));
  assert.throws(() => plan({ ...form, seconds: '9999' }));
  assert.throws(() => plan({ ...form, scenario: 'x' }));
});

test('runs the queue in order and refuses a second start', async t => {
  const seen = [];
  const { app, post } = await open(t, async ({ args }) => { seen.push(args[0]); await new Promise(r => setTimeout(r, 30)); return { state: 'completed', options: parseOptions(args) }; });
  assert.equal((await post('/api/start', form)).status, 200);
  assert.equal((await post('/api/start', form)).status, 400);
  while (app.busy()) await new Promise(r => setTimeout(r, 10));
  assert.deepEqual(seen, ['Normal', 'Flash_Crowd', 'Mixed_Traffic', 'Pure_L7_DDoS']);
  await post('/api/start', form);
  assert.match(app.state.notice, /Seed này vừa chạy/);
});

test('stop aborts the run and drops the queue', async t => {
  const { app, post } = await open(t, ({ args, signal }) => new Promise(resolve =>
    signal.addEventListener('abort', () => resolve({ state: 'interrupted', options: parseOptions(args) }))));
  await post('/api/start', form);
  await post('/api/stop');
  while (app.busy()) await new Promise(r => setTimeout(r, 10));
  assert.deepEqual(app.state.results.map(r => r.state), ['interrupted']);
});

test('other sites cannot drive the app', async t => {
  const { app, base, post } = await open(t, () => assert.fail('must not run'));
  assert.equal((await post('/api/start', form, {})).status, 403);
  const status = await new Promise(resolve => http.get(base + '/api/state', { headers: { Host: 'evil.example' } }, r => { r.resume(); resolve(r.statusCode); }));
  assert.equal(status, 403);
  assert.equal(app.busy(), false);
});

test('serves on its LAN address with links to the lab VM, and still refuses other host names', async t => {
  const app = createApp({ run: () => assert.fail('must not run'), relay, host: '127.0.0.2', lab: '192.168.145.10' });
  app.server.listen(0, '127.0.0.2');
  await once(app.server, 'listening');
  t.after(() => app.server.close());
  const { port } = app.server.address();
  const page = await (await fetch(`http://127.0.0.2:${port}/`)).text();
  assert.match(page, /http:\/\/192\.168\.145\.10:3300/);
  assert.match(page, /http:\/\/192\.168\.145\.10:5173\/dashboard/);
  assert.doesNotMatch(page, /127\.0\.0\.1:(3300|5173)/);
  const status = await new Promise(resolve => http.get({ host: '127.0.0.2', port, path: '/', headers: { Host: 'evil.example' } }, r => { r.resume(); resolve(r.statusCode); }));
  assert.equal(status, 403);
});
