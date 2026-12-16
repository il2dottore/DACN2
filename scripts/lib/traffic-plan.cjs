'use strict';

const scenarios = {
  Normal: {},
  Flash_Crowd: {},
  Pure_L7_DDoS: {},
  Mixed_Traffic: {},
};
const GENERATOR_VERSION = 'traffic-behavior.v5';
const HARD_VERSION = 'traffic-behavior.v6';
// blind shares the hard legitimate workload; its attack family never enters training.
const PROFILES = {
  standard: {version: GENERATOR_VERSION, human: ['registration_journey'], bot: ['poll', 'cache_bust', 'crawl']},
  hard: {version: HARD_VERSION, human: ['registration_journey', 'refresh_waiter', 'browse_compare'],
    bot: ['journey_bot', 'paced_bot']},
  blind: {version: HARD_VERSION, human: ['registration_journey', 'refresh_waiter', 'browse_compare'], bot: ['browse_bot']},
};
const BLIND_BEHAVIORS = PROFILES.blind.bot;
function allowedBehaviors(version, truth) {
  const role = truth === 'legitimate' ? 'human' : 'bot';
  return [...new Set(Object.values(PROFILES).filter(p => p.version === version).flatMap(p => p[role]))];
}

function parseOptions(args) {
  const [scenario, ...flags] = args;
  if (!Object.hasOwn(scenarios, scenario)) throw Error('Choose Normal, Flash_Crowd, Pure_L7_DDoS or Mixed_Traffic');
  const options = { scenario, seconds: 20, seed: 1, engine: 'mixed', profile: 'standard' };
  const seen = new Set();
  for (const flag of flags) {
    if(flag === '--holdout') {
      if(seen.has('holdout')) throw Error('Duplicate --holdout');
      seen.add('holdout');options.holdout=true;continue;
    }
    if (flag.startsWith('--engine=')) {
      if(seen.has('engine') || !['chrome','node','mixed'].includes(flag.slice(9))) throw Error('Use --engine=chrome|node|mixed');
      seen.add('engine');options.engine=flag.slice(9);continue;
    }
    if (flag.startsWith('--profile=')) {
      if(seen.has('profile') || !Object.hasOwn(PROFILES, flag.slice(10))) throw Error('Use --profile=standard|hard|blind');
      seen.add('profile');options.profile=flag.slice(10);continue;
    }
    const match = /^--(seconds|rps|seed|clients)=(\d+)$/.exec(flag);
    if (!match || seen.has(match[1])) throw Error('Use unique --seconds=N --rps=N --seed=N --clients=N');
    seen.add(match[1]);
    options[match[1]] = Number(match[2]);
  }
  if (options.profile === 'blind' && !options.holdout) throw Error('Blind traffic is evaluation-only; add --holdout');
  if (!Number.isSafeInteger(options.seconds) || options.seconds < 5 || options.seconds > 300) throw Error('Duration must be 5..300 seconds');
  if (options.rps !== undefined && (!Number.isSafeInteger(options.rps) || options.rps < 1 || options.rps > 20)) throw Error('RPS must be 1..20');
  if (!Number.isSafeInteger(options.seed) || options.seed < 1 || options.seed > 2147483647) throw Error('Seed must be 1..2147483647');
  if (options.clients !== undefined) {
    if (!Number.isSafeInteger(options.clients) || options.clients < 10 || options.clients > MAX_CROWD) throw Error('Clients must be 10..' + MAX_CROWD);
    const bot = scenario === 'Pure_L7_DDoS' ? options.clients : scenario === 'Mixed_Traffic' ? Math.floor(options.clients / 2) : 0;
    return { ...options, rps: options.rps ?? 20, human: options.clients - bot, bot };
  }
  const rng = seededRandom(options.seed);
  const population = 3 + Math.floor(rng() * 2);
  const bot = scenario === 'Pure_L7_DDoS' ? population : scenario === 'Mixed_Traffic' ? population - 2 : 0;
  const rps = scenario === 'Normal' ? 2 + Math.floor(rng() * 4) : 8 + Math.floor(rng() * 9);
  return { ...options, rps: options.rps ?? rps, human: population - bot, bot };
}

