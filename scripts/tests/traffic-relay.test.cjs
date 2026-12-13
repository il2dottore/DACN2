'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const net = require('node:net');
const path = require('node:path');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const { startRelay } = require('../lib/traffic-relay.cjs');
const { sourceAddress, parseOptions } = require('../lib/traffic-plan.cjs');

const id = 'traffic-00000000-0000-4000-8000-000000000001';
const args = ['Mixed_Traffic', '--seconds=20', '--seed=13'];

async function setup(t, options = {}) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'relay-'));
  const lockFile = path.join(directory, 'lock/session.lock');
  const peers = [];
  const gateway = net.createServer(socket => { peers.push(socket.remoteAddress); socket.on('error', () => {}); socket.pipe(socket); });
  gateway.listen(0, '127.0.0.1');
  await once(gateway, 'listening');
  const gatewayPort = gateway.address().port;
  const relay = await startRelay({ liveDirectory: directory, session: { sessionId: '1' }, evidence: path.join(directory, 'runs'), lockFile, port: 0, gatewayPort, ...options });
  t.after(async () => { await relay.close(); gateway.close(); fs.rmSync(directory, { recursive: true }); });
  const call = (method, route, body, headers = { 'X-DACN2-Relay': '1' }) => fetch(`http://127.0.0.1:${relay.port}${route}`,
    { method, headers, body: body && JSON.stringify(body) }).then(async r => ({ status: r.status, body: await r.json() }));
  async function connect(target, source) {
    const socket = net.connect(relay.port, '127.0.0.1');
    socket.on('error', () => {});
    socket.write(`CONNECT ${target} HTTP/1.1\r\nHost: x\r\nX-DACN2-Source: ${source}\r\n\r\n`);
    const [head] = await once(socket, 'data');
    return { socket, status: Number(head.toString().split(' ')[1]) };
  }
  return { directory, lockFile, peers, call, connect, target: `127.0.0.1:${gatewayPort}` };
}

test('tunnels only an active run, only its own addresses, only to the Gateway', async t => {
  const { peers, call, connect, target } = await setup(t);
  const address = sourceAddress(parseOptions(args), 0);
  assert.equal((await connect(target, address)).status, 403);
  assert.equal((await call('POST', '/run', { id, args })).status, 200);
  const open = await connect(target, address);
  assert.equal(open.status, 200);
  assert.deepEqual(peers, [address]);
  assert.equal((await connect('example.com:443', address)).status, 403);
  assert.equal((await connect(target, '127.0.0.1')).status, 403);
  open.socket.destroy();
});

test('refuses web pages, unbounded options and a second run', async t => {
  const { call, lockFile } = await setup(t);
  assert.equal((await call('GET', '/session', undefined, {})).status, 403);
  assert.equal((await call('POST', '/run', { id, args: ['Normal', '--seconds=301'] })).status, 400);
  assert.equal((await call('POST', '/run', { id: '../../x', args })).status, 400);
  assert.equal((await call('POST', '/run', { id, args })).status, 200);
  assert.equal((await call('POST', '/run', { id, args })).status, 409);
  assert.ok(fs.existsSync(lockFile));
});

test('a silent machine loses its run and its connections', async t => {
  const { call, connect, target, lockFile } = await setup(t, { silentMs: 500 });
  await call('POST', '/run', { id, args });
  const { socket } = await connect(target, sourceAddress(parseOptions(args), 0));
  const closed = once(socket, 'close');
  await closed;
  assert.equal(fs.existsSync(lockFile), false);
  assert.equal((await call('POST', '/finish', { id, state: 'completed', records: [] })).status, 409);
});

test('finish scores with the Gateway log and keeps evidence', async t => {
  const { call, directory } = await setup(t);
  const at = s => new Date(Date.UTC(2026, 0, 1, 0, 0, s)).toISOString();
  fs.mkdirSync(path.join(directory, 'dataset'));
  fs.writeFileSync(path.join(directory, 'dataset/events.jsonl'), [['a', 'upstream_response'], ['b', 'policy_blocked']]
    .map(([request_id, outcome]) => JSON.stringify({ event: 'gateway_request', request_id, outcome, latency_ms: 2 })).join('\n') + '\n');
  fs.writeFileSync(path.join(directory, 'decisions.jsonl'),
    JSON.stringify({ time: Date.parse(at(10)) / 1000, state: 'Mixed_Traffic', rps: {}, rules: [{ ip: '127.0.0.12', action: 'block' }], replicas: { ready: 2 }, errors: [] }) + '\n{"cut');
  assert.equal((await call('GET', '/status')).body.decision.state, 'Mixed_Traffic');
  fs.writeFileSync(path.join(directory, 'decisions.jsonl'), fs.readFileSync(path.join(directory, 'decisions.jsonl'), 'utf8').split('\n')[0] + '\n');
  await call('POST', '/run', { id, args });
  const { body } = await call('POST', '/finish', { id, state: 'completed', started_at: at(0), ended_at: at(20), records: [
    { client_id: 'h', ground_truth: 'legitimate', request_id: 'a', status: 200, started_at: at(1) },
    { client_id: 'x', ground_truth: 'attack', request_id: 'b', status: 429, started_at: at(9) }] });
  assert.deepEqual([body.summary.human.refused, body.summary.bot.refused, body.summary.max_ready_pods, body.unjoined], [0, 1, 2, 0]);
  assert.equal(JSON.parse(fs.readFileSync(path.join(directory, 'runs', id, 'manifest.json'))).state, 'completed');
});
