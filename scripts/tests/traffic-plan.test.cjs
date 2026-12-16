'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {scenarios,parseOptions,validateSession,seededRandom,clientPlans,nextAction,nextDelay,scenarioOrder,GENERATOR_VERSION,HARD_VERSION,PROFILES} = require('../lib/traffic-plan.cjs');
const {exportDataset} = require('../generate-traffic.cjs');

test('scenario plans cap time/load and reject arbitrary target/duplicate options',()=>{
  for(const scenario of Object.keys(scenarios)) {
    const plan = parseOptions([scenario,'--seconds=5','--seed=7']);
    assert.ok(plan.human + plan.bot <= 4);
    assert.equal(plan.seconds,5);
  }
  for(const flags of [['Normal','--rps=21'],['Mixed_Traffic','--seconds=301'],
    ['Normal','--target=https://example.com'],['Normal','--seed=0'],
    ['Normal','--seconds=5','--seconds=10'],['unknown']]) {
    assert.throws(()=>parseOptions(flags));
  }
  const a=seededRandom(7),b=seededRandom(7);
  assert.deepEqual([a(),a(),a()],[b(),b(),b()]);
});
test('refuse main database, stale session, missing traffic mode and stopped runner',()=>{
  const lock={sessionId:'123'};
  const report={sessionId:'123',database:'dacn2_test',persistent:false,trafficLab:true,readyAt:'now'};
  const snapshot={sessionId:'123',database:'dacn2_test'};
  assert.doesNotThrow(()=>validateSession(lock,report,snapshot));
  for(const changed of [{database:'dacn2'},{trafficLab:false},{cleanup:true},{sessionId:'124'}]) {
    assert.throws(()=>validateSession(lock,{...report,...changed},snapshot));
  }
  assert.throws(()=>validateSession(lock,report,{...snapshot,database:'dacn2'}));
});

test('populations overlap and offered demand differs between baseline and crowds, both engines run in every class, and seeds reproduce profiles',()=>{
  const summaries = {};
  for (const scenario of Object.keys(scenarios)) {
    const populations = new Set(), rates = new Set(), styles = new Set();
    for (let seed = 1; seed <= 100; seed++) {
      const options = parseOptions([scenario, '--seed=' + seed]);
      const clients = clientPlans(options);
      assert.deepEqual(clients, clientPlans(options));
      assert.ok(clients.length >= 3 && clients.length <= 4);
      assert.deepEqual(new Set(clients.map(c => c.engine)), new Set(['chrome', 'node']));
      const humans = clients.filter(c => c.role === 'human');
      assert.ok(humans.filter(c => c.engine === 'chrome').length >= humans.length / 2);
      assert.equal(clients.filter(c => c.role === 'bot').length, options.bot);
      populations.add(clients.length); rates.add(options.rps);
      clients.forEach(c => styles.add(c.behavior));
    }
    assert.deepEqual(populations, new Set([3, 4]));
    assert.equal(styles.size, scenario==='Pure_L7_DDoS'?3:scenario==='Mixed_Traffic'?4:1);
    summaries[scenario] = rates;
  }
  const common = [...summaries.Normal].filter(rate => Object.values(summaries).every(rates => rates.has(rate)));
  assert.equal(common.length, 0, 'baseline and surge demand must differ before client pacing');
  assert.equal(parseOptions(['Normal', '--rps=20']).rps, 20);
  const orders = new Set(Array.from({length:30}, (_, i) => scenarioOrder(i + 1).join(',')));
  assert.ok(orders.size > 1, 'class must not always occupy the same warmup position');
  assert.deepEqual(new Set(scenarioOrder(1)), new Set(Object.keys(scenarios)));
});

