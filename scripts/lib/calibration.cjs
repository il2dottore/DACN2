'use strict';
// Calibrates known client stacks BEFORE a scenario starts. Expected families come from the
// controlled transport, never from an attack's UA.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { performance } = require('node:perf_hooks');
const { setTimeout: delay } = require('node:timers/promises');

// A resumed TLS session adds the pre_shared_key extension, which changes JA4 although the
// client stack is the same. Scaling makes Chrome reconnect this way: new Pods change the
// machine's network interfaces, and Chrome drops its connections when that happens.
function resumedJa4(raw) {
  const [head, ciphers, extensions, signatures] = raw.split('_');
  if (!signatures || extensions.split(',').includes('0029')) return null;
  const hash = text => createHash('sha256').update(text).digest('hex').slice(0, 12);
  const count = String(Math.min(99, Number(head.slice(6, 8)) + 1)).padStart(2, '0');
  return [head.slice(0, 6) + count + head.slice(8), hash(ciphers), hash([...extensions.split(','), '0029'].sort().join(',') + '_' + signatures)].join('_');
}

// calibration: [{engine, status, request_id}], one answered request per client.
async function calibrate({ liveDirectory, calibration, engines, defense }) {
  let baseline=[];
  const deadline=performance.now()+2000;
  while(performance.now()<deadline) {
    baseline=fs.readFileSync(path.join(liveDirectory,'dataset/events.jsonl'),'utf8').split('\n').filter(Boolean).map(JSON.parse);
    if(calibration.every(({request_id})=>baseline.some(e=>e.event==='gateway_request'&&e.request_id===request_id)))break;
    await delay(50);
  }
  const entries=[];
  for(const {engine,status,request_id} of calibration) {
    const request=baseline.find(e=>e.event==='gateway_request'&&e.request_id===request_id);
    const tls=baseline.find(e=>e.event==='gateway_tls'&&e.connection_id===request?.connection_id);
    const h2=baseline.find(e=>e.event==='gateway_h2'&&e.connection_id===request?.connection_id);
    if(!tls?.ja4||!h2?.akamai?.md5)throw Error(`Client ${engine} calibration missing ${!request?'request':!tls?'TLS':h2?.akamai_reason??h2?.reason??'H2'} (status ${status})`);
    const key=tls.ja4+'|'+h2.akamai.md5;
    let entry=entries.find(e=>e.key===key);
    if(!entry){entry={key,raw:tls.ja4_r,ja4:tls.ja4,akamai_md5:h2.akamai.md5,ua_families:[]};entries.push(entry);}
    const family=engine==='node'?'node':'chromium';
    if(!entry.ua_families.includes(family))entry.ua_families.push(family);
  }
  const profiles={version:'controlled-clients-v2',kind:'pre_scenario_controlled_calibration',calibrated_at:new Date().toISOString(),
    engines,entries:entries.map(({key,raw,...entry})=>entry)};
  // Live inference needs the same calibrated stacks that the offline replay uses.
  // Defence sessions only: the frozen datasets keep the profiles they were built with.
  if(defense) {
    for(const {raw,key,...entry} of entries) {
      const ja4=raw&&resumedJa4(raw);
      if(ja4) profiles.entries.push({...entry,ja4,resumed:true});
    }
    const file=path.join(liveDirectory,'dataset/fingerprint-profiles.json');
    fs.writeFileSync(file+'.tmp',JSON.stringify(profiles,null,2));
    fs.renameSync(file+'.tmp',file);
  }
  return profiles;
}

module.exports = { calibrate, resumedJa4 };
