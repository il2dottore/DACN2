'use strict';
// Lets traffic-app, running on another machine, drive this lab session. Loopback only: the other
// machine reaches it through an SSH tunnel. The relay forwards bytes, so TLS/JA4/HTTP2 still come
// from the remote Chrome or Node; it only gives each client its own 127.0.x.y source address.
// One run at a time, only with options parseOptions() accepts, only towards this session's Gateway.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const { parseOptions, sourceAddress, PROFILES } = require('./traffic-plan.cjs');
const { tunnel } = require('./traffic-clients.cjs');
const { calibrate } = require('./calibration.cjs');
const { summarize } = require('./defense-summary.cjs');

const RELAY_PORT = 18447;
const MAX_BODY = 8 << 20, MAX_RECORDS = 6500, SILENT_MS = 15000;
const STATES = ['completed', 'interrupted', 'failed'];

const jsonl = file => fs.existsSync(file)
  ? fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line)) : [];

// Last complete controller decision, without re-reading a long log every second.
function lastDecision(file) {
  if (!fs.existsSync(file)) return null;
  const fd = fs.openSync(file, 'r');
  try {
    const { size } = fs.fstatSync(fd), length = Math.min(size, 256 << 10);
    const buffer = Buffer.alloc(length);
    fs.readSync(fd, buffer, 0, length, size - length);
    for (const line of buffer.toString().split('\n').reverse()) {
      try { const row = JSON.parse(line); if (row.state) return row; } catch { /* cut or still being written */ }
    }
    return null;
  } finally { fs.closeSync(fd); }
}

function refuse(status, message) { return Object.assign(Error(message), { status }); }

async function body(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    if ((size += chunk.length) > MAX_BODY) throw refuse(413, 'Body too large');
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString()); } catch { throw refuse(400, 'JSON required'); }
}

