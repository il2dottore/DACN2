'use strict';
// Core of one bounded traffic run, shared by scripts/generate-traffic.cjs (inside the lab
// machine) and traffic-app (GUI on another machine). It knows nothing about lab files.
const { performance } = require('node:perf_hooks');
const { setTimeout: delay } = require('node:timers/promises');
const { nextAction, nextDelay } = require('./traffic-plan.cjs');

const origin = 'http://127.0.0.1:5173';
const gateway = 'https://127.0.0.1:18444';

// One isolated Chrome context whose traffic leaves through its own proxy.
async function chromeClient(browser, proxyUrl, token, target = gateway) {
  const context=await browser.newContext({proxy:{server:proxyUrl,bypass:'<-loopback>'}});
  const page=await context.newPage();
  // Minimal controlled browser harness: no unrelated React requests/SSE.
  await page.route(origin+'/generator-client',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>DACN2 traffic client</title>'}));
  await page.goto(origin+'/generator-client',{waitUntil:'domcontentloaded',timeout:10000});
  return (route,body)=>page.evaluate(async({target,token,body})=>{
    const response=await fetch(target,{method:body?'POST':'GET',headers:{'X-DACN2-Session':token,...(body?{'Content-Type':'application/json'}:{})},
      body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(4000),cache:'no-store',credentials:'omit',redirect:'error'});
    await response.arrayBuffer();
    return {status:response.status,request_id:response.headers.get('X-Request-ID'),connection_id:response.headers.get('X-DACN2-Connection-ID'),protocol:response.headers.get('X-DACN2-Protocol')};
  },{target:target+route,token,body});
}

const newCounts = () => ({offered: 0, started: 0, all_clients_busy: 0, no_client_ready: 0});

// Runs until the deadline or stopped(). `record` receives every finished request.
// Resolves to false when recording failed. `now` lets a remote machine use the lab's clock.
async function dispatch({ clients, options, rng, id, version, stopped, record, counts = newCounts(), now = Date.now }) {
  const deadline = performance.now() + options.seconds * 1000;
  const inFlight = new Set();
  const stamp = () => new Date(now()).toISOString();
  let cursor = 0, recorded = true;
  async function act(client) {
    client.busy = true;
    const action = client.actions++;
    const {route, registration, spoof} = nextAction(client, client.courseIds, rng);
    const started = stamp();
    let result;
    try {
      result = await client.send(route,registration?{studentCode:'G_'+id.slice(-8)+'_'+client.id+'_'+action}:undefined,
        spoof);
    } catch (error) {
      result = { status: null, request_id: null, error: 'request_failed_or_timeout',
        error_detail: String(error.message).replace(/[a-f0-9]{64}/gi,'[redacted]').slice(0,500) };
    }
    record({ generator_session_id: id, client_id: client.id,engine:client.engine,
      behavior_version: version, behavior: client.behavior,
      ground_truth: client.role === 'human' ? 'legitimate' : 'attack',
      started_at: started, completed_at: stamp(),
      method: registration ? 'POST' : 'GET',
      route: registration ? '/courses/:id/registrations' : route.split('?')[0], ...result });
    client.busy = false;
    client.next = performance.now() + nextDelay(client, rng);
  }
  // Jittered dispatch spacing stays >=50ms, with no catch-up queue.
  while (recorded && !stopped() && performance.now() < deadline) {
    const tick = performance.now();
    counts.offered++;
    let client;
    for (let offset = 0; offset < clients.length; offset++) {
      const index = (cursor + offset) % clients.length;
      if (!clients[index].busy && clients[index].next <= tick) {
        client = clients[index];
        cursor = (index + 1) % clients.length;
        break;
      }
    }
    if (client) {
      counts.started++;
      const task = act(client);
      inFlight.add(task);
      task.then(() => inFlight.delete(task), () => {
        inFlight.delete(task);
        recorded = false;
      });
    } else if (clients.every(candidate => candidate.busy)) counts.all_clients_busy++;
    else counts.no_client_ready++;
    const interval = Math.max(50, 1000 / options.rps * (.5 + rng()));
    await delay(Math.ceil(Math.max(1, interval - (performance.now() - tick))));
  }
  await Promise.allSettled(inFlight);
  return recorded;
}

module.exports = { chromeClient, dispatch, newCounts, origin, gateway };
