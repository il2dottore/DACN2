'use strict';
// Headless runner for the lab LAN client (no browser GUI needed):
//   node cli.cjs Normal|Flash_Crowd|Mixed_Traffic|Pure_L7_DDoS|all [--seconds=60] [--seed=11] [--profile=standard]
// Needs the lab session and tunnel from start-lan.sh. Ctrl+C stops the run and still scores what was sent.
const { runScenario } = require('./runner.cjs');
const { plan } = require('./server.cjs');

const arg = (name, fallback) => process.argv.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const scenario = process.argv[2] ?? 'all';
const abort = new AbortController();
for (const name of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(name, () => abort.abort());

(async () => {
  const queue = plan({ scenario, seconds: arg('seconds', 60), seed: arg('seed', 1), profile: arg('profile', 'standard') });
  let failed = false;
  for (const args of queue) {
    if (abort.signal.aborted) break;
    console.log(`\n== ${args.join(' ')}`);
    let last = '';
    const result = await runScenario({ args, signal: abort.signal, onUpdate: ({ phase }) => {
      if (phase && phase !== last) console.log(`   ${last = phase}`); } });
    const addresses = [...new Set(Array.from({ length: result.options.human + result.options.bot },
      (_, i) => require('../scripts/lib/traffic-plan.cjs').sourceAddress(result.options, i, result.pool)))];
    console.log(`   ${result.state}: ${result.requests} request, nguồn ${addresses.join(' ')}`);
    if (result.failure) console.log(`   lỗi: ${result.failure}`);
    if (result.summary) console.log(JSON.stringify(result.summary, null, 1));
    if (result.state !== 'completed') { failed = true; break; }
    // Firewall blocks last 60 s; the next phase uses other addresses, but let the backend cool down briefly.
  }
  process.exit(failed ? 1 : 0);
})().catch(error => { console.error(error.message); process.exit(1); });