// Many sources sharing the same bounded total rate: a distributed, low-and-slow workload.
// One client in five is Chrome, whatever its role, so the engine never reveals a bot.
const MAX_CROWD = 100, VISIT_ACTIONS = 5;
function crowdPlans(options) {
  const rng = seededRandom(options.seed);
  const draw = (low, high) => low + rng() * (high - low);
  const families = PROFILES[options.profile ?? 'standard'];
  const pick = list => list[Math.floor(rng() * list.length)];
  // Below the dispatcher's cap; a saturated dispatcher would space everyone evenly.
  const gap = 1000 * options.clients / (.8 * options.rps);
  return Array.from({ length: options.clients }, (_, index) => {
    const role = options.bot && (!options.human || index % 2 === 1) ? 'bot' : 'human';
    return { role, engine: options.engine === 'mixed' ? (index % 5 === 0 ? 'chrome' : 'node') : options.engine, id: 'client-' + index,
      behavior: pick(families[role]), fetch_assets: rng() < .65, query_probability: draw(.1, .5),
      ua_override_probability: draw(0, .15), dwell_ms: gap * VISIT_ACTIONS * draw(.7, 1.3),
      repeat_probability: draw(.65, .95), pause_ms: gap * draw(.7, 1.3) };
  });
}

function clientPlans(options) {
  if (options.clients !== undefined) return crowdPlans(options);
  const rng = seededRandom(options.seed);
  // Skip the population and rate draws already consumed in parseOptions.
  rng();
  rng();
  const profiles = [];
  const draw = (low, high) => low + rng() * (high - low);
  const population = options.human + options.bot;
  for (let index = 0; index < population; index++) {
    const mixedNodeHuman = options.scenario === 'Mixed_Traffic' && options.seed % 2 === 0;
    const human = mixedNodeHuman ? index === 0 || index === population - 1 : index < options.human;
    const role = human ? 'human' : 'bot';
    const node = index === population - 1;
    // Consume the same draws for every role so nuisance settings stay paired.
    const families = PROFILES[options.profile ?? 'standard'];
    const botBehavior = families.bot[Math.floor(rng() * families.bot.length)];
    // Single-choice standard humans draw nothing, keeping v5 seeds reproducible.
    const humanBehavior = families.human.length > 1 ? families.human[Math.floor(rng() * families.human.length)] : families.human[0];
    profiles.push({
      role, engine: options.engine === 'mixed' ? (node ? 'node' : 'chrome') : options.engine,
      id: 'client-' + index,
      behavior: role === 'human' ? humanBehavior : botBehavior,
      // Cached browsers and asset-fetching crawlers both occur across sessions.
      fetch_assets: rng() < .65, query_probability: draw(.1, .5),
      ua_override_probability: draw(0, .15),
      dwell_ms: options.scenario === 'Normal' ? draw(1800, 4500) : draw(300, 1400),
      repeat_probability: draw(.65, .95), pause_ms: draw(30, 250),
    });
  }
  return profiles;
}

// One visit of the v6 workloads. Bots reuse legitimate routes, so route order
// alone cannot identify them; pacing, repetition and query variety still differ.
function hardVisit(client, courseIds, rng) {
  const assets = client.fetch_assets ? ['/lab/assets/app.css', '/lab/assets/app.js', '/lab/assets/icon.svg'] : [];
  const pick = () => '/courses/' + courseIds[Math.floor(rng() * courseIds.length)];
  const between = (low, high) => low + Math.floor(rng() * (high - low + 1));
  const list = () => '/courses' + (rng() < client.query_probability ? '?view=available' : '');
  if (client.behavior === 'refresh_waiter') {
    const course = pick(), watched = rng() < .5 ? '/courses' : course;
    return ['/lab/page', ...assets, list(), ...Array(between(3, 8)).fill(watched), course, course + '/registrations'];
  }
  if (client.behavior === 'browse_compare' || client.behavior === 'browse_bot') {
    const visit = rng() < .5 ? ['/lab/page', ...assets] : [];
    for (let i = between(2, 5); i > 0; i--) visit.push(...(rng() < .6 ? [list()] : []), pick());
    return visit;
  }
  const course = client.behavior === 'paced_bot' ? (client.target ??= pick()) : pick();
  const visit = ['/lab/page', ...assets, client.behavior === 'paced_bot' ? '/courses?view=' + between(1, 1000000) : list(), course];
  if (rng() < .7) visit.push(course + '/registrations');
  return visit;
}

function hardAction(client, courseIds, rng) {
  if (!client.journey?.length) client.journey = hardVisit(client, courseIds, rng);
  const route = client.journey.shift();
  client.journey_end = client.journey.length === 0;
  // A person reads before refreshing or opening another course, not between page assets.
  client.reading = client.journey_end || (client.behavior === 'refresh_waiter' ? client.journey[0] === route :
    client.behavior === 'browse_compare' && route.startsWith('/courses'));
  return { route, registration: route.endsWith('/registrations'), spoof: rng() < client.ua_override_probability };
}

