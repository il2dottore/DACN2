'use strict';
// Bounded closed-loop capacity probe for ONE lab backend Pod (lab target only).
// Usage: node scripts/measure-capacity.cjs http://<cluster-ip>:3000/courses [seconds-per-step]
const http = require('node:http');
const target = new URL(process.argv[2] ?? '');
const seconds = Number(process.argv[3] ?? 15);
if (!['10.','127.'].some(p => target.hostname.startsWith(p)) || seconds < 5 || seconds > 30)
  throw Error('Lab-only: private cluster/loopback target and 5..30 s per step');
const agent = new http.Agent({ keepAlive: true, maxSockets: 64 });
function once() {
  return new Promise(resolve => {
    const start = performance.now();
    http.get(target, { agent, timeout: 5000 }, res => {
      res.resume();
      res.on('end', () => resolve({ ok: res.statusCode === 200, ms: performance.now() - start }));
    }).on('error', () => resolve({ ok: false, ms: performance.now() - start }))
      .on('timeout', function () { this.destroy(); });
  });
}
async function step(concurrency) {
  const end = Date.now() + seconds * 1000, latencies = [];
  let errors = 0;
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (Date.now() < end) {
      const r = await once();
      if (r.ok) latencies.push(r.ms); else errors++;
    }
  }));
  latencies.sort((a, b) => a - b);
  const p = q => latencies.length ? latencies[Math.min(latencies.length - 1, Math.floor(q * latencies.length))] : null;
  return { concurrency, rps: +(latencies.length / seconds).toFixed(1), p50_ms: +p(.5).toFixed(1), p95_ms: +p(.95).toFixed(1), errors };
}
(async () => {
  const results = [];
  for (const c of [1, 2, 4, 8, 16, 32]) {
    const r = await step(c);
    results.push(r);
    console.log(JSON.stringify(r));
  }
  agent.destroy();
  console.log(JSON.stringify({ target: target.href, seconds_per_step: seconds, results }));
})();
