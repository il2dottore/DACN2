'use strict';
// Score a frozen model on already captured holdouts, so two models are compared
// on identical traffic. Usage:
// node scripts/rescore-holdouts.cjs MODEL_DIR HOLDOUT_TRAFFIC_DIR NEW_OUTPUT_DIR [PYTHON]
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {execFileSync}=require('node:child_process');
const {replay}=require('./lib/feature-window.cjs');
const CLASSES=['Normal','Flash_Crowd','Pure_L7_DDoS','Mixed_Traffic'];

function tally(phases) {
  const suites={};
  for(const phase of phases) {
    const suite=suites[phase.suite]??={groups:new Set(),confusion_matrix:CLASSES.map(()=>[0,0,0,0]),skipped:0};
    suite.groups.add(phase.group);suite.skipped+=phase.skipped;
    for(const {expected,predicted} of phase.windows) if(CLASSES.includes(expected))
      suite.confusion_matrix[CLASSES.indexOf(expected)][CLASSES.indexOf(predicted)]++;
  }
  for(const suite of Object.values(suites)) {
    const m=suite.confusion_matrix,sum=rows=>rows.flat().reduce((a,b)=>a+b,0);
    const alarms=rows=>sum(rows.map(row=>row.slice(2)));
    const ratio=(a,b)=>b?a/b:null;
    Object.assign(suite,{groups:suite.groups.size,windows:sum(m),accuracy:ratio(m.reduce((s,row,i)=>s+row[i],0),sum(m)),
      legitimate_window_fpr:ratio(alarms(m.slice(0,2)),sum(m.slice(0,2))),attack_recall:ratio(alarms(m.slice(2)),sum(m.slice(2)))});
  }
  return suites;
}
async function main([model,traffic,output,python='python3']) {
  if(!output)throw Error('Usage: node scripts/rescore-holdouts.cjs MODEL_DIR HOLDOUT_TRAFFIC_DIR NEW_OUTPUT_DIR [PYTHON]');
  if(fs.existsSync(output))throw Error('Choose a new output directory');
  fs.mkdirSync(output,{recursive:true});
  const reference=JSON.parse(fs.readFileSync(path.join(model,'markov-reference.json'),'utf8'));
  const phases=[];
  for(const id of fs.readdirSync(traffic).filter(name=>/^traffic-[a-f0-9-]{36}$/.test(name)).sort()) {
    const source=path.join(traffic,id,'dataset'),file=path.join(source,'manifest.json');
    if(!fs.existsSync(file))continue;
    const manifest=JSON.parse(fs.readFileSync(file,'utf8'));
    if(manifest.data_quality!=='joined')continue;
    if(createHash('sha256').update(fs.readFileSync(path.join(source,'events.jsonl'))).digest('hex')!==manifest.events_sha256)
      throw Error('Holdout source hash mismatch: '+id);
    const staged=path.join(output,id);fs.mkdirSync(staged);
    for(const name of ['events.jsonl','fingerprint-profiles.json'])fs.copyFileSync(path.join(source,name),path.join(staged,name));
    fs.writeFileSync(path.join(staged,'manifest.json'),JSON.stringify({schema_version:manifest.schema_version,
      session_id:manifest.session_id,split_group_id:manifest.split_group_id,started_at:manifest.started_at,split_role:'holdout',state:'closed'}));
    await replay(staged,manifest.ended_at,reference);
    // frozen-model.py refuses any Gateway group the model was fitted or selected on.
    execFileSync(python,[path.join(__dirname,'frozen-model.py'),'phase',model,staged,file],{stdio:['ignore','pipe','inherit']});
    const result=JSON.parse(fs.readFileSync(path.join(staged,'phase-result.json'),'utf8'));
    phases.push({suite:manifest.workload_profile??'standard',group:manifest.split_group_id,skipped:result.skipped.length,windows:result.windows});
  }
  const report={model:path.resolve(model),scope:'Controlled-lab holdouts; not a production evaluation',label_order:CLASSES,suites:tally(phases)};
  fs.writeFileSync(path.join(output,'comparison.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report.suites,null,1).replace(/\n\s+(?=\d|\])/g,' '));
}
if(require.main===module)main(process.argv.slice(2)).catch(error=>{console.error(error.message);process.exitCode=1;});
module.exports={tally};
