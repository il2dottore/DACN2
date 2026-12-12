const {test}=require('node:test');
const assert=require('node:assert/strict');
const {assignFolds,foldSplit,attackFamilies,FOLDS}=require('../family-folds.cjs');
test('every Gateway group is tested once and never shares a partition with itself',()=>{
  const groups=Array.from({length:12},(_,i)=>'g'+i),assignment=assignFolds([...groups,...groups].reverse());
  assert.deepEqual(assignment,assignFolds(groups));
  const tested=[];
  for(let fold=0;fold<FOLDS;fold++) {
    const split=foldSplit(assignment,fold);
    assert.equal(split.size,12);
    assert.deepEqual([...new Set(split.values())].sort(),['test','train','validation']);
    tested.push(...[...split].filter(([,part])=>part==='test').map(([group])=>group));
  }
  assert.deepEqual(tested.sort(),groups.sort());
});
test('families come only from attack requests',()=>{
  assert.deepEqual(attackFamilies([{ground_truth:'legitimate',behavior:'registration_journey'},
    {ground_truth:'attack',behavior:'poll'},{ground_truth:'attack',behavior:'crawl'},{ground_truth:'attack',behavior:'poll'}]),['crawl','poll']);
});
