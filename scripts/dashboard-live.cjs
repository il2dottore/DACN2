// Persistent demo defaults to dacn2. Explicit --test-db retains disposable QA fixtures.
const fs = require('node:fs'),
  path = require('node:path'),
  net = require('node:net'),
  https = require('node:https');
const { X509Certificate, createHash, randomBytes } = require('node:crypto');
const { spawn, execFileSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { setTimeout: delay } = require('node:timers/promises');
const { runCommand } = require('./lib/lab-command.cjs');
const { prepareCourses, cleanupCourses } = require('./lib/dashboard-data.cjs');
const { createLiveAdapter } = require('../dashboard/server/live-adapter.cjs');
const { loadLiveConfig } = require('./lib/dashboard-config.cjs');
const { createCollector } = require('./lib/feature-window.cjs');
const { startRelay, RELAY_PORT } = require('./lib/traffic-relay.cjs');
const root = path.resolve(__dirname, '..');
const testMode = process.argv.includes('--test-db');
const database = testMode ? 'dacn2_test' : 'dacn2';
const teamMode = process.argv.includes('--team-db');
const trafficLab = process.argv.includes('--traffic-lab');
if (trafficLab && !testMode) {
  console.error('--traffic-lab requires --test-db');
  process.exit(1);
}
// --k8s: the Gateway forwards to the dacn2-app Service on K3s, and defense-controller.py
// classifies windows, installs firewall rules and scales the backend.
const k8sMode = process.argv.includes('--k8s') && process.argv[2] !== 'stop';
const flag = name => process.argv.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const modelDir = path.resolve(root, flag('model') ?? 'models/dacn2-v8-12f');
const capacity = Number(flag('capacity'));
// Optional cross-client firewall evidence; off unless asked for.
const crowdEvidence = process.argv.includes('--crowd-evidence');
const POLICY_ADDR = '127.0.0.1:18446', METRICS_HOST = '10.42.0.1', METRICS_PORT = 19100;
if (k8sMode && !(trafficLab && teamMode && capacity >= 0.5 && capacity <= 100000)) {
  console.error('--k8s requires --team-db --test-db --traffic-lab and --capacity=RPS_PER_POD (0.5..100000)');
  process.exit(1);
}
// --traffic-relay: traffic-app on another machine may drive this session (see lib/traffic-relay.cjs).
const relayMode = process.argv.includes('--traffic-relay');
if (relayMode && !k8sMode && process.argv[2] !== 'stop') {
  console.error('--traffic-relay requires --k8s');
  process.exit(1);
}
// --lan-ip=192.168.145.10: the Gateway also listens on that private address, so lab clients on the same
// LAN (traffic-app on dacn2-client, with alias addresses 192.168.145.28-127) arrive with their real IP.
const lanIp = flag('lan-ip');
if (lanIp !== undefined && !(relayMode && /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))(\.\d{1,3}){2,3}$/.test(lanIp))) {
  console.error('--lan-ip=PRIVATE_IPV4 requires --traffic-relay');
  process.exit(1);
}
const LAN_POOL = lanIp && { prefix: lanIp.split('.').slice(0, 3).join('.') + '.', first: 28, size: 100 };
let env, tlsDir;
try {
  ({ env, tlsDir } = loadLiveConfig(root, teamMode, require('../backend/node_modules/dotenv').parse));
} catch (error) {
  console.error(error.code === 'MODULE_NOT_FOUND'
    ? 'Missing backend dependencies. Run npm --prefix backend ci, or scripts/team-live.ps1 on a new Windows machine.'
    : error.message);
  process.exit(1);
}
const { Client } = require('../backend/node_modules/pg');
const stamp = Date.now().toString(),
  out = path.join(root, '.local-backups/ui-live', stamp);
const children = [];
let db,
  collector,
  collectorTimer,
  server,
  adapter,
  fixtureIds = [],
  stopping = false,
  lockOwned = false,
  finalizing,
  stopWatch;
let gatewayAgent, relay;
let initializing = true,
  stopRequested = false;
