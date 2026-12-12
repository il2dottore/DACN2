'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {tally}=require('../rescore-holdouts.cjs');
test('suite tally separates wrong attack type from missed attacks and false alarms',()=>{
  const phase=(suite,group,windows)=>({suite,group,skipped:1,windows:windows.map(([expected,predicted])=>({expected,predicted}))});
  const {hard,blind}=tally([
    phase('hard','a',[['Normal','Normal'],['Flash_Crowd','Mixed_Traffic']]),
    phase('hard','b',[['Pure_L7_DDoS','Mixed_Traffic'],['Mixed_Traffic','Flash_Crowd'],[null,'Normal']]),
    phase('blind','c',[['Normal','Normal']])]);
  assert.deepEqual([hard.groups,hard.windows,hard.skipped],[2,4,2]);
  assert.deepEqual([hard.accuracy,hard.legitimate_window_fpr,hard.attack_recall],[.25,.5,.5]);
  assert.equal(blind.attack_recall,null);
});
