const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {labelFor,assignGroups,fitMarkov,validWindow,quality,prepareTraining,writeTrainingPartitions,CLASSES}=require('../lib/training-data.cjs');
const {FEATURES}=require('../lib/feature-window.cjs');
const {parse,archiveExitedGenerator}=require('../collect-dataset.cjs');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const {GENERATOR_VERSION,HARD_VERSION}=require('../lib/traffic-plan.cjs');
const human=id=>({request_id:id,status:200,ground_truth:'legitimate',client_id:id,engine:'chrome'});

test('interrupted generator archives only its own dead lock and preserves captured data',async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dacn2-lock-'));
  const lock=path.join(dir,'session.lock');
  try {
    const data=path.join(dir,'events.jsonl');fs.writeFileSync(data,'preserve raw data');
    const id='traffic-00000000-0000-4000-8000-000000000000';
    fs.writeFileSync(lock,JSON.stringify({id,pid:process.pid}));
    assert.equal(archiveExitedGenerator(lock,process.pid),null,'live owner must be protected');
    assert.equal(archiveExitedGenerator(lock,process.pid+1),null,'another owner must be protected');
    const child=spawn(process.execPath,['-e','process.exit(0)'],{stdio:'ignore'});
    await once(child,'close');
    const original=JSON.stringify({id,pid:child.pid});fs.writeFileSync(lock,original);
    const archived=archiveExitedGenerator(lock,child.pid);
    assert.equal(fs.existsSync(lock),false);
    assert.equal(fs.readFileSync(archived,'utf8'),original);
    assert.equal(fs.readFileSync(data,'utf8'),'preserve raw data');
    assert.equal(archiveExitedGenerator(lock,child.pid),null);
  } finally {fs.rmSync(dir,{recursive:true,force:true});}
});
test('batch collection needs explicit bounded sessions/duration and refuses arbitrary flags',()=>{
  assert.equal(parse(['--sessions=25','--seconds=180']).sessions,25);
  for(const args of [[],['--sessions=31','--seconds=10'],['--sessions=1','--seconds=301'],['--sessions=1','--seconds=20','--target=https://example.com']]) assert.throws(()=>parse(args));
});
test('labels require actual role evidence and mixed windows need both roles',()=>{
  assert.equal(labelFor([human('a')],'Mixed_Traffic'),null);
  assert.equal(labelFor([human('a')],'Flash_Crowd'),null);
  assert.equal(labelFor([human('a'),human('b')],'Flash_Crowd'),'Flash_Crowd');
  assert.equal(labelFor([human('a'),{...human('b'),ground_truth:'attack'}],'Mixed_Traffic'),'Mixed_Traffic');
  assert.equal(labelFor([{...human('a'),status:null}],'Normal'),null);
});

test('v4 rejects behavior/role disagreement and token mixed labels from one incidental request',()=>{
  const legitimate = i => ({...human('h'+i),behavior_version:GENERATOR_VERSION,behavior:'registration_journey'});
  const attack = i => ({...human('b'+i),ground_truth:'attack',behavior_version:GENERATOR_VERSION,behavior:'poll'});
  assert.equal(labelFor([legitimate(1),legitimate(2),attack(1)],'Mixed_Traffic'),null);
  assert.equal(labelFor([legitimate(1),legitimate(2),attack(1),attack(2)],'Mixed_Traffic'),'Mixed_Traffic');
  assert.equal(labelFor([{...legitimate(1),behavior:'poll'}],'Normal'),null);
  const hard=(row,behavior)=>({...row,behavior_version:HARD_VERSION,behavior});
  assert.equal(labelFor([hard(legitimate(1),'refresh_waiter')],'Normal'),'Normal');
  assert.equal(labelFor([hard(attack(1),'journey_bot')],'Pure_L7_DDoS'),'Pure_L7_DDoS');
  assert.equal(labelFor([hard(attack(1),'refresh_waiter')],'Pure_L7_DDoS'),null);
  assert.equal(labelFor([legitimate(1),hard(legitimate(2),'registration_journey')],'Normal'),null);
  assert.equal(labelFor([...Array.from({length:30},(_,i)=>attack(i)),legitimate(1),legitimate(2)],'Mixed_Traffic'),null);
});

test('new preparation preserves but excludes captures from obsolete generator contracts',async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dacn2-obsolete-'));
  try {
    const dataset=path.join(dir,'input','old','dataset');fs.mkdirSync(dataset,{recursive:true});
    fs.writeFileSync(path.join(dataset,'manifest.json'),JSON.stringify({schema_version:'traffic-window.v2',generator_version:'traffic-behavior.v3'}));
    const report=await prepareTraining(path.join(dir,'input'),path.join(dir,'output'));
    assert.match(report.rejected_sources[0].reason,/prior generator semantics/);
    assert.ok(fs.existsSync(path.join(dataset,'manifest.json')));
  } finally {fs.rmSync(dir,{recursive:true,force:true});}
});