const HARD_ONLY = ['refresh_waiter', 'browse_compare', 'journey_bot', 'paced_bot', 'browse_bot'];
function nextAction(client, courseIds, rng) {
  if (HARD_ONLY.includes(client.behavior)) return hardAction(client, courseIds, rng);
  const assets = ['/lab/assets/app.css', '/lab/assets/app.js', '/lab/assets/icon.svg'];
  let route, registration = false, journeyEnd = false;
  if (client.behavior === 'registration_journey') {
    if (!client.journey?.length) {
      const course = courseIds[Math.floor(rng() * courseIds.length)];
      const detail = '/courses/' + course;
      client.journey = ['/lab/page', ...(client.fetch_assets ? assets : []), '/courses', detail];
      if (rng() < .7) client.journey.push(detail + '/registrations');
    }
    route = client.journey.shift();
    registration = route.endsWith('/registrations');
    journeyEnd = client.journey.length === 0;
    if (route === '/courses' && rng() < client.query_probability) route += '?view=available';
  } else {
    client.target ??= '/courses/' + courseIds[Math.floor(rng() * courseIds.length)];
    if (client.behavior === 'crawl') {
      const routes = ['/lab/page', ...assets, '/courses', ...courseIds.map(id => '/courses/' + id)];
      route = rng() < client.repeat_probability && client.last_route ? client.last_route : routes[Math.floor(rng() * routes.length)];
    } else {
      route = rng() < client.repeat_probability ? client.target : '/courses';
    }
    if (client.behavior === 'cache_bust') route += '?nonce=' + Math.floor(rng() * 1000000000);
  }
  client.last_route = route;
  client.journey_end = journeyEnd;
  return { route, registration, spoof: rng() < client.ua_override_probability };
}

function nextDelay(client, rng) {
  if (client.behavior === 'refresh_waiter' || client.behavior === 'browse_compare') {
    return Math.round((client.reading ? client.dwell_ms * (client.journey_end ? 1 : .5) : 20 + rng() * 100) * (.7 + rng() * .6));
  }
  // paced_bot copies human dwell; its fixed target and varying query remain.
  if (client.behavior === 'paced_bot') return Math.round((client.journey_end ? client.dwell_ms : 20 + rng() * 100) * (.7 + rng() * .6));
  if (client.behavior === 'registration_journey') {
    return Math.round((client.journey_end ? client.dwell_ms : 20 + rng() * 100) * (.7 + rng() * .6));
  }
  return Math.round(client.pause_ms * (.5 + rng()));
}

// The loopback address one client uses as its source.
// A crowd gets its own /24 per seed, so no phase reuses an address blocked in another.
// With `pool` ({prefix:'192.168.145.', first, size}) the client uses a real address of the lab LAN
// instead: consecutive indexes are distinct, and each seed starts at another place in the pool.
function sourceAddress(options, index, pool) {
  if (pool) return pool.prefix + (pool.first + (options.seed * 4 + index) % pool.size);
  return options.clients ? `127.0.${1 + options.seed % 250}.${10 + index}` : '127.0.0.' + (10 + (options.seed * 4 + index) % 128);
}

function scenarioOrder(seed) {
  const order = Object.keys(scenarios);
  const rng = seededRandom(seed);
  for (let i = order.length - 1; i > 0; i--) {
    const other = Math.floor(rng() * (i + 1));
    [order[i], order[other]] = [order[other], order[i]];
  }
  return order;
}

function validateSession(lock, report, snapshot) {
  if (!/^\d+$/.test(lock.sessionId) || report.sessionId !== lock.sessionId ||
      snapshot.sessionId !== lock.sessionId || report.database !== 'dacn2_test' ||
      snapshot.database !== 'dacn2_test' || report.persistent !== false ||
      report.trafficLab !== true || report.cleanup === true || !report.readyAt) {
    throw Error('Start an active runner with --test-db --traffic-lab; main DB is refused');
  }
}

function seededRandom(seed) {
  let state = seed;
  // Mix nearby CLI seeds before sampling population/rates.
  for (let i = 0; i < 10; i++) state = state * 16807 % 2147483647;
  return () => {
    state = state * 16807 % 2147483647;
    return (state - 1) / 2147483646;
  };
}

module.exports = { scenarios, parseOptions, validateSession, seededRandom, clientPlans, sourceAddress, nextAction, nextDelay, scenarioOrder,
  GENERATOR_VERSION, HARD_VERSION, PROFILES, BLIND_BEHAVIORS, allowedBehaviors };