const report = {
  task: 'UI-03c',
  sessionId: stamp,
  database,
  persistent: !testMode,
  mode: 'native-direct-browser',
  databaseMode: teamMode ? 'compose-team' : 'native',
  trafficLab,
  defense: k8sMode,
  ...(k8sMode ? { capacity, crowdEvidence } : {}),
  fixtureIds,
  cleanup: false,
};
const lock = path.join(root, '.local-backups/ui-live/session.lock');
if (process.argv[2] === 'stop') {
  const session = JSON.parse(fs.readFileSync(lock, 'utf8'));
  if (!/^\d+$/.test(session.sessionId))
    throw Error('Session lock không hợp lệ.');
  fs.writeFileSync(
    path.join(
      root,
      '.local-backups/ui-live',
      session.sessionId,
      'stop.request',
    ),
    'stop',
  );
  console.log('Đã yêu cầu dừng phiên; đăng ký trong dacn2 được giữ nguyên.');
  process.exit(0);
}
function requestStop(code = 0) {
  stopRequested = true;
  if (!initializing) return shutdown(code);
}
function ensureRunning() {
  if (stopRequested || stopping) throw Error('Phiên đã được yêu cầu dừng.');
}
function log(message) {
  console.log(message);
}
async function portFree(port, host = '127.0.0.1') {
  await new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', () =>
      reject(Error(`Cổng ${port} đang dùng; không tự dừng tiến trình khác.`)),
    );
    s.listen(port, host, () => s.close(resolve));
  });
}
async function stopChild(child) {
  if (!child.pid) return;
  if (child.exitCode === null && child.signalCode === null) child.kill();
  await child.closed;
}
function child(command, args, options, file) {
  const fd = fs.openSync(path.join(out, file), 'a');
  const c = spawn(command, args, {
    windowsHide: true,
    ...options,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  children.push(c);
  c.closed = new Promise(resolve => c.once('close', resolve));
  c.on('error', () => {
    if (file === 'chrome.log') {
      log('Không mở được Chrome lab; kiểm tra đường dẫn Chrome.');
      return;
    }
    report.error = 'Không khởi động được tiến trình riêng.';
    requestStop(1);
  });
  c.stdout.on('data', (data) => {
    fs.writeSync(fd, data);
    if (file === 'gateway.log') {
      adapter.ingest(data);
      try { collector?.ingest(data); } catch (error) {
        report.collectorError = error.message;
        requestStop(1);
      }
    }
  });
  c.stderr.on('data', (data) => {
    fs.writeSync(fd, data);
    if (file === 'gateway.log') adapter.ingest(data);
  });
  c.once('close', () => {
    fs.closeSync(fd);
    if (!stopping && file === 'controller.log') {
      // Keep serving: the Gateway's rules expire and its per-IP fallback limit takes over.
      report.controllerError = 'Bộ điều khiển đã dừng; xem controller.log.';
      log(report.controllerError);
      return;
    }
    if (!stopping && file !== 'chrome.log') {
      report.error = 'Một dịch vụ của phiên đã dừng.';
      requestStop(1);
    }
  });
  return c;
}
function kubectl(args) {
  return execFileSync('kubectl', args, { encoding: 'utf8', timeout: 15000, stdio: ['ignore', 'pipe', 'pipe'] });
}
function prepareK8s() {
  const app = ['-n', 'dacn2-app'];
  const name = kubectl(['get', 'configmap', 'backend-config', ...app, '-o', 'jsonpath={.data.DB_NAME}']);
  if (name !== database) throw Error(`Backend K3s dùng ${name}, phiên dùng ${database}.`);
  const ip = kubectl(['get', 'service', 'backend', ...app, '-o', 'jsonpath={.spec.clusterIP}']);
  const { cluster } = JSON.parse(kubectl(['config', 'view', '--raw', '--minify', '-o', 'json'])).clusters[0];
  const caFile = path.join(out, 'k8s-ca.pem');
  fs.writeFileSync(caFile, Buffer.from(cluster['certificate-authority-data'], 'base64'));
  // Short-lived token of the account that may only read and scale this one Deployment.
  const token = kubectl(['create', 'token', 'dacn2-scaler', ...app, '--duration=2h']).trim();
  return { upstream: `http://${ip}:3000`, api: cluster.server, caFile, token };
}
async function snapshot(database) {
  const c = new Client({
    host: '127.0.0.1',
    port: Number(env.DB_PORT),
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    database,
    connectionTimeoutMillis: 3000,
  });
  await c.connect();
  try {
    return (
      await c.query(
        `SELECT (SELECT count(*)::int FROM courses) courses,(SELECT count(*)::int FROM registrations) registrations,(SELECT md5(string_agg(row_to_json(t)::text,'' ORDER BY id)) FROM courses t) course_hash,(SELECT md5(string_agg(row_to_json(t)::text,'' ORDER BY id)) FROM registrations t) registration_hash`,
      )
    ).rows[0];
  } finally {
    await c.end();
  }
}
async function shutdown(code = 0) {
  if (finalizing) return finalizing;
  stopping = true;
  finalizing = (async () => {
    clearInterval(stopWatch);
    clearInterval(collectorTimer);
    adapter?.close();
    gatewayAgent?.destroy();
    // No await before this: on SIGTERM Vite exits the whole process unless its close() has already begun.
    if (server) await server.close();
    await relay?.close();
    for (const c of [...children].reverse()) await stopChild(c);
    if (k8sMode) {
      try {
        kubectl(['scale', 'deployment/backend', '-n', 'dacn2-app', '--replicas=1']);
        report.scaledToOne = true;
      } catch {
        report.scaledToOne = false;
        code = 1;
      }
    }
    if (collector) {
      try { report.dataset = await collector.close(); }
      catch (error) { report.collectorError = error.message; code = 1; }
    }
    try {
      if (db) await cleanupCourses(db, testMode, fixtureIds, stamp);
      if (report.beforeDemo) {
        report.afterDemo = await snapshot('dacn2');
        report.afterTest = await snapshot('dacn2_test');
        report.cleanup =
          (!testMode ||
            JSON.stringify(report.beforeDemo) ===
              JSON.stringify(report.afterDemo)) &&
          JSON.stringify(report.beforeTest) ===
            JSON.stringify(report.afterTest);
        report.dataPreserved = !testMode;
      }
    } catch {
      report.cleanup = false;
      report.cleanupError =
        'Cần kiểm tra fixture bằng ID trong result.json; không xoá dữ liệu khác.';
      code = 1;
    } finally {
      if (db) await db.end();
      if (lockOwned) fs.unlinkSync(lock);
    }
    report.stoppedAt = new Date().toISOString();
    fs.writeFileSync(
      path.join(out, 'result.json'),
      JSON.stringify(report, null, 2),
    );
    log(`Đã dừng phiên. Cleanup: ${report.cleanup}. Evidence: ${out}`);
    process.exitCode = code;
  })();
  return finalizing;
}
process.on('SIGINT', () => requestStop());
process.on('SIGTERM', () => requestStop());
// A closed SSH window must still clean up, although its terminal can no longer be written to.
process.on('SIGHUP', () => requestStop());
for (const stream of [process.stdout, process.stderr]) stream.on('error', () => {});
(async () => {
  fs.mkdirSync(out, { recursive: true });
  try {
    for (const p of [5173, 13001, 18444]) await portFree(p);
    if (lanIp) await portFree(5173, lanIp);
    if (k8sMode) {
      await portFree(18446);
      await portFree(METRICS_PORT, METRICS_HOST);
      if (relayMode) await portFree(RELAY_PORT);
    }
    const lockFd = fs.openSync(lock, 'wx');
    lockOwned = true;
    collector = createCollector(path.join(out,'dataset'),stamp, {
      label: process.env.DACN2_WINDOW_LABEL,
      // Live windows must use the frozen model's own training reference.
      markovFile: k8sMode ? path.join(modelDir, 'markov-reference.json') : process.env.DACN2_MARKOV_REFERENCE,
      clients: k8sMode,
    });
    // Let events of the window that just ended arrive before it is summarized.
    if (k8sMode) await delay(400);
    collectorTimer = setInterval(() => {
      collector.flush().catch(error => {
        report.collectorError = error.message;
        requestStop(1);
      });
    }, 5000);
    fs.writeSync(
      lockFd,
      JSON.stringify({ pid: process.pid, sessionId: stamp }),
    );
    fs.closeSync(lockFd);
    stopWatch = setInterval(() => {
      if (fs.existsSync(path.join(out, 'stop.request'))) requestStop();
    }, 500);
    report.beforeDemo = await snapshot('dacn2');
    report.beforeTest = await snapshot('dacn2_test');
    db = new Client({
      host: '127.0.0.1',
      port: Number(env.DB_PORT),
      user: env.DB_USER,
      password: env.DB_PASSWORD,
      database,
      connectionTimeoutMillis: 3000,
    });
    await db.connect();
    await db.query('BEGIN');
    try {
      fixtureIds.push(...(await prepareCourses(db, testMode, stamp)));
      await db.query('COMMIT');
    } catch (error) {
      await db.query('ROLLBACK');
      fixtureIds.length = 0;
      throw error;
    }
    ensureRunning();
    fs.writeFileSync(
      path.join(out, 'result.json'),
      JSON.stringify(report, null, 2),
    );
    log('Build backend/Gateway cho phiên riêng...');
    await runCommand(
      process.execPath,
      [
        path.join(root, 'backend/node_modules/@nestjs/cli/bin/nest.js'),
        'build',
      ],
      {
        cwd: path.join(root, 'backend'),
        timeout: 90000,
        secrets: [env.DB_PASSWORD],
      },
    );
    ensureRunning();
    const binary = path.join(out, 'gateway.exe');
    await runCommand('go', ['build', '-o', binary, '.'], {
      cwd: path.join(root, 'gateway'),
      timeout: 90000,
    });
    ensureRunning();
    if (testMode) {
      tlsDir = path.join(out, 'tls');
      fs.mkdirSync(tlsDir);
      await runCommand('go', ['run', './scripts/team-cert/main.go', '-out', tlsDir], {
        cwd: root,
        timeout: 90000,
      });
      ensureRunning();
    }
    const ca = fs.readFileSync(path.join(tlsDir, 'cert.pem')),
      fingerprint = new X509Certificate(ca).fingerprint256;
    const certificate = new X509Certificate(ca);
    if (
      Date.now() > Date.parse(certificate.validTo) ||
      Date.now() < Date.parse(certificate.validFrom) ||
      !certificate.checkIP('127.0.0.1')
    )
      throw Error(
        'Certificate lab hết hạn hoặc không hợp lệ cho127.0.0.1; cần gia hạn trước khi chạy.',
      );
    const spki = createHash('sha256')
      .update(certificate.publicKey.export({ type: 'spki', format: 'der' }))
      .digest('base64');
    const browserToken = randomBytes(32).toString('hex');
    report.certificateFingerprint = fingerprint;
    report.browserSPKI = spki;
    const agent = new https.Agent({
      keepAlive: true,
      maxSockets: 8,
      ca,
      checkServerIdentity: (_, cert) =>
        cert.fingerprint256 === fingerprint
          ? undefined
          : Error('Lab certificate mismatch'),
    });
    gatewayAgent = agent;
    const requestGateway = (method, route, body) =>
      new Promise((resolve, reject) => {
        const data = body ? JSON.stringify(body) : undefined;
        const req = https.request(
          {
            hostname: '127.0.0.1',
            port: 18444,
            path: route,
            method,
            agent,
            headers: data
              ? {
                  'Content-Type': 'application/json',
                  'Content-Length': Buffer.byteLength(data),
                }
              : {},
          },
          (res) => {
            let size = 0;
            const chunks = [];
            res.on('data', (chunk) => {
              size += chunk.length;
              if (size > 65536) req.destroy(Error('Response limit'));
              else chunks.push(chunk);
            });
            res.on('error', reject);
            res.on('end', () => {
              const text = Buffer.concat(chunks).toString();
              let payload;
              try {
                payload = JSON.parse(text);
              } catch {
                payload = {
                  message:
                    res.statusCode === 502
                      ? 'Backend không sẵn sàng.'
                      : 'Phản hồi không phải JSON.',
                };
              }
              resolve({
                status: res.statusCode,
                body: payload,
                requestId: res.headers['x-request-id'],
              });
            });
          },
        );
        req.on('error', reject);
        req.setTimeout(5000, () => req.destroy(Error('Gateway timeout')));
        req.end(data);
      });
    adapter = createLiveAdapter({
      sessionId: stamp,
      fixtureIds,
      requestGateway,
      directConfig: { token: browserToken },
      database,
      publicHost: lanIp && `${lanIp}:5173`,
    });
    const k8s = k8sMode ? prepareK8s() : null;
    const policyToken = randomBytes(32).toString('hex');
    const backendEnv = {
      ...process.env,
      ...env,
      DB_NAME: database,
      HOST: '127.0.0.1',
      PORT: '13001',
    };
    if (!k8s) child(
      process.execPath,
      ['dist/main.js'],
      { cwd: path.join(root, 'backend'), env: backendEnv },
      'backend.log',
    );
    const gatewayEnv = {
      ...process.env,
      DACN2_UPSTREAM_URL: k8s?.upstream ?? 'http://127.0.0.1:13001',
      ...(k8s ? { DACN2_NETWORK_MODE: 'k3s-lab', DACN2_POLICY_TOKEN: policyToken, DACN2_POLICY_ADDR: POLICY_ADDR } : {}),
      DACN2_LISTEN_ADDR: '127.0.0.1:18444',
      ...(lanIp ? { DACN2_LAB_LAN_ADDR: `${lanIp}:18444` } : {}),
      DACN2_BROWSER_ORIGIN: 'http://127.0.0.1:5173',
      DACN2_BROWSER_TOKEN: browserToken,
      DACN2_BROWSER_COURSE_IDS: fixtureIds.join(','),
      DACN2_TRAFFIC_LAB: trafficLab ? '1' : '',
    };
    delete gatewayEnv.DACN2_TLS_KEYLOG;
    delete gatewayEnv.SSLKEYLOGFILE;
    const gatewayProcess = child(
      binary,
      [],
      { cwd: tlsDir, env: gatewayEnv },
      'gateway.log',
    );
    if (k8s) {
      child(
        process.env.DACN2_ML_PYTHON ?? path.join(require('node:os').homedir(), '.dacn2-ml/bin/python'),
        [path.join(root, 'scripts/defense-controller.py'), out, `--model=${modelDir}`, `--capacity=${capacity}`,
          `--gateway-pid=${gatewayProcess.pid}`, ...(crowdEvidence ? ['--crowd-evidence'] : [])],
        { cwd: root, env: { ...process.env, DACN2_POLICY_TOKEN: policyToken, DACN2_POLICY_ADDR: POLICY_ADDR,
          DACN2_K8S_API: k8s.api, DACN2_K8S_CA_FILE: k8s.caFile, DACN2_SCALER_TOKEN: k8s.token,
          DACN2_METRICS_ADDR: `${METRICS_HOST}:${METRICS_PORT}` } },
        'controller.log',
      );
      log(`Phòng thủ: ${path.basename(modelDir)}, 1–5 Pod, C=${capacity} req/s/Pod. Nhật ký: ${path.join(out, 'decisions.jsonl')}`);
    }
    let ready = false;
    for (let i = 0; i < 40 && !stopping; i++) {
      try {
        ready = (await requestGateway('GET', '/health')).status === 200;
        if (ready) break;
      } catch {
        /* bounded startup wait */
      }
      await delay(500);
    }
    if (!ready || stopping) throw Error('Backend/Gateway chưa sẵn sàng.');
    ensureRunning();
    await adapter.probe();
    adapter.start();
    const { createServer } = await import(
      pathToFileURL(
        path.join(root, 'dashboard/node_modules/vite/dist/node/index.js'),
      ).href
    );
    server = await createServer({
      root: path.join(root, 'dashboard'),
      configFile: path.join(root, 'dashboard/vite.config.ts'),
      plugins: [adapter.plugin],
      ...(lanIp ? { server: { host: lanIp } } : {}),
    });
    await server.listen();
    ensureRunning();
    initializing = false;
    report.readyAt = new Date().toISOString();
    fs.writeFileSync(
      path.join(out, 'result.json'),
      JSON.stringify(report, null, 2),
    );
    if (relayMode) {
      relay = await startRelay({ liveDirectory: out, lockFile: path.join(root, '.local-backups/traffic/session.lock'),
        evidence: path.join(root, '.local-backups/defense-tests/traffic'),
        session: { sessionId: stamp, token: browserToken, courseIds: fixtureIds.map(String), spki, ca: ca.toString(), capacity, crowdEvidence,
          ...(lanIp ? { lan: { host: lanIp, ...LAN_POOL } } : {}) } });
      log(`Relay cho traffic-app: 127.0.0.1:${RELAY_PORT} (máy khác kết nối qua SSH tunnel).`);
    }
    log('DEMO TRỰC TIẾP: http://127.0.0.1:5173/demo');
    log(`Dashboard: http://${lanIp ?? '127.0.0.1'}:5173/dashboard`);
    log(
      `Chrome → HTTPS Gateway18444 → ${k8sMode ? 'K3s dacn2-app/backend' : 'NestJS13001'} → ${database}. ${testMode ? 'QA: dừng sẽ dọn fixture.' : 'Đăng ký được lưu lâu dài; dừng không xoá dữ liệu.'}`,
    );
    if (!process.argv.includes('--no-browser')) {
      const chrome = path.join(
        process.env.ProgramFiles || 'C:/Program Files',
        'Google/Chrome/Application/chrome.exe',
      );
      if (fs.existsSync(chrome)) {
        child(
          chrome,
          [
            `--user-data-dir=${path.join(out, 'chrome-profile')}`,
            `--ignore-certificate-errors-spki-list=${spki}`,
            '--no-first-run',
            '--no-default-browser-check',
            '--disable-sync',
            '--disable-background-networking',
            '--new-window',
            'http://127.0.0.1:5173/demo',
            'http://127.0.0.1:5173/dashboard',
          ],
          { cwd: root },
          'chrome.log',
        );
        log(
          'Đã mở Chrome lab riêng, chỉ cho phép khoá certificate lab. Dùng cửa sổ này để demo HTTPS/HTTP2.',
        );
      } else
        log(
          'Không tìm thấy Google Chrome. Xem hướng dẫn Chrome lab trong DEPLOYMENT.md.',
        );
    }
    process.once('beforeExit', () => agent.destroy());
  } catch (error) {
    report.error = String(error.message).replaceAll(
      env.DB_PASSWORD,
      '[REDACTED]',
    );
    log(report.error);
    await shutdown(1);
  }
})();
