'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const { parseOptions, validateSession, seededRandom, clientPlans, sourceAddress, PROFILES } = require('./lib/traffic-plan.cjs');
const { replay, VERSION } = require('./lib/feature-window.cjs');
const { labelFor } = require('./lib/training-data.cjs');
const { sourceProxy, nodeClient } = require('./lib/traffic-clients.cjs');
const { chromeClient, dispatch, newCounts, origin, gateway } = require('./lib/traffic-run.cjs');
const { calibrate, resumedJa4 } = require('./lib/calibration.cjs');

const root = path.resolve(__dirname, '..');
const base = path.join(root, '.local-backups/traffic');
const holdoutBase = path.join(root, '.local-backups/model-holdouts/traffic');
// Firewalled traffic is neither training nor holdout data: refusals change what is observed.
const defenseBase = path.join(root, '.local-backups/defense-tests/traffic');
const baseFor = purpose => ({ model_holdout: holdoutBase, defense_lab: defenseBase })[purpose] ?? base;
const lockFile = path.join(base, 'session.lock');
let interrupted = false;
process.on('SIGINT', () => { interrupted = true; });
process.on('SIGTERM', () => { interrupted = true; });

async function snapshot() {
  const response = await fetch(origin + '/api/live/snapshot', { signal: AbortSignal.timeout(3000), redirect: 'error' });
  if (!response.ok) throw Error('Live snapshot unavailable');
  return response.json();
}

