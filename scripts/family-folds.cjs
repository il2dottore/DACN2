'use strict';
// Rebuild features for group-disjoint folds. Each fold refits Markov on its own
// Normal training groups, so held-out routes never shape l_markov.
// Usage: node scripts/family-folds.cjs TRAFFIC_DIR TRAINING_DIR NEW_OUTPUT_DIR
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {ALL_FEATURES,replay}=require('./lib/feature-window.cjs');
const {CLASSES,fitMarkov,validWindow}=require('./lib/training-data.cjs');
const FOLDS=5;
const hash=value=>createHash('sha256').update(value).digest('hex');
const lines=file=>fs.readFileSync(file,'utf8').split(/\r?\n/).filter(Boolean).map(JSON.parse);

function assignFolds(groups) {
  return new Map([...new Set(groups)].sort((a,b)=>hash('family-v1:'+a).localeCompare(hash('family-v1:'+b)))
    .map((group,index)=>[group,index%FOLDS]));
}
function foldSplit(assignment,fold) {
  return new Map([...assignment].map(([group,index])=>
    [group,index===fold?'test':index===(fold+1)%FOLDS?'validation':'train']));
}
function attackFamilies(labels) {
  return [...new Set(labels.filter(row=>row.ground_truth==='attack').map(row=>row.behavior))].sort();
}
async function build(traffic,training,output) {
  // Only windows already admitted to the approved corpus take part.
  const admitted=new Map();
  for(const part of ['train','validation','test']) {
    const labels=fs.readFileSync(path.join(training,part+'-y.csv'),'utf8').trim().split(/\r?\n/).slice(1);
    lines(path.join(training,part+'-groups.jsonl')).forEach((row,index)=>
      admitted.set(row.session_id+'|'+row.window_start,CLASSES[Number(labels[index])]));
  }
  const ids=[...new Set([...admitted.keys()].map(key=>key.split('|')[0]))].sort();
  const sessions=ids.map(id=>{
    const directory=path.join(traffic,id,'dataset');
    const manifest=JSON.parse(fs.readFileSync(path.join(directory,'manifest.json'),'utf8'));
    for(const [name,key] of [['events.jsonl','events_sha256'],['request-labels.jsonl','ground_truth_sha256']])
      if(hash(fs.readFileSync(path.join(directory,name)))!==manifest[key])throw Error('Source hash mismatch: '+id);
    return {directory,manifest,group:manifest.split_group_id,events:lines(path.join(directory,'events.jsonl')),
      families:attackFamilies(lines(path.join(directory,'request-labels.jsonl')))};
  });
  fs.mkdirSync(output);
  const assignment=assignFolds(sessions.map(session=>session.group));
  for(let fold=0;fold<FOLDS;fold++) {
    const split=foldSplit(assignment,fold),reference=fitMarkov(sessions,split),rows=[];
    const stage=path.join(output,'stage');
    for(const session of sessions) {
      fs.mkdirSync(stage);
      for(const name of ['events.jsonl','fingerprint-profiles.json'])fs.copyFileSync(path.join(session.directory,name),path.join(stage,name));
      fs.writeFileSync(path.join(stage,'manifest.json'),JSON.stringify({...session.manifest,split_role:split.get(session.group)}));
      await replay(stage,session.manifest.ended_at,reference);
      for(const row of lines(path.join(stage,'windows.jsonl'))) {
        row.window_label=admitted.get(session.manifest.session_id+'|'+row.window_start);
        if(row.window_label&&validWindow(row)&&ALL_FEATURES.every(key=>Number.isFinite(row[key])))rows.push({partition:split.get(session.group),group:session.group,version:session.manifest.generator_version,
          session:session.manifest.session_id,families:session.families,target:CLASSES.indexOf(row.window_label),
          x:ALL_FEATURES.map(key=>row[key])});
      }
      fs.rmSync(stage,{recursive:true});
    }
    if(rows.length!==admitted.size)throw Error(`Fold ${fold}: ${rows.length}/${admitted.size} approved windows rebuilt`);
    fs.writeFileSync(path.join(output,`fold-${fold}.json`),JSON.stringify({features:ALL_FEATURES,labels:CLASSES,
      markov_groups:reference.train_group_ids,rows}));
    console.log(`fold ${fold}: ${rows.length} windows`);
  }
}
if(require.main===module) {
  const args=process.argv.slice(2).map(value=>path.resolve(value));
  if(args.length!==3){console.error('Usage: node scripts/family-folds.cjs TRAFFIC_DIR TRAINING_DIR NEW_OUTPUT_DIR');process.exitCode=1;}
  else build(...args).catch(error=>{console.error(error.message);process.exitCode=1;});
}
module.exports={assignFolds,foldSplit,attackFamilies,FOLDS};
