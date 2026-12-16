'use strict';
// Runs one scenario on this machine: opens Chrome/Node clients, sends traffic through the lab
// relay (scripts/lib/traffic-relay.cjs, reached over the SSH tunnel) and returns the lab's score.
const http = require('node:http');
const net = require('node:net');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { parseOptions, clientPlans, sourceAddress, seededRandom, PROFILES } = require('../scripts/lib/traffic-plan.cjs');
const { chromeClient, dispatch, newCounts } = require('../scripts/lib/traffic-run.cjs');
const { nodeClient, sourceProxy } = require('../scripts/lib/traffic-clients.cjs');
const os = require('node:os');

const RELAY = { host: '127.0.0.1', port: 18447 };
const TARGET = '127.0.0.1:18444'; // the Gateway as seen inside the lab machine

async function api(relay, method, route, body, timeout = 5000) {
  let response;
  try {
    response = await fetch(`http://${relay.host}:${relay.port}${route}`, { method, signal: AbortSignal.timeout(timeout),
      headers: { 'X-DACN2-Relay': '1', 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  } catch { throw Error('Không kết nối được máy lab. Kiểm tra cửa sổ SSH.'); }
  const value = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(value.error ?? `Máy lab trả lỗi ${response.status}`);
  return value;
}

// Chrome's proxy: adds the client's address to each CONNECT, then forwards raw bytes both ways.
async function relayProxy(relay, address) {
  const sockets = new Set();
  const server = http.createServer((req, res) => { res.writeHead(403); res.end(); });
  server.on('connect', (req, client, head) => {
    client.on('error', () => client.destroy());
    if (req.url !== TARGET) { client.end('HTTP/1.1 403 Forbidden\r\n\r\n'); return; }
    const upstream = net.connect(relay);
    upstream.setNoDelay(true);
    for (const socket of [client, upstream]) {
      sockets.add(socket);
      socket.on('error', () => { client.destroy(); upstream.destroy(); });
      socket.on('close', () => { sockets.delete(socket); client.destroy(); upstream.destroy(); });
    }
    upstream.once('connect', () => {
      // The relay's own "200 Connection Established" is what Chrome reads.
      upstream.write(`CONNECT ${TARGET} HTTP/1.1\r\nHost: ${TARGET}\r\nX-DACN2-Source: ${address}\r\n\r\n`);
      if (head.length) upstream.write(head);
      client.pipe(upstream);
      upstream.pipe(client);
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return { url: `http://127.0.0.1:${server.address().port}`, close: async () => {
    for (const socket of sockets) socket.destroy();
    await new Promise(resolve => server.close(resolve));
  } };
}

// The same CONNECT for the Node HTTP/2 client.
function relayDial(relay, address) {
  return () => new Promise((resolve, reject) => {
    const request = http.request({ ...relay, method: 'CONNECT', path: TARGET, headers: { Host: TARGET, 'X-DACN2-Source': address }, timeout: 4000 });
    request.once('connect', (response, socket) => {
      if (response.statusCode !== 200) { socket.destroy(); reject(Error('Relay refused the connection')); return; }
      socket.setNoDelay(true);
      resolve(socket);
    });
    request.once('timeout', () => request.destroy(Error('Relay timeout')));
    request.once('error', reject);
    request.end();
  });
}

// Direct mode: this machine is on the lab LAN, so each client binds its own real alias address
// (scripts/lan-aliases.sh) and talks to the Gateway's LAN listener; the relay only carries control calls.
function requireAliases(addresses) {
  const have = new Set(Object.values(os.networkInterfaces()).flat().map(entry => entry.address));
  const missing = addresses.filter(address => !have.has(address));
  if (missing.length) throw Error(`Thiếu địa chỉ IP alias trên máy này (${missing.slice(0, 3).join(', ')}...). Chạy: sudo scripts/lan-aliases.sh up`);
}

// onUpdate receives {phase, options, clients, started_at, status}; signal stops the run early.
async function runScenario({ args, signal, onUpdate = () => {}, relay = RELAY, launch }) {
  const options = parseOptions(args);
  const session = await api(relay, 'GET', '/session');
  const lan = session.lan ?? null;
  if (lan) requireAliases(Array.from({ length: options.human + options.bot }, (_, i) => sourceAddress(options, i, lan)));
  const skew = session.now - Date.now(); // ground truth is compared with lab logs, so use the lab's clock
  const now = () => Date.now() + skew;
  const id = 'traffic-' + randomUUID();
  const version = PROFILES[options.profile].version;
  const clients = [], records = [], counts = newCounts(), rng = seededRandom(options.seed);
  let browser, failure = null, startedAt = null, endedAt = null, misses = 0, halted = false, polling = false;
  const stopped = () => halted || signal?.aborted;
  await api(relay, 'POST', '/run', { id, args });
  const monitor = setInterval(async () => {
    if (polling) return;
    polling = true;
    try {
      const status = await api(relay, 'GET', '/status?run=' + id);
      misses = 0;
      if (status.stop_requested) halted = true;
      else if (status.run !== id) { halted = true; failure ??= 'Máy lab đã kết thúc lượt chạy.'; }
      onUpdate({ status });
    } catch (error) {
      if (++misses >= 3) { halted = true; failure ??= error.message; }
    } finally { polling = false; }
  }, 1000);
  const view = () => clients.map(({ id: name, role, engine, behavior, address, sent, refused, errors }) =>
    ({ id: name, role, engine, behavior, address, sent, refused, errors }));
  try {
    onUpdate({ phase: 'opening', options, clients: [], started_at: null });
    const plans = clientPlans(options);
    if (plans.some(plan => plan.engine === 'chrome')) browser = await (launch ?? launchChrome)(session.spki);
    const calibration = [];
    for (const plan of plans) {
      if (stopped()) break;
      const address = sourceAddress(options, clients.length, lan);
      const client = { ...plan, address, courseIds: session.courseIds, busy: false, next: 0, actions: 0, sent: 0, refused: 0, errors: 0 };
      clients.push(client);
      if (plan.engine === 'node') {
        const transport = lan
          ? await nodeClient({ ca: session.ca, token: session.token, localAddress: address, host: lan.host })
          : await nodeClient({ ca: session.ca, token: session.token, dial: relayDial(relay, address) });
        client.send = transport.send;
        client.close = transport.close;
      } else {
        const proxy = lan ? await sourceProxy(address, 18444, lan) : await relayProxy(relay, address);
        client.close = proxy.close;
        client.send = await chromeClient(browser, proxy.url, session.token, lan ? `https://${lan.host}:18444` : undefined);
      }
      // First request at once: the Gateway's fingerprint observer waits only 2 seconds.
      calibration.push({ engine: plan.engine, ...await client.send('/courses') });
      onUpdate({ clients: view() });
    }
    if (!stopped()) {
      await api(relay, 'POST', '/calibrate', { id, clients: calibration.map(({ engine, status, request_id }) => ({ engine, status, request_id })),
        engines: { node: process.versions.node, chrome: browser?.version() ?? null } });
      startedAt = new Date(now()).toISOString();
      onUpdate({ phase: 'running', started_at: Date.now() });
      const byId = new Map(clients.map(client => [client.id, client]));
      const recorded = await dispatch({ clients, options, rng, id, version, counts, stopped, now, record: row => {
        records.push(row);
        const client = byId.get(row.client_id);
        client.sent++;
        if (row.status === 429) client.refused++;
        if (row.status === null || row.status >= 500) client.errors++;
        onUpdate({ clients: view() });
      } });
      if (!recorded) failure ??= 'Không ghi được kết quả.';
      endedAt = new Date(now()).toISOString();
    }
  } catch (error) {
    failure ??= String(error.message).replace(/[a-f0-9]{64}/g, '[redacted]').slice(0, 500);
  } finally {
    clearInterval(monitor);
    onUpdate({ phase: 'scoring' });
    await browser?.close().catch(() => {});
    for (const client of clients) await client.close?.();
  }
  const state = failure ? 'failed' : stopped() ? 'interrupted' : 'completed';
  let score = {};
  try {
    score = await api(relay, 'POST', '/finish', { id, state, failure, started_at: startedAt, ended_at: endedAt ?? startedAt, records, counts }, 30000);
  } catch (error) { failure ??= error.message; }
  return { id, options, pool: lan, state: failure ? 'failed' : state, failure, requests: records.length, ...score };
}

async function launchChrome(spki) {
  const { chromium } = require('playwright-core');
  try {
    return await chromium.launch({ channel: 'chrome', headless: true, timeout: 20000,
      args: ['--ignore-certificate-errors-spki-list=' + spki, '--disable-background-networking'] });
  } catch (error) {
    throw Error(/not found|doesn't exist/i.test(error.message) ? 'Chưa cài Google Chrome trên máy này.' : error.message.split('\n')[0]);
  }
}

module.exports = { runScenario, api, RELAY };
