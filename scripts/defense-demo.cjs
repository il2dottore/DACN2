'use strict';
// Measured defence demo on K3s: Normal -> Flash_Crowd -> Mixed_Traffic -> Pure_L7_DDoS -> cooldown.
// Starts its own live session, drives the bounded generator, stops everything, then compares what
// the firewall, classifier and autoscaler did with the generator's ground truth.
//   node scripts/defense-demo.cjs [--seconds=60] [--seed=1] [--profile=standard|hard|blind] [--capacity=3]
//        [--clients=10..100]   many source addresses sharing the same total rate
//        [--crowd-evidence]   also use cross-client firewall evidence
// Ctrl+C stops the generator and the session; the backend returns to 1 Pod.
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const { summarize } = require('./lib/defense-summary.cjs');

const root = path.resolve(__dirname, '..');
const PHASES = ['Normal', 'Flash_Crowd', 'Mixed_Traffic', 'Pure_L7_DDoS'];
const COOLDOWN_LIMIT_MS = 120000;

function parse(args) {
  const options = { seconds: 60, seed: 1, profile: 'standard', capacity: 3 };
  for (const arg of args) {
    if (arg === '--crowd-evidence') { options.crowdEvidence = true; continue; }
    const match = /^--(seconds|seed|profile|capacity|clients)=([\w.]+)$/.exec(arg);
    if (!match) throw Error('Use --seconds=N --seed=N --profile=standard|hard|blind --capacity=RPS_PER_POD --clients=N');
    options[match[1]] = match[1] === 'profile' ? match[2] : Number(match[2]);
  }
  if (!(options.seconds >= 20 && options.seconds <= 300)) throw Error('--seconds must be 20..300');
  return options;
}

const jsonl = file => fs.existsSync(file)
  ? fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line)) : [];
function run(args, options = {}) {
  const child = spawn(process.execPath, args, { cwd: root, stdio: ['ignore', 'pipe', 'inherit'], ...options });
  let output = '';
  child.stdout.on('data', data => { output += data; if (options.echo) process.stdout.write(data); });
  child.finished = new Promise(resolve => child.once('close', code => resolve({ code, output })));
  return child;
}

async function main() {
  const options = parse(process.argv.slice(2));
  const lock = path.join(root, '.local-backups/ui-live/session.lock');
  if (fs.existsSync(lock)) throw Error('A live session is already running; stop it first: scripts/defense-lab.sh stop');
  let generator, stopping = false;
  // Own process group: Ctrl+C reaches this script only, which then stops both children in order.
  const live = run(['scripts/dashboard-live.cjs', '--team-db', '--test-db', '--traffic-lab', '--no-browser', '--k8s',
    `--capacity=${options.capacity}`, ...(options.crowdEvidence ? ['--crowd-evidence'] : [])], { detached: true, echo: true });
  const stop = () => { stopping = true; generator?.kill('SIGTERM'); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  const phases = [];
  let session;
  try {
    for (let i = 0; i < 180 && !session; i++) {
      if (stopping || live.exitCode !== null) throw Error('The live session did not start.');
      await delay(1000);
      try {
        const id = JSON.parse(fs.readFileSync(lock, 'utf8')).sessionId;
        const response = await fetch('http://127.0.0.1:5173/api/live/snapshot', { signal: AbortSignal.timeout(2000) });
        const directory = path.join(root, '.local-backups/ui-live', id);
        if (response.ok && fs.existsSync(path.join(directory, 'decisions.jsonl'))) session = directory;
      } catch { /* still starting */ }
    }
    if (!session) throw Error('The live session was not ready in 180 s.');
    for (const [index, scenario] of PHASES.entries()) {
      if (stopping) break;
      console.log(`\n== ${scenario}, ${options.seconds} s`);
      // A different seed per phase gives every phase its own client addresses.
      generator = run(['scripts/generate-traffic.cjs', scenario, `--seconds=${options.seconds}`, `--seed=${options.seed + index}`,
        `--profile=${options.profile}`, ...(options.clients ? [`--clients=${options.clients}`] : []), ...(options.profile === 'blind' ? ['--holdout'] : [])], { detached: true });
      const { output } = await generator.finished;
      const result = JSON.parse(output.trim().split('\n').at(-1));
      console.log(`   ${result.state}, ${result.requests} requests${result.failure ? ': ' + result.failure : ''}`);
      phases.push(result);
      if (result.state === 'failed') break;
    }
    const cooldownFrom = Date.now();
    while (!stopping && Date.now() - cooldownFrom < COOLDOWN_LIMIT_MS) {
      if (jsonl(path.join(session, 'decisions.jsonl')).filter(d => d.replicas).at(-1)?.replicas.ready === 1) break;
      await delay(2000);
    }
  } finally {
    live.kill('SIGTERM');
    await live.finished;
  }
  const report = score(session, phases.map(p => p.out), options);
  const file = path.join(session, 'defense-report.json');
  fs.writeFileSync(file, JSON.stringify(report, null, 2) + '\n');
  print(report);
  console.log(`\nReport: ${file}`);
  if (report.incomplete) process.exitCode = 1;
}

function score(session, directories, options) {
  const rows = jsonl(path.join(session, 'decisions.jsonl'));
  const decisions = rows.filter(row => row.state);
  const events = jsonl(path.join(session, 'dataset/events.jsonl')).filter(e => e.event === 'gateway_request');
  const phases = directories.map(directory => {
    const manifest = JSON.parse(fs.readFileSync(path.join(directory, 'manifest.json'), 'utf8'));
    return { ...summarize({ scenario: manifest.options.scenario, started_at: manifest.started_at, ended_at: manifest.ended_at },
      jsonl(path.join(directory, 'ground-truth.jsonl')), decisions, events), generator: manifest.state, directory };
  });
  return { options, session, phases, incomplete: phases.length < PHASES.length || phases.some(p => p.generator !== 'completed'),
    scale_changes: decisions.filter(d => ['scale_up', 'scale_down'].includes(d.scale))
      .map(d => ({ at: d.at, action: d.scale, replicas: d.replicas.desired, state: d.state, admitted_rps: d.rps.admitted })),
    scale_up_ready_s: rows.filter(row => row.event === 'scale_up_ready').map(row => row.seconds),
    final_replicas: decisions.at(-1)?.replicas ?? null };
}

function print(report) {
  const of = s => s.requests ? `${s.refused}/${s.requests} (${s.clients_refused}/${s.clients} clients)` : '-';
  console.log('\nScenario        Human refused            Bot refused              1st bot refusal  human p95  Pods  AI states');
  for (const p of report.phases) console.log(p.scenario.padEnd(15), of(p.human).padEnd(24), of(p.bot).padEnd(24),
    (p.bot.first_refusal_s === null ? '-' : p.bot.first_refusal_s.toFixed(1) + ' s').padEnd(16),
    (p.human_latency_ms.p95 === null ? '-' : p.human_latency_ms.p95.toFixed(1) + ' ms').padEnd(10), String(p.max_ready_pods).padEnd(5), JSON.stringify(p.states));
  for (const c of report.scale_changes) console.log(`${c.action} -> ${c.replicas} (${c.state}, ${c.admitted_rps} req/s)`);
  console.log(`Scale-up to Ready: ${report.scale_up_ready_s.join(', ') || '-'} s; final: ${JSON.stringify(report.final_replicas)}`);
}

if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1; });
module.exports = { parse, summarize };