test('readiness rejects a crowd intervention that failed to increase measured demand over its paired baseline',()=>{
  const sessions=['Normal','Flash_Crowd'].map(label=>({group:'g',labels:[],events:Array.from({length:20},()=>({event:'gateway_request',method:'GET'})),
    manifest:{generator_version:GENERATOR_VERSION,window_label:label,started_at:'2026-11-23T00:00:00Z',ended_at:'2026-11-23T00:00:20Z'}}));
  let report=quality([],sessions,new Map());
  assert.equal(report.workload_checks[0].surge_observed,false);
  assert.ok(report.issues.some(issue=>issue.includes('did not produce higher observed demand')));
  sessions[1].events.push(...sessions[1].events);
  report=quality([],sessions,new Map());
  assert.equal(report.workload_checks[0].surge_observed,true);
  sessions[0].manifest.experiment_seed=1;
  sessions[1].manifest.experiment_seed=2;
  report=quality([],sessions,new Map());
  assert.ok(report.issues.some(issue=>issue.includes('scenario environment/seed differs')));
});
test('group splitting keeps shared Gateway sessions together and fits Markov only from Normal train groups',()=>{
  const sessions=[];
  for(let i=0;i<10;i++) for(const label of ['Normal','Mixed_Traffic'])sessions.push({group:'gateway'+i,
    manifest:{session_id:label+i,window_label:label},labels:[],events:[
      {event:'gateway_request',request_id:'a',started_at:'2026-11-08T00:00:00Z',client_ip:'127.0.0.2',route:'/courses',method:'GET'},
      {event:'gateway_request',request_id:'b',started_at:'2026-11-08T00:00:01Z',client_ip:'127.0.0.2',route:'/lab/page',method:'GET'}]});
  const split=assignGroups(sessions),reference=fitMarkov(sessions,split);
  assert.deepEqual(new Set(split.values()),new Set(['train','validation','test']));
  assert.ok(reference.train_session_ids.every(id=>id.startsWith('Normal')));
  assert.ok(reference.train_group_ids.every(group=>split.get(group)==='train'));
  for(const row of Object.values(reference.transitions))assert.ok(Math.abs(Object.values(row).reduce((a,b)=>a+b,0)-1)<1e-12);
  const changed=sessions.map(s=>split.get(s.group)==='train'?s:{...s,events:[]});
  assert.deepEqual(fitMarkov(changed,split),reference,'holdout must not affect fitted reference');
});
test('quality rejects empty/partial, missing labels/features and insufficient corpus instead of filling zeros',()=>{
  assert.equal(validWindow({schema_version:'traffic-window.v1'}),false);
  assert.equal(validWindow({schema_version:'traffic-window.v2',window_status:'empty',window_label:'Normal'}),false);
  const report=quality([],[],new Map());
  assert.equal(report.ready,false);
  assert.ok(report.issues.some(s=>s.includes('25')));
  assert.ok(report.issues.some(s=>s.includes('2400')));
});
test('preparation refuses old unlabelled files and never emits training X on failure',async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dacn2-train-'));
  try {
    const input=path.join(dir,'input'),dataset=path.join(input,'old','dataset');fs.mkdirSync(dataset,{recursive:true});
    fs.writeFileSync(path.join(dataset,'manifest.json'),JSON.stringify({schema_version:'traffic-window.v1'}));
    const output=path.join(dir,'output');
    const report=await prepareTraining(input,output);
    assert.equal(report.ready,false);assert.match(report.rejected_sources[0].reason,/v1/);
    assert.ok(!fs.existsSync(path.join(output,'train-X.csv')));
    assert.ok(fs.existsSync(path.join(output,'quality-report.json')));
    assert.ok(fs.existsSync(path.join(output,'dataset-diagnostics.json')));
  } finally {fs.rmSync(dir,{recursive:true,force:true});}
});
test('readiness accepts a fully covered policy fixture but rejects constant features or inadequate browser coverage',()=>{
  const sessions=[],rows=[];
  for(let group=0;group<25;group++)for(const label of CLASSES){
    sessions.push({group:'g'+group,manifest:{window_label:label},events:[{event:'gateway_request',client_ip:'127.0.0.2'},{event:'gateway_request',client_ip:'127.0.0.3'}],
      labels:[human('a'),{...human('b'),engine:'node'}]});
    for(let i=0;i<24;i++)rows.push({window_label:label,split_group_id:'g'+group,...Object.fromEntries(FEATURES.map(key=>[key,key==='l_markov'?-(i%2+1):i%2]))});
  }
  const split=assignGroups(sessions);
  assert.equal(quality(rows,sessions,split).ready,true);
  assert.equal(quality(rows.map(r=>({...r,h_query:0})),sessions,split).ready,false);
  const onlyNode=sessions.map(s=>({...s,labels:s.labels.map(r=>({...r,engine:'node'}))}));
  assert.equal(quality(rows,onlyNode,split).ready,false);
});
test('training X excludes labels, IDs and ground truth; y and groups stay row-aligned',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dacn2-matrix-'));
  try {
    const rows=CLASSES.map((label,i)=>({window_label:label,session_id:'private'+i,split_group_id:'group'+i,
      window_start:'2026-11-08T00:00:00Z',engine:'node',ground_truth:'attack',...Object.fromEntries(FEATURES.map(k=>[k,i]))}));
    writeTrainingPartitions(dir,rows,new Map(rows.map(r=>[r.split_group_id,'train'])));
    const x=fs.readFileSync(path.join(dir,'train-X.csv'),'utf8');
    assert.equal(x.split('\n')[0],FEATURES.join(','));assert.doesNotMatch(x,/private|ground_truth|window_label|engine/);
    assert.deepEqual(fs.readFileSync(path.join(dir,'train-y.csv'),'utf8').trim().split('\n'),['target','0','1','2','3']);
    const groups=fs.readFileSync(path.join(dir,'train-groups.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
    assert.equal(groups.length,rows.length);assert.equal(groups[2].session_id,'private2');
  } finally {fs.rmSync(dir,{recursive:true,force:true});}
});
