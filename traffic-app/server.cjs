'use strict';
// Local GUI: http://127.0.0.1:7070. Keeps one queue of scenarios and runs them one after another.
//   node server.cjs [--no-open]
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { spawn } = require('node:child_process');
const { runScenario, api, RELAY } = require('./runner.cjs');
const { parseOptions, sourceAddress } = require('../scripts/lib/traffic-plan.cjs');

const PORT = 7070;
const PHASES = ['Normal', 'Flash_Crowd', 'Mixed_Traffic', 'Pure_L7_DDoS'];
const RULE_MS = 90000; // firewall blocks last 60 s and may be renewed once after traffic stops

// Client count is fixed at the generator's default of 3-4 addresses, the setup the model was trained on.
// Many-address attacks are a measured limitation: scripts/defense-lab.sh demo --clients=N.
// Turns the form into generator arguments. Each scenario keeps its own seed offset, exactly as
// scripts/defense-demo.cjs does, so "seed 11" means the same run in both places.
function plan({ scenario, seconds, seed, profile }) {
  const chosen = scenario === 'all' ? PHASES : [scenario];
  return chosen.map(name => {
    const args = [name, `--seconds=${Number(seconds)}`, `--seed=${Number(seed) + PHASES.indexOf(name)}`, `--profile=${profile}`];
    if (profile === 'blind') args.push('--holdout');
    parseOptions(args);
    return args;
  });
}

function createApp({ run = runScenario, relay = RELAY, now = Date.now, host = '127.0.0.1', lab = '127.0.0.1' } = {}) {
  const state = { lab: { connected: false }, running: null, queue: [], results: [], notice: null };
  const used = new Map(); // address -> when its last run ended
  let abort = null, worker = null, pool = null; // pool: lab LAN addresses, once a run has shown them

  async function poll() {
    try {
      const status = await api(relay, 'GET', '/status', undefined, 3000);
      state.lab = { connected: true, ...status };
    } catch (error) { state.lab = { connected: false, error: error.message }; }
  }

  async function work() {
    while (state.queue.length && !abort.signal.aborted) {
      const args = state.queue.shift();
      state.running = { scenario: args[0], phase: 'opening', clients: [], started_at: null };
      let result;
      try {
        result = await run({ args, signal: abort.signal, relay, onUpdate: update => {
          const { status, ...rest } = update;
          if (status) state.lab = { connected: true, ...status };
          Object.assign(state.running, rest);
        } });
      } catch (error) { result = { state: 'failed', failure: error.message, options: parseOptions(args) }; }
      pool = result.pool ?? pool;
      for (let i = 0; i < result.options.human + result.options.bot; i++) used.set(sourceAddress(result.options, i, pool), now());
      state.results.push({ ...result, at: now() });
      if (result.state !== 'completed') break;
    }
    state.queue = [];
    state.running = null;
    worker = null;
  }

  const routes = {
    'GET /api/state': () => ({ now: now(), ...state }),
    'POST /api/start': form => {
      if (worker) throw Error('Đang chạy một kịch bản khác.');
      const queue = plan(form);
      const again = queue.some(args => {
        const options = parseOptions(args);
        return Array.from({ length: options.human + options.bot }, (_, i) => used.get(sourceAddress(options, i, pool)))
          .some(at => at !== undefined && now() - at < RULE_MS);
      });
      state.notice = again ? 'Seed này vừa chạy xong: một số IP có thể còn bị chặn từ lượt trước. Đổi seed hoặc chờ 90 giây để có kết quả sạch.' : null;
      state.queue = queue;
      abort = new AbortController();
      worker = work();
      return { ok: true };
    },
    'POST /api/stop': () => { state.queue = []; abort?.abort(); return { ok: true }; },
    'POST /api/clear': () => { state.results = []; return { ok: true }; },
  };

  const server = http.createServer(async (req, res) => {
    const reply = (status, type, value) => {
      res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY' });
      res.end(value);
    };
    // Only this page may drive the app: no DNS rebinding, no form posts from other sites.
    if ((req.headers.host ?? '').replace(/:\d+$/, '') !== host) return reply(403, 'text/plain', 'Refused');
    if (req.method === 'GET' && req.url === '/') return reply(200, 'text/html; charset=utf-8', fs.readFileSync(path.join(__dirname, 'ui/index.html'), 'utf8')
      .replace(/127\.0\.0\.1(?=:(3300|5173))/g, lab));
    const route = routes[`${req.method} ${req.url}`];
    if (!route) return reply(404, 'text/plain', 'Not found');
    if (req.method === 'POST' && req.headers['x-dacn2-app'] !== '1') return reply(403, 'text/plain', 'Refused');
    try {
      let text = '';
      for await (const chunk of req) if ((text += chunk).length > 4096) throw Error('Yêu cầu quá lớn.');
      reply(200, 'application/json', JSON.stringify(route(text ? JSON.parse(text) : {})));
    } catch (error) { reply(400, 'application/json', JSON.stringify({ error: error.message })); }
  });
  return { server, state, poll, busy: () => Boolean(worker), stop: async () => { routes['POST /api/stop'](); await worker; } };
}

function openWindow(url) {
  // An app window when Chrome is installed, otherwise the default browser. start resolves both.
  if (process.platform !== 'win32') return;
  const child = spawn('cmd', ['/c', 'start', '', 'chrome', `--app=${url}`, '--window-size=1180,900'], { stdio: 'ignore', windowsHide: true });
  child.on('exit', code => { if (code) spawn('cmd', ['/c', 'start', '', url], { stdio: 'ignore', windowsHide: true }).on('error', () => {}); });
  child.on('error', () => {});
}

if (require.main === module) {
  // --host: this machine's lab address, so the Windows browser opens the GUI by IP. --lab: where Grafana and Dashboard are.
  const flag = name => process.argv.find(arg => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
  const host = flag('host') ?? '127.0.0.1';
  const app = createApp({ host, lab: flag('lab') });
  app.server.on('error', error => {
    console.error(error.code === 'EADDRINUSE' ? `Cong ${PORT} dang dung: ung dung co the da mo san.` : error.message);
    process.exit(1);
  });
  app.server.listen(PORT, host, () => {
    const url = `http://${host}:${PORT}`;
    console.log(`DACN2 Traffic: ${url}  (Ctrl+C de thoat)`);
    if (!process.argv.includes('--no-open')) openWindow(url);
  });
  const timer = setInterval(() => { if (!app.busy()) void app.poll(); }, 2000);
  void app.poll();
  let closing = false;
  for (const name of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(name, async () => {
    if (closing) return;
    closing = true;
    clearInterval(timer);
    await app.stop();
    process.exit(0);
  });
}

module.exports = { createApp, plan };
