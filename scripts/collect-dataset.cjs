'use strict';
const fs=require('node:fs');
const path=require('node:path');
const net=require('node:net');
const {spawn}=require('node:child_process');
const {randomUUID,createHash}=require('node:crypto');
const {setTimeout:delay}=require('node:timers/promises');
const {prepareTraining}=require('./lib/training-data.cjs');
const {scenarioOrder}=require('./lib/traffic-plan.cjs');
const {replay}=require('./lib/feature-window.cjs');
const root=path.resolve(__dirname,'..');
function archiveExitedGenerator(lockFile, expectedPid) {
  if(!fs.existsSync(lockFile)) return null;
  const lock=JSON.parse(fs.readFileSync(lockFile,'utf8'));
  if(lock.pid!==expectedPid || !Number.isSafeInteger(expectedPid) || expectedPid<=0 ||
    !/^traffic-[a-f0-9-]{36}$/.test(lock.id??'')) return null;
  try {process.kill(expectedPid,0);return null;} catch(error) {if(error.code!=='ESRCH')throw error;}
  const archived=lockFile+'.interrupted-'+Date.now();
  fs.renameSync(lockFile,archived);
  return archived;
}
function parse(args) {
  const options={};
  for(const arg of args) {
    if(/^--profile=(standard|hard)$/.test(arg)&&!options.profile){options.profile=arg.slice(10);continue;}
    const match=/^--(sessions|seconds|seed)=(\d+)$/.exec(arg);
    if(!match||Object.hasOwn(options,match[1]))throw Error('Use --sessions=N --seconds=N [--seed=N] [--profile=standard|hard]');
    options[match[1]]=Number(match[2]);
  }
  options.seed??=1;
  if(!Number.isSafeInteger(options.sessions)||options.sessions<1||options.sessions>30||
     !Number.isSafeInteger(options.seconds)||options.seconds<10||options.seconds>300||
     !Number.isSafeInteger(options.seed)||options.seed<1||options.seed>1000000)
    throw Error('sessions=1..30 and seconds=10..300 are required; seed=1..1000000');
  return options;
}
async function main(options) {
  const modelTest=Boolean(options.model);
  const lockFile=path.join(root,'.local-backups/ui-live/session.lock');
  if(fs.existsSync(lockFile))throw Error('A Live session exists. Stop it first: node scripts/dashboard-live.cjs stop --team-db');
  for(const port of [5173,13001,18444]) await new Promise((resolve,reject)=>{
    const s=net.createServer();s.once('error',reject);s.listen(port,'127.0.0.1',()=>s.close(resolve));
  });
  const out=path.join(root,modelTest?'.local-backups/model-tests':'.local-backups/traffic-batches','batch-'+randomUUID());fs.mkdirSync(out,{recursive:true});
  const report={started_at:new Date().toISOString(),options,sessions:[],state:'running'};
  const save=()=>fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(report,null,2));
  let stopped=false,live,generator;
  const requestStop=(file,pid,kind)=>{
    if(!fs.existsSync(file))return;
    const lock=JSON.parse(fs.readFileSync(file,'utf8'));
    if(lock.pid!==pid)throw Error('Refuse to stop a session owned by another process');
    const id=kind==='live'?lock.sessionId:lock.id;
    if(!/^[A-Za-z0-9_-]{1,100}$/.test(id))throw Error('Invalid owned lock');
    const directory=kind==='generator'&&lock.purpose==='model_holdout'
      ? path.join(root,'.local-backups/model-holdouts/traffic') : path.dirname(file);
    fs.writeFileSync(path.join(directory,id,'stop.request'),'');
  };
  const launch=(args,file,executable=process.execPath)=>{
    const fd=fs.openSync(path.join(out,file),'a');
    const processHandle=spawn(executable,args,{cwd:root,env:process.env,windowsHide:true,stdio:['ignore',fd,fd]});
    let ended=false;
    const closed=new Promise((resolve,reject)=>{
      processHandle.once('error',reject);
      processHandle.once('close',code=>{ended=true;fs.closeSync(fd);resolve(code);});
    });
    return {child:processHandle,closed,ended:()=>ended};
  };
  const python=async(args,file)=>{
    const worker=launch(['scripts/frozen-model.py',...args],file,options.python);
    const timer=setTimeout(()=>worker.child.kill(),30000);
    try {
      if(await worker.closed!==0)throw Error(`Model evaluation failed; inspect ${path.join(out,file)}`);
      return JSON.parse(fs.readFileSync(path.join(out,file),'utf8').trim().split(/\r?\n/).at(-1));
    } finally {clearTimeout(timer);}
  };
  const modelHashes=()=>Object.fromEntries(['model.ubj','schema.json','markov-reference.json','metadata.json'].map(name=>
    [name,createHash('sha256').update(fs.readFileSync(path.join(options.model,name))).digest('hex')]));
  const signal=()=>{stopped=true;};
  const stopLive=async owned=>{
    requestStop(lockFile,owned.child.pid,'live');
    const deadline=Date.now()+15000;
    while(!owned.ended()) {
      // A runner can retain an idle library handle after fully completing its
      // explicit shutdown. Only our own, confirmed-clean Node child may exit.
      const id=owned.sessionId;
      const file=id?path.join(root,'.local-backups/ui-live',id,'result.json'):null;
      if(file&&fs.existsSync(file)) {
        const status=JSON.parse(fs.readFileSync(file,'utf8'));
        if(status.cleanup===true&&status.stoppedAt) {owned.child.kill();break;}
      }
      if(Date.now()>deadline)throw Error('Live cleanup timed out; manual recovery required');
      await delay(100);
    }
    const code=await owned.closed;
    const id=owned.sessionId;
    const status=JSON.parse(fs.readFileSync(path.join(root,'.local-backups/ui-live',id,'result.json'),'utf8'));
    if(!status.cleanup||status.error||status.collectorError)throw Error('Live cleanup/capture not confirmed healthy');
    return code;
  };
  process.on('SIGINT',signal);process.on('SIGTERM',signal);
  save();
  try {
    if(modelTest) {
      report.frozen=await python(['check',options.model],'model-check.log');
      report.model_hashes_before=modelHashes();save();
    }
    for(let round=0;round<options.sessions&&!stopped;round++) {
      console.log(`Gateway session ${round+1}/${options.sessions}: 4 scenarios x ${options.seconds}s; max20 actions/s,4 clients.`);
      live=launch(['scripts/dashboard-live.cjs','--team-db','--test-db','--traffic-lab','--no-browser'],`live-${round}.log`);
      let own;
      const deadline=Date.now()+90000;
      while(Date.now()<deadline&&!live.ended()&&!stopped) {
        if(fs.existsSync(lockFile)) {
          const lock=JSON.parse(fs.readFileSync(lockFile,'utf8'));
          if(lock.pid!==live.child.pid)throw Error('Unexpected Live lock owner');
          live.sessionId=lock.sessionId;
          const file=path.join(path.dirname(lockFile),lock.sessionId,'result.json');
          if(fs.existsSync(file)) {const status=JSON.parse(fs.readFileSync(file,'utf8'));if(status.readyAt){own=lock;break;}}
        }
        await delay(250);
      }
      if(!own)throw Error('Owned test Live did not become ready; inspect batch log');
      if(modelTest&&report.frozen.seen_groups.includes(own.sessionId))throw Error('Refuse previously evaluated/training Gateway group');
      report.sessions.push(own.sessionId);save();
      const order=scenarioOrder(options.seed+round);
      for(let index=0;index<order.length&&!stopped;index++) {
        generator=launch(['scripts/generate-traffic.cjs',order[index],`--seconds=${options.seconds}`,`--seed=${options.seed+round}`,'--engine=mixed',`--profile=${options.profile??'standard'}`,...(modelTest?['--holdout']:[])],`generator-${round}-${index}.log`);
        const timeout=Date.now()+(options.seconds+60)*1000;
        while(!generator.ended()) {
          if(stopped)requestStop(path.join(root,'.local-backups/traffic/session.lock'),generator.child.pid,'generator');
          if(Date.now()>timeout)throw Error('Generator deadline exceeded; retain logs for recovery');
          await delay(250);
        }
        const exitCode=await generator.closed;
        if(exitCode!==0) {
          report.failed_generator={scenario:order[index],exit_code:exitCode,log:path.join(out,`generator-${round}-${index}.log`)};
          report.failed_generator.archived_lock=archiveExitedGenerator(path.join(root,'.local-backups/traffic/session.lock'),generator.child.pid);
          throw Error(`Generator ${order[index]} exited with code ${exitCode}; inspect ${report.failed_generator.log}`);
        }
        generator=null;
        if(modelTest&&!stopped) {
          const capture=JSON.parse(fs.readFileSync(path.join(out,`generator-${round}-${index}.log`),'utf8').trim().split(/\r?\n/).at(-1));
          const directory=path.resolve(capture.out);
          if(capture.state!=='completed'||path.dirname(directory)!==path.join(root,'.local-backups/model-holdouts/traffic')||
             !/^traffic-[a-f0-9-]{36}$/.test(path.basename(directory)))throw Error('Invalid owned holdout capture');
          const source=path.join(directory,'dataset'),manifest=JSON.parse(fs.readFileSync(path.join(source,'manifest.json'),'utf8'));
          if(manifest.source_gateway_session_id!==own.sessionId||manifest.data_quality!=='joined'||
             createHash('sha256').update(fs.readFileSync(path.join(source,'events.jsonl'))).digest('hex')!==manifest.events_sha256)
            throw Error('Holdout source integrity/ownership check failed');
          const staged=path.join(out,'phase-'+index);fs.mkdirSync(staged);
          for(const name of ['events.jsonl','fingerprint-profiles.json'])fs.copyFileSync(path.join(source,name),path.join(staged,name));
          fs.writeFileSync(path.join(staged,'manifest.json'),JSON.stringify({schema_version:manifest.schema_version,
            session_id:manifest.session_id,split_group_id:own.sessionId,started_at:manifest.started_at,split_role:'holdout',state:'closed'}));
          await replay(staged,manifest.ended_at,JSON.parse(fs.readFileSync(path.join(options.model,'markov-reference.json'),'utf8')));
          const result=await python(['phase',options.model,staged,path.join(source,'manifest.json')],`prediction-${index}.log`);
          (report.phases??=[]).push(result);save();
          console.log(`${order[index]} -> ${JSON.stringify(result.predictions)}; ${result.rows} evaluated windows, ${result.skipped} skipped`);
        }
      }
      await stopLive(live);
      const result=JSON.parse(fs.readFileSync(path.join(path.dirname(lockFile),own.sessionId,'result.json'),'utf8'));
      if(!result.cleanup)throw Error('Test fixture cleanup not confirmed');
      live=null;
    }
    report.state=stopped?'interrupted':'completed';
    if(!stopped) {
      if(modelTest) report.evaluation=await python(['summary',out],'evaluation.log');
      else {
        report.training=await prepareTraining(path.join(root,'.local-backups/traffic'),path.join(out,'training'));
        if(!report.training.ready)process.exitCode=1;
      }
    }
  } catch(error) {report.state='failed';report.error=error.message;process.exitCode=1;}
  finally {
    // Request graceful cleanup only from children whose lock PID still matches.
    if(generator&&!generator.ended()) {
      requestStop(path.join(root,'.local-backups/traffic/session.lock'),generator.child.pid,'generator');
      await generator.closed;
    }
    if(live&&!live.ended()) await stopLive(live);
    if(modelTest&&report.model_hashes_before) {
      report.model_hashes_after=modelHashes();
      report.model_unchanged=JSON.stringify(report.model_hashes_before)===JSON.stringify(report.model_hashes_after);
      if(!report.model_unchanged){report.state='failed';report.error='Frozen model artifacts changed during test';process.exitCode=1;}
    }
    report.ended_at=new Date().toISOString();save();
    process.off('SIGINT',signal);process.off('SIGTERM',signal);
    console.log(JSON.stringify({state:report.state,...(modelTest?{model_unchanged:report.model_unchanged,evaluation:report.evaluation}:
      {ready:report.training?.ready??false}),out,error:report.error??null}));
  }
}
if(require.main===module)Promise.resolve().then(()=>main(parse(process.argv.slice(2)))).catch(error=>{console.error(error.message);process.exitCode=1;});
module.exports={parse,archiveExitedGenerator,run:main};
