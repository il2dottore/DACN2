'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {run}=require('./collect-dataset.cjs');
const root=path.resolve(__dirname,'..');
function parse(args) {
  const flags={};
  for(const arg of args) {
    const match=/^--(model|seconds|seed|python|profile)=(.+)$/.exec(arg);
    if(!match||Object.hasOwn(flags,match[1]))throw Error('Use --model=PATH [--seconds=10..60] [--seed=N] [--profile=standard|hard|blind] [--python=PATH]');
    flags[match[1]]=match[2];
  }
  if(!flags.model)throw Error('--model=PATH is required');
  const options={sessions:1,model:path.resolve(flags.model),seconds:Number(flags.seconds??30),seed:Number(flags.seed??700000),profile:flags.profile??'standard'};
  if(!['standard','hard','blind'].includes(options.profile))throw Error('profile=standard|hard|blind');
  if(!Number.isInteger(options.seconds)||options.seconds<10||options.seconds>60||
    !Number.isSafeInteger(options.seed)||options.seed<1||options.seed>1000000)throw Error('seconds=10..60; seed=1..1000000');
  const preferred=path.join(path.parse(root).root,'ai/project-tools/dacn2-ml/Scripts/python.exe');
  options.python=flags.python??process.env.DACN2_ML_PYTHON??(fs.existsSync(preferred)?preferred:'python');
  return options;
}
if(require.main===module)Promise.resolve().then(()=>run(parse(process.argv.slice(2)))).catch(error=>{console.error(error.message);process.exitCode=1;});
module.exports={parse};