test('journeys preserve course selection and registration order; bot families implement distinct observed actions',()=>{
  for(let seed=1;seed<=30;seed++) {
    const clients=clientPlans(parseOptions(['Mixed_Traffic','--seed='+seed]));
    for(const client of clients) {
      const rng=seededRandom(seed), actions=[];
      for(let i=0;i<100;i++) {
        const action=nextAction(client,['1','2','3'],rng);actions.push(action);
        assert.ok(nextDelay(client,rng)>0);
        if(action.registration) {
          assert.equal(client.behavior,'registration_journey');
          assert.equal(actions.at(-2).route,action.route.replace('/registrations',''));
        }
      }
      if(client.behavior==='registration_journey') {
        assert.equal(actions[0].route,'/lab/page');
        assert.ok(actions.some(a=>a.registration));
      } else {
        assert.ok(actions.every(a=>!a.registration));
        if(client.behavior==='cache_bust') assert.ok(actions.every(a=>a.route.includes('?nonce=')));
        else assert.ok(actions.some((a,i)=>i>0&&a.route===actions[i-1].route));
      }
    }
  }
});

test('crowd human bursts preserve the same journey but wait less between completed journeys than baseline users',()=>{
  for(let seed=1;seed<=30;seed++) {
    const normal=clientPlans(parseOptions(['Normal','--seed='+seed]))[0];
    const crowd=clientPlans(parseOptions(['Flash_Crowd','--seed='+seed]))[0];
    const a=seededRandom(seed),b=seededRandom(seed);
    let ended=0;
    for(let i=0;i<50;i++) {
      assert.deepEqual(nextAction(normal,['1','2'],a),nextAction(crowd,['1','2'],b));
      const normalDelay=nextDelay(normal,a),crowdDelay=nextDelay(crowd,b);
      if(normal.journey_end) {assert.ok(normalDelay>crowdDelay);ended++;}
      else assert.equal(normalDelay,crowdDelay);
    }
    assert.ok(ended>0);
  }
});

test('paired scenarios share client population, transport assignment and nuisance settings for a Gateway group',()=>{
  const nodeRoles = new Set();
  for(let seed=1;seed<=100;seed++) {
    const conditions=Object.keys(scenarios).map(scenario=>clientPlans(parseOptions([scenario,'--seed='+seed])));
    const nuisance=clients=>clients.map(c=>({id:c.id,engine:c.engine,fetch_assets:c.fetch_assets,
      query_probability:c.query_probability,ua_override_probability:c.ua_override_probability}));
    for(const clients of conditions) assert.deepEqual(nuisance(clients),nuisance(conditions[0]));
    nodeRoles.add(conditions[3].find(c=>c.engine==='node').role);
  }
  assert.deepEqual(nodeRoles,new Set(['human','bot']));
});

test('export labels only attributed requests; missing IDs invalidate label and secrets stay out',async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dacn2-traffic-'));
  try {
    const source=path.join(dir,'source');
    fs.mkdirSync(source);
    const start='2026-11-06T00:00:00.000Z',end='2026-11-06T00:00:05.000Z';
    const event={schema_version:2,event:'gateway_request',request_id:'owned',connection_id:1,
      started_at:start,method:'GET',route:'/courses',client_ip:'127.0.0.1',protocol:'HTTP/2.0'};
    fs.writeFileSync(path.join(source,'events.jsonl'),[event,{...event,request_id:'foreign'}].map(JSON.stringify).join('\n'));
    const result=await exportDataset(source,path.join(dir,'complete'),[{request_id:'owned',status:200,ground_truth:'legitimate',client_id:'human1',engine:'chrome'}],start,end,'Normal','generator1',{state:'completed',generator_version:'traffic-behavior.v3'});
    assert.equal(result.window_label,'Normal');
    assert.equal(result.generator_version,'traffic-behavior.v3');
    assert.equal(result.selected_request_count,1);
    assert.equal(fs.readFileSync(path.join(dir,'complete/events.jsonl'),'utf8').includes('foreign'),false);
    const current=await exportDataset(source,path.join(dir,'current'),[{request_id:'owned',status:200,ground_truth:'legitimate',
      client_id:'human1',engine:'chrome',behavior_version:GENERATOR_VERSION,behavior:'registration_journey'}],start,end,'Normal','generator3',
      {state:'completed',generator_version:GENERATOR_VERSION,seed:27,environment:[{id:'client-0',engine:'chrome'}]});
    assert.equal(current.experiment_seed,27);
    assert.match(current.environment_sha256,/^[a-f0-9]{64}$/);
    assert.equal(current.data_quality,'joined');
    const bad=await exportDataset(source,path.join(dir,'incomplete'),[{request_id:null}],start,end,'Mixed_Traffic','generator2');
    assert.equal(bad.window_label,null);
    assert.equal(bad.data_quality,'incomplete');
  } finally {fs.rmSync(dir,{recursive:true,force:true});}
});