// session: {sessionId, token, courseIds, spki, ca, capacity, crowdEvidence}
async function startRelay({ liveDirectory, session, evidence, lockFile, port = RELAY_PORT, gatewayPort = 18444, silentMs = SILENT_MS }) {
  let run = null;
  const sockets = new Set();

  function release() {
    if (!run) return;
    clearInterval(run.watch);
    fs.rmSync(lockFile, { force: true });
    run = null;
    for (const socket of sockets) socket.destroy();
  }

  const current = id => { if (!run || run.id !== id) throw refuse(409, 'This run is no longer active'); return run; };

  const routes = {
    'GET /session': () => ({ ...session, now: Date.now() }),

    'GET /status': (_, query) => {
      if (run && query.get('run') === run.id) run.seen = Date.now();
      const decision = lastDecision(path.join(liveDirectory, 'decisions.jsonl'));
      return { now: Date.now(), session_id: session.sessionId, run: run?.id ?? null,
        // Same emergency stop as the local generator: node scripts/generate-traffic.cjs stop
        stop_requested: Boolean(run && fs.existsSync(path.join(run.out, 'stop.request'))),
        decision: decision && { time: decision.time, state: decision.state, rps: decision.rps,
          replicas: decision.replicas, rules: decision.rules.map(({ ip, action }) => ({ ip, action })) } };
    },

    'POST /run': ({ id, args }) => {
      if (!/^traffic-[a-f0-9-]{36}$/.test(id) || !Array.isArray(args) || !args.every(a => typeof a === 'string')) throw refuse(400, 'Invalid run');
      let options;
      try { options = parseOptions(args); } catch (error) { throw refuse(400, error.message); }
      if (run) throw refuse(409, 'Another run is active');
      fs.mkdirSync(path.dirname(lockFile), { recursive: true });
      try { fs.writeFileSync(lockFile, JSON.stringify({ id, pid: process.pid, purpose: 'defense_lab' }), { flag: 'wx' }); }
      catch (error) { throw error.code === 'EEXIST' ? refuse(409, 'A generator is already running in the lab machine') : error; }
      const out = path.join(evidence, id);
      const count = options.human + options.bot, startedAt = Date.now();
      run = { id, options, out, seen: startedAt, addresses: new Set(Array.from({ length: count }, (_, i) => sourceAddress(options, i))) };
      // The other machine may vanish: free the lab when it goes silent or overruns.
      run.watch = setInterval(() => {
        if (Date.now() - run.seen > silentMs || Date.now() - startedAt > (options.seconds + 180) * 1000) release();
      }, 1000);
      fs.mkdirSync(out, { recursive: true });
      return { options };
    },

    'POST /calibrate': async ({ id, clients, engines }) => {
      const { options } = current(id);
      if (!Array.isArray(clients) || clients.length !== options.human + options.bot ||
        !clients.every(c => ['chrome', 'node'].includes(c?.engine) && typeof c.request_id === 'string')) throw refuse(400, 'Invalid calibration');
      const profiles = await calibrate({ liveDirectory, defense: true, calibration: clients,
        engines: { node: String(engines?.node), chrome: String(engines?.chrome) } });
      return { entries: profiles.entries.length };
    },

    'POST /finish': async ({ id, state, failure, started_at, ended_at, records, counts }) => {
      const { options, out } = current(id);
      const time = value => Number.isFinite(Date.parse(value));
      if (!STATES.includes(state) || !Array.isArray(records) || records.length > MAX_RECORDS ||
        (records.length && !(time(started_at) && time(ended_at)))) throw refuse(400, 'Invalid result');
      release();
      fs.writeFileSync(path.join(out, 'ground-truth.jsonl'), records.map(r => JSON.stringify(r) + '\n').join(''));
      await delay(300);
      const events = jsonl(path.join(liveDirectory, 'dataset/events.jsonl')).filter(e => e.event === 'gateway_request');
      const seen = new Set(events.map(e => e.request_id));
      const unjoined = records.filter(r => !seen.has(r.request_id)).length;
      const summary = records.length ? summarize({ scenario: options.scenario, started_at, ended_at }, records,
        jsonl(path.join(liveDirectory, 'decisions.jsonl')).filter(d => d.state), events) : null;
      fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify({ id, options, state, failure: failure ?? null,
        generator_version: PROFILES[options.profile].version, purpose: 'defense_lab', generator_host: 'remote traffic-app',
        source_gateway_session_id: session.sessionId, started_at, ended_at, requests: records.length,
        unjoined_request_count: unjoined, dispatch_counts: counts ?? null, summary }, null, 2));
      return { summary, unjoined, evidence: out };
    },
  };

  const server = http.createServer(async (req, res) => {
    const reply = (status, value) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(value));
    };
    try {
      // A web page cannot send this header without a preflight, which is never granted;
      // the Host check stops DNS rebinding.
      if (req.headers['x-dacn2-relay'] !== '1' || !/^127\.0\.0\.1:\d+$/.test(req.headers.host ?? '')) throw refuse(403, 'Refused');
      const url = new URL(req.url, 'http://127.0.0.1');
      const route = routes[`${req.method} ${url.pathname}`];
      if (!route) throw refuse(404, 'Unknown route');
      reply(200, await route(req.method === 'POST' ? await body(req) : null, url.searchParams));
    } catch (error) {
      reply(error.status ?? 500, { error: error.message });
    }
  });
  server.on('connect', (req, client, head) => {
    client.on('error', () => client.destroy());
    const localAddress = req.headers['x-dacn2-source'];
    if (req.url !== `127.0.0.1:${gatewayPort}` || !run?.addresses.has(localAddress) || sockets.size >= 512) {
      client.end('HTTP/1.1 403 Forbidden\r\n\r\n');
      return;
    }
    tunnel({ client, head, localAddress, gatewayPort, sockets });
  });
  server.listen(port, '127.0.0.1');
  await once(server, 'listening');
  return { port: server.address().port, close: async () => {
    release();
    for (const socket of sockets) socket.destroy();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  } };
}

module.exports = { startRelay, RELAY_PORT };