function readJSON(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function writeJSON(file, value) {
  const temporary = file + '.tmp';
  fs.writeFileSync(temporary, JSON.stringify(value, null, 2));
  fs.renameSync(temporary, file);
}

// Emergency brake: stop before the machine runs out of memory.
const MIN_AVAILABLE_MB = 1024;
function availableMB() {
  try { return Number(/MemAvailable:\s+(\d+)/.exec(fs.readFileSync('/proc/meminfo', 'utf8'))[1]) / 1024; }
  catch { return Infinity; } // Windows: no such file
}

function requestStop() {
  const lock = readJSON(lockFile);
  if (!/^traffic-[a-f0-9-]{36}$/.test(lock.id)) throw Error('Invalid generator lock');
  fs.writeFileSync(path.join(baseFor(lock.purpose), lock.id, 'stop.request'), '');
  console.log('Generator stop requested; Live remains available.');
}

async function exportDataset(source, destination, records, startedAt, endedAt, scenario, sessionId, context = { state: 'completed' }) {
  const selected = new Set(records.map(row => row.request_id).filter(Boolean));
  // Source collector already imposes a bounded 100k-event session.
  const events = fs.readFileSync(path.join(source, 'events.jsonl'), 'utf8')
    .split('\n').filter(Boolean).map(line => JSON.parse(line));
  const requests = events.filter(event => event.event === 'gateway_request' && selected.has(event.request_id));
  const missingResponses = records.filter(row => !row.request_id).length;
  const unjoined = selected.size - new Set(requests.map(event => event.request_id)).size;
  const behaviorCaptured = !Object.values(PROFILES).some(p => p.version === context.generator_version) || records.every(row => row.behavior_version === context.generator_version);
  const trustworthy = records.length > 0 && missingResponses === 0 && unjoined === 0 && behaviorCaptured && context.state === 'completed' && labelFor(records, scenario) !== null && requests.every(r => r.schema_version === 2);
  const connections = new Set(requests.map(event => event.connection_id));
  const metadata = events.filter(event => ['gateway_tls', 'gateway_h2', 'gateway_h2_stream'].includes(event.event) && connections.has(event.connection_id));
  fs.mkdirSync(destination);
  fs.writeFileSync(path.join(destination, 'events.jsonl'), [...metadata, ...requests].map(event => JSON.stringify(event)).join('\n') + '\n');
  const labelFile = path.join(destination, 'request-labels.jsonl');
  fs.writeFileSync(labelFile, records.map(r => JSON.stringify(r) + '\n').join(''));
  const profiles = path.join(source, 'fingerprint-profiles.json');
  if (context.profiles) writeJSON(path.join(destination, 'fingerprint-profiles.json'), context.profiles);
  else if (fs.existsSync(profiles)) fs.copyFileSync(profiles, path.join(destination, 'fingerprint-profiles.json'));
  const labels = new Map(records.map(r => [r.request_id, r])), windowLabels = {};
  for (let t = Date.parse(startedAt), i = 0; t < Date.parse(endedAt); t += 5000, i++) {
    const observed = requests.filter(r => Date.parse(r.started_at) >= t && Date.parse(r.started_at) < t + 5000).map(r => labels.get(r.request_id)).filter(Boolean);
    windowLabels[i] = trustworthy ? labelFor(observed, scenario) : null;
  }
  writeJSON(path.join(destination, 'manifest.json'), {
    schema_version: VERSION,
    generator_version: context.generator_version ?? 'traffic-behavior.v2',
    experiment_seed: context.seed ?? null,
    workload_profile: context.profile ?? null,
    environment_sha256: context.environment ? createHash('sha256').update(JSON.stringify(context.environment)).digest('hex') : null,
    session_id: sessionId,
    source_gateway_session_id: path.basename(path.dirname(source)),
    split_group_id: path.basename(path.dirname(source)),
    started_at: startedAt,
    state: 'closed',
    window_label: trustworthy ? labelFor(records, scenario) : null,
    window_labels: windowLabels,
    requested_scenario: scenario,
    data_quality: trustworthy ? 'joined' : 'incomplete',
    label_source: 'generator_ground_truth',
    events_sha256: createHash('sha256').update(fs.readFileSync(path.join(destination, 'events.jsonl'))).digest('hex'),
    ground_truth_sha256: createHash('sha256').update(fs.readFileSync(labelFile)).digest('hex'),
    profiles_sha256: fs.existsSync(path.join(destination, 'fingerprint-profiles.json')) ? createHash('sha256').update(fs.readFileSync(path.join(destination, 'fingerprint-profiles.json'))).digest('hex') : null,
    dataset_scope: 'generator_attributed_requests',
    selected_request_count: requests.length,
    unjoined_request_count: unjoined,
    missing_response_ids: missingResponses,
  });
  return replay(destination, endedAt);
}

async function main() {
  if (process.argv[2] === 'stop') return requestStop();
  const options = parseOptions(process.argv.slice(2));
  const version = PROFILES[options.profile].version;
  const liveLock = readJSON(path.join(root, '.local-backups/ui-live/session.lock'));
  const liveDirectory = path.join(root, '.local-backups/ui-live', liveLock.sessionId);
  if (!/^\d+$/.test(liveLock.sessionId)) throw Error('Invalid Live lock');
  const liveReport = readJSON(path.join(liveDirectory, 'result.json'));
  validateSession(liveLock, liveReport, await snapshot());
  // Many-source runs are for the firewall only; datasets keep their 3-4 client design.
  if (options.clients && !liveReport.defense) throw Error('--clients needs a defence session: scripts/defense-lab.sh start');
  if (availableMB() < MIN_AVAILABLE_MB) throw Error('Not enough free memory to start');
  const { chromium } = require('../dashboard/node_modules/playwright');
  const id = 'traffic-' + randomUUID();
  const purpose = liveReport.defense ? 'defense_lab' : options.holdout ? 'model_holdout' : null;
  const out = path.join(baseFor(purpose), id);
  for (const directory of [base, baseFor(purpose)]) fs.mkdirSync(directory, { recursive: true });
  const lockFd = fs.openSync(lockFile, 'wx');
  fs.writeSync(lockFd, JSON.stringify({ id, pid: process.pid, ...(purpose ? { purpose } : {}) }));
  fs.closeSync(lockFd);
  fs.mkdirSync(out);
  const records = [];
  const clients = [];
  const rng = seededRandom(options.seed);
  let browser, profiles, environment, state = 'starting', failure = null;
  let startedAt, endedAt;
  const dispatchCounts = newCounts();
  const manifest = {
    id, options, generator_version: version, source_gateway_session_id: liveLock.sessionId,
    split_group_id: liveLock.sessionId,
    purpose: 'bounded_scenario_pilot', engine: options.engine,
    limitations: ['source aliases are real loopback endpoints, not distributed Internet users',
      'scenario labels express controlled workload roles, not proven saturation', 'Markov fitted later from Normal training groups only'],
  };
  const emergency = setTimeout(() => { interrupted = true; browser?.close().catch(() => { }); }, (options.seconds + 60) * 1000);
  let monitor;
  try {
    if (options.engine !== 'node') browser = await chromium.launch({
      channel: 'chrome', headless: true, timeout: 20000,
      args: ['--ignore-certificate-errors-spki-list=' + liveReport.browserSPKI,
        '--disable-background-networking'],
    });
    const html = await (await fetch(origin + '/dashboard', { signal: AbortSignal.timeout(4000) })).text();
    const meta = name => html.match(new RegExp('<meta[^>]*name="' + name + '"[^>]*content="([^"]*)"'))?.[1];
    const settings = { gateway: meta('dacn2-gateway'), token: meta('dacn2-session'), ids: meta('dacn2-fixtures') };
    if (settings.gateway !== gateway || !/^[a-f0-9]{64}$/.test(settings.token ?? '')) throw Error('Invalid local configuration');
    const ca = fs.readFileSync(path.join(liveDirectory, 'tls/cert.pem'));
    const calibration = [];
    const plans = clientPlans(options);
    manifest.client_profiles = plans;
    environment = plans.map(({ id, engine, fetch_assets, query_probability, ua_override_probability }) =>
      ({ id, engine, fetch_assets, query_probability, ua_override_probability }));
    manifest.environment_sha256 = createHash('sha256').update(JSON.stringify(environment)).digest('hex');
    for (const plan of plans) {
      const ids = (settings.ids || '').split(',');
      if (!ids.length || ids.some(value => !/^[1-9][0-9]*$/.test(value))) throw Error('Invalid fixture IDs');
      const { engine } = plan;
      if (interrupted || availableMB() < MIN_AVAILABLE_MB) throw Error('Stopped while opening clients');
      // A crowd gets its own /24 per seed, so no phase reuses an address blocked in another.
      const localAddress = sourceAddress(options, clients.length);
      const client = { ...plan, settings, courseIds: ids, busy: false, next: 0, actions: 0 };
      clients.push(client);
      if (engine === 'node') {
        const transport = await nodeClient({ localAddress, ca, token: settings.token });
        client.send = transport.send; client.close = transport.close;
      } else {
        const proxy = await sourceProxy(localAddress); client.close = () => proxy.close();
        client.send = await chromeClient(browser, proxy.url, settings.token);
      }
      // Send the first HEADERS promptly: the bounded fingerprint observer has
      // a 2-second deadline and must not wait for other browsers to start.
      calibration.push({ client, result: await client.send('/courses') });
    }
    profiles = await calibrate({
      liveDirectory, defense: liveReport.defense,
      calibration: calibration.map(({ client, result }) => ({ engine: client.engine, status: result.status, request_id: result.request_id })),
      engines: { node: process.versions.node, chrome: browser?.version() ?? null }
    });
    validateSession(liveLock, liveReport, await snapshot());
    startedAt = new Date().toISOString();
    state = 'running';
    writeJSON(path.join(out, 'manifest.json'), { ...manifest, state, started_at: startedAt });
    monitor = setInterval(() => {
      if (fs.existsSync(path.join(out, 'stop.request'))) interrupted = true;
      if (availableMB() < MIN_AVAILABLE_MB) { interrupted = true; failure ??= 'Stopped: less than 1 GB of memory available'; }
      try {
        if (readJSON(path.join(root, '.local-backups/ui-live/session.lock')).sessionId !== liveLock.sessionId) interrupted = true;
      } catch { interrupted = true; }
    }, 250);
    const recorded = await dispatch({
      clients, options, rng, id, version, counts: dispatchCounts, stopped: () => interrupted,
      record: row => {
        records.push(row);
        fs.appendFileSync(path.join(out, 'ground-truth.jsonl'), JSON.stringify(row) + '\n');
      }
    });
    if (!recorded) failure = 'Ground-truth recording failed';
    endedAt = new Date().toISOString();
    state = failure ? 'failed' : interrupted ? 'interrupted' : 'completed';
  } catch (error) {
    state = 'failed';
    failure = error.code === 'ENOENT' ? 'Required local file missing' : String(error.message).replace(/[a-f0-9]{64}/g, '[redacted]').slice(0, 1000);
  } finally {
    clearTimeout(emergency);
    clearInterval(monitor);
    await browser?.close().catch(() => { });
    for (const client of clients) await client.close?.();
    endedAt ||= new Date().toISOString();
    let dataset;
    if (startedAt) {
      await delay(300);
      try {
        dataset = await exportDataset(path.join(liveDirectory, 'dataset'), path.join(out, 'dataset'),
          records, startedAt, endedAt, options.scenario, id, {
            state, profiles, generator_version: version,
          profile: options.profile, seed: options.seed, environment
        });
        if (dataset.data_quality !== 'joined') {
          state = 'failed';
          failure = records.find(row => row.error_detail)?.error_detail ||
            'Incomplete request attribution; inspect ground-truth.jsonl and source logs';
        }
      } catch {
        state = 'failed';
        failure = 'Dataset export failed; retain ground-truth.jsonl and source Live logs for recovery';
      }
    }
    writeJSON(path.join(out, 'manifest.json'), {
      ...manifest, state, failure,
      started_at: startedAt || null, ended_at: endedAt, skipped_dispatches: dispatchCounts.all_clients_busy + dispatchCounts.no_client_ready,
      dispatch_counts: dispatchCounts,
      scheduler: 'bounded_offered_ticks_drop_when_unavailable',
      requests: records.length, errors: records.filter(row => row.status === null).length,
      statuses: records.reduce((counts, row) => { const key = String(row.status); counts[key] = (counts[key] || 0) + 1; return counts; }, {}),
      dataset: dataset || null, cleanup: 'generator_browser_closed_live_retained'
    });
    fs.unlinkSync(lockFile);
    console.log(JSON.stringify({ state, out, requests: records.length, rows: dataset?.rows, unjoined: dataset?.unjoined_request_count, failure }));
    if (state === 'failed') process.exitCode = 1;
  }
}

if (require.main === module) main().catch(error => {
  console.error(error.code === 'EEXIST' ? 'A generator is already running. Use: node scripts/generate-traffic.cjs stop' : error.message);
  process.exitCode = 1;
});
module.exports = { exportDataset, resumedJa4 };