test('hard profile keeps bots on legitimate routes and lets people leave the journey',()=>{
  const transitions=(behavior)=>{
    const seen=new Set();
    for(let seed=1;seed<=200;seed++) for(const scenario of ['Flash_Crowd','Pure_L7_DDoS']) {
      const client=clientPlans(parseOptions([scenario,'--profile=hard','--seed='+seed]))[0];
      if(client.behavior!==behavior) continue;
      const rng=seededRandom(seed);let previous;
      for(let i=0;i<60;i++) {
        const {route,registration}=nextAction(client,['1','2','3'],rng);
        assert.ok(nextDelay(client,rng)>0);
        assert.equal(registration,route.endsWith('/registrations'));
        const name=route.split('?')[0].replace(/[123]/,':id');
        if(previous) seen.add(previous+'>'+name);
        previous=name;
      }
    }
    assert.ok(seen.size,behavior+' never sampled');
    return seen;
  };
  const human=transitions('registration_journey');
  for(const bot of PROFILES.hard.bot) for(const step of transitions(bot)) assert.ok(human.has(step),bot+' '+step);
  assert.ok(transitions('refresh_waiter').has('/courses>/courses'));
  assert.ok([...transitions('browse_compare')].some(step=>!human.has(step)));
});

test('blind attack family is evaluation-only and standard plans stay v5',()=>{
  assert.throws(()=>parseOptions(['Pure_L7_DDoS','--profile=blind']));
  assert.throws(()=>parseOptions(['Normal','--profile=other']));
  const blind=clientPlans(parseOptions(['Pure_L7_DDoS','--profile=blind','--holdout','--seed=3']));
  assert.ok(blind.every(client=>client.behavior==='browse_bot'));
  assert.ok(!PROFILES.hard.bot.includes('browse_bot'));
  assert.notEqual(HARD_VERSION,GENERATOR_VERSION);
  assert.ok(clientPlans(parseOptions(['Flash_Crowd','--seed=3'])).every(client=>client.behavior==='registration_journey'));
});

test('LAN pool addresses are real, distinct per run and stay inside the pool',()=>{
  const {sourceAddress}=require('../lib/traffic-plan.cjs');
  const pool={prefix:'192.168.145.',first:28,size:100};
  const seen=new Set();
  for(let seed=1;seed<=300;seed++) {
    const options=parseOptions(['Normal','--seconds=20',`--seed=${seed}`]);
    const addresses=Array.from({length:options.human+options.bot},(_,i)=>sourceAddress(options,i,pool));
    assert.equal(new Set(addresses).size,addresses.length);
    for(const address of addresses) {
      const last=Number(address.split('.').pop());
      assert.ok(address.startsWith('192.168.145.')&&last>=28&&last<=127&&last!==10&&last!==20,address);
      seen.add(address);
    }
  }
  assert.ok(seen.size>=90,'seeds should use most of the pool');
  const many=parseOptions(['Pure_L7_DDoS','--seconds=20','--seed=5','--clients=100']);
  assert.equal(new Set(Array.from({length:100},(_,i)=>sourceAddress(many,i,pool))).size,100);
  assert.match(sourceAddress(parseOptions(['Normal','--seconds=20','--seed=1']),0),/^127\.0\.0\./);
});
