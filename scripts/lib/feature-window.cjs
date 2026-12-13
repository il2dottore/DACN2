'use strict';
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');
const { createHash } = require('node:crypto');
const { isIP } = require('node:net');
const FEATURES = ['r_no_grease','rho_ja4','m_cross','s_mux','h_ip','h_uri','h_query','r_static','r_ip','iat','l_markov','t_up'];
// Per-client behaviour over a trailing history. The window keeps only the lowest and
// highest client, so Pure (every client automated) and Mixed (some) stay separable.
const HISTORY_WINDOWS = 3;
const CLIENT_MEASURES = ['rate','rest','gap_median','gap_cv','pause_fraction','unique_query_per_request','unique_query_per_query','repeat_route','top_route'];
const CLIENT_FEATURES = ['min','max'].flatMap(side => CLIENT_MEASURES.map(name => `client_${side}_${name}`));
const ALL_FEATURES = [...FEATURES,...CLIENT_FEATURES];
const VERSION = 'traffic-window.v2';
const mean = values => values.length ? values.reduce((a,b) => a+b, 0)/values.length : null;
function entropy(values) {
  if (!values.length) return null;
  const counts = new Map();
  for (const value of values) counts.set(value, (counts.get(value)||0)+1);
  return [...counts.values()].reduce((sum,n) => sum-n/values.length*Math.log2(n/values.length),0);
}
function summarize(requests, tls, previous = new Map(), markov = null, h2Observations = new Map(), profiles = null, options = {}) {
  const v2 = options.version !== 1;
  const values = Object.fromEntries(FEATURES.map(key => [key,null]));
  const reasons = {};
  const ips = requests.filter(r => typeof r.client_ip === 'string' && isIP(r.client_ip));
  const connections = [...new Set(requests.map(r => r.connection_id).filter(id => id != null))];
  const captures = connections.map(id => tls.get(id)).filter(Boolean);
  const grease = (v2 ? requests.map(r => tls.get(r.connection_id)).filter(Boolean) : captures).filter(e => typeof e.has_grease === 'boolean');
  values.r_no_grease = grease.length ? grease.filter(e => !e.has_grease).length/grease.length : null;
  const joined = ips.filter(r => tls.get(r.connection_id)?.ja4);
  values.rho_ja4 = joined.length ? new Set(joined.map(r => tls.get(r.connection_id).ja4)).size/new Set(joined.map(r => r.client_ip)).size : null;
  const comparisons = [];
  for (const request of requests) {
    if (!['chromium','firefox','safari','node'].includes(request.ua_family)) continue;
    const fingerprint = tls.get(request.connection_id);
    const observation = h2Observations.get(request.connection_id);
    const profile = observation?.status === 'headers_observed' && profiles?.entries?.find(entry =>
      entry.ja4 === fingerprint?.ja4 &&
      entry.akamai_md5 === observation?.akamai?.md5);
    if (profile) comparisons.push(profile.ua_families.includes(request.ua_family) ? 0 : 1);
  }
  values.m_cross = mean(comparisons);
  values.h_ip = entropy(ips.map(r => r.client_ip));
  values.h_uri = entropy(requests.map(r => r.route));
  const queries = requests.filter(r => v2 ? (r.query_hash === 'none' || /^[a-f0-9]{64}$/.test(r.query_hash ?? '')) : typeof r.query_group === 'string');
  values.h_query = entropy(queries.map(r => v2 ? r.query_hash : r.query_group));
  const staticSamples = requests.filter(r => typeof r.is_static === 'boolean');
  values.r_static = staticSamples.length ? staticSamples.filter(r => r.is_static).length/staticSamples.length : null;
  values.r_ip = ips.length ? ips.length/new Set(ips.map(r => r.client_ip)).size/(v2 ? 5 : 1) : null;
  const h2 = requests.filter(r => r.protocol === 'HTTP/2.0' && r.connection_id != null);
  values.s_mux = h2.length ? h2.length/new Set(h2.map(r => r.connection_id)).size : null;
  const streamSamples = options.streams ?? [];
  if (v2) {
    const streams = streamSamples.filter(e => e.status === 'opened');
    values.s_mux = streams.length && !streamSamples.some(e => e.status !== 'opened')
      ? new Set(streams.map(e => `${e.connection_id}:${e.stream_id}`)).size/new Set(streams.map(e => e.connection_id)).size : null;
  }
  const gaps = [], scores = [];
  for (const r of [...requests].sort((a,b) => Date.parse(a.started_at)-Date.parse(b.started_at) || a.request_id.localeCompare(b.request_id))) {
    const client = v2 ? (isIP(r.client_ip ?? '') ? r.client_ip : null) : r.connection_id;
    if (client == null) continue;
    const before = previous.get(client);
    if (before) {
      gaps.push((Date.parse(r.started_at)-Date.parse(before.started_at))/(v2 ? 1000 : 1));
      if (markov) {
        const probability = markov.transitions?.[before.route]?.[r.route] ?? markov.transitions?.[before.route]?.__unknown__ ?? markov.unseen_probability;
        if (!(probability > 0 && probability <= 1)) throw Error('Invalid Markov probability');
        scores.push(Math.log(probability));
      }
    }
    previous.set(client,r);
  }
  values.iat = mean(gaps);
  values.l_markov = mean(scores);
  values.t_up = mean(requests.map(r => v2 ? (Number.isFinite(r.upstream_response_ms) ? r.upstream_response_ms/1000 : null) : r.upstream_headers_ms).filter(v => Number.isFinite(v) && v >= 0));
  // Compatibility decisions require a separately validated, versioned rule set.
  for (const key of FEATURES) if (values[key] === null) reasons[key] =
    key === 'm_cross' ? (profiles ? 'no_known_fingerprint_ua_pair' : 'compatibility_rules_unavailable') :
    key === 'l_markov' && !markov ? 'markov_reference_unavailable' : 'no_eligible_observations';
  return {values,reasons,coverage:{requests:requests.length,ip:ips.length,unique_ips:new Set(ips.map(r=>r.client_ip)).size,tls:captures.length,grease:grease.length,connections:connections.length,query:queries.length,static:staticSamples.length,m_cross:comparisons.length,h2:h2.length,h2_streams:streamSamples.filter(e=>e.status==='opened').length,h2_capture_errors:streamSamples.filter(e=>e.status!=='opened').length,upstream:requests.filter(r => Number.isFinite(v2 ? r.upstream_response_ms : r.upstream_headers_ms)).length,intervals:gaps.length}};
}
// One row of CLIENT_MEASURES per client IP with enough requests to measure.
function clientMeasures(requests, from, to) {
  const clients = new Map();
  for (const r of [...requests].sort((a,b) => Date.parse(a.started_at)-Date.parse(b.started_at) || a.request_id.localeCompare(b.request_id))) {
    if (!isIP(r.client_ip ?? '')) continue;
    if (!clients.has(r.client_ip)) clients.set(r.client_ip,[]);
    clients.get(r.client_ip).push({at:Date.parse(r.started_at)/1000,route:r.route,query:r.query_hash ?? 'none'});
  }
  const measured = new Map();
  for (const [ip,rows] of clients) {
    // Fewer than three requests give no usable gap distribution.
    if (rows.length < 3) continue;
    const gaps = rows.slice(1).map((row,i) => row.at-rows[i].at), sorted = [...gaps].sort((a,b) => a-b);
    const middle = sorted.length/2, average = mean(gaps);
    const queries = rows.map(row => row.query).filter(query => query !== 'none');
    const routes = new Map();
    for (const row of rows) routes.set(row.route,(routes.get(row.route)||0)+1);
    measured.set(ip,[
      rows.length/Math.max(to-from,1),
      Math.max(sorted.at(-1),to-rows.at(-1).at),
      sorted.length%2 ? sorted[Math.floor(middle)] : (sorted[middle-1]+sorted[middle])/2,
      Math.sqrt(mean(gaps.map(gap => (gap-average)**2)))/Math.max(average,.001),
      gaps.filter(gap => gap > .5).length/gaps.length,
      new Set(queries).size/rows.length,
      queries.length ? new Set(queries).size/queries.length : 0,
      rows.slice(1).filter((row,i) => row.route === rows[i].route).length/gaps.length,
      Math.max(...routes.values())/rows.length,
    ]);
  }
  return measured;
}
function clientBehavior(requests, from, to) {
  const measured = [...clientMeasures(requests, from, to).values()];
  return Object.fromEntries(CLIENT_FEATURES.map((name,i) => {
    const column = measured.map(row => row[i%CLIENT_MEASURES.length]);
    return [name,column.length ? Math[i < CLIENT_MEASURES.length ? 'min' : 'max'](...column) : null];
  }));
}
function csvCell(value) {
  if (value == null) return '';
  const s = typeof value === 'object' ? JSON.stringify(value) : String(value);
  return '"' + s.replaceAll('"','""') + '"';
}
// Replay reads one bounded session, capped explicitly to avoid unbounded lab memory.
async function replay(directory, end, markov = null, options = {}) {
  const manifestPath = path.join(directory,'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath,'utf8'));
  const v2 = manifest.schema_version === VERSION;
  const markovPath = path.join(directory, 'markov-reference.json');
  if (!markov && fs.existsSync(markovPath)) markov = JSON.parse(fs.readFileSync(markovPath, 'utf8'));
  if (markov) {
    if (!markov.version || !['fixture','train_reference'].includes(markov.kind) ||
        !(markov.unseen_probability > 0 && markov.unseen_probability <= 1) ||
        !markov.transitions || typeof markov.transitions !== 'object') throw Error('Invalid versioned Markov reference');
    if (markov.kind === 'train_reference' && (!Array.isArray(markov.train_session_ids) ||
        !markov.train_session_ids.length ||
        (['validation','test','holdout'].includes(manifest.split_role) &&
          (markov.train_session_ids.includes(manifest.session_id) || markov.train_group_ids?.includes(manifest.split_group_id))))) {
      throw Error('Invalid Markov split provenance');
    }
    for (const row of Object.values(markov.transitions)) {
      if (!row || typeof row !== 'object' || Object.values(row).some(p => !Number.isFinite(p) || p <= 0 || p > 1)) throw Error('Invalid Markov transition probability');
    }
  }
  const start = Date.parse(manifest.started_at);
  const finish = Date.parse(end);
  if (!Number.isFinite(start) || !Number.isFinite(finish) || finish < start || finish-start > 3600000) throw Error('Session must be between zero and one hour');
  const tls = new Map(), h2 = new Map(), windows = new Map(), streamWindows = new Map(), seen = new Set();
  const profilePath = path.join(directory, 'fingerprint-profiles.json');
  const profiles = fs.existsSync(profilePath) ? JSON.parse(fs.readFileSync(profilePath, 'utf8')) : null;
  if (profiles && (!profiles.version || !Array.isArray(profiles.entries) ||
      profiles.entries.some(e => typeof e.ja4 !== 'string' || typeof e.akamai_md5 !== 'string' ||
        !Array.isArray(e.ua_families) || !e.ua_families.length))) throw Error('Invalid fingerprint profiles');
  let count = 0, duplicates = 0, truncated = 0, late = 0;
  if (fs.statSync(path.join(directory,'events.jsonl')).size > 128*1024*1024) throw Error('Session byte limit exceeded');
  const input = readline.createInterface({input:fs.createReadStream(path.join(directory,'events.jsonl')),crlfDelay:Infinity});
  for await (const line of input) {
    if (++count > 100000) throw Error('Session event limit exceeded');
    if (Buffer.byteLength(line) > 1048576) throw Error('Session line limit exceeded');
    let e;
    try { e = JSON.parse(line); } catch { truncated++; continue; }
    if (e.event === 'gateway_tls') { tls.set(e.connection_id,e); continue; }
    if (e.event === 'gateway_h2') { h2.set(e.connection_id,e); continue; }
    if (e.event === 'gateway_h2_stream') {
      const index = Math.floor((Date.parse(e.started_at)-start)/5000);
      if (index >= 0 && Date.parse(e.started_at) < finish) {
        if (!streamWindows.has(index)) streamWindows.set(index,[]);
        streamWindows.get(index).push(e);
      }
      continue;
    }
    if (e.event !== 'gateway_request' || e.method === 'OPTIONS' || ['/health','/gateway/health'].includes(e.route)) continue;
    if (typeof e.request_id !== 'string' || typeof e.route !== 'string') { truncated++; continue; }
    if (seen.has(e.request_id)) { duplicates++; continue; }
    seen.add(e.request_id);
    const timestamp = Date.parse(e.started_at);
    if (!Number.isFinite(timestamp) || timestamp < start || timestamp >= finish) continue;
    const index = Math.floor((timestamp-start)/5000);
    if (Date.parse(e.completed_at) >= start+(index+1)*5000) late++;
    if (!windows.has(index)) windows.set(index,[]);
    windows.get(index).push(e);
  }
  const columns = ['schema_version','session_id','window_start','window_end',...FEATURES,'window_label','window_status','missing_reasons','coverage','source_log_ref',...(v2?CLIENT_FEATURES:[])];
  const temporary = path.join(directory,'windows.csv.tmp');
  const fd = fs.openSync(temporary,'w');
  const previous = new Map(), records = [], clientRows = [];
  let rows = 0;
  try {
    fs.writeSync(fd,columns.join(',')+'\n');
    for (let t = start; t < finish; t += 5000) {
      const requests = windows.get(rows)||[];
      const result = summarize(requests,tls,previous,markov,h2,profiles,{version:v2?2:1,streams:streamWindows.get(rows)||[]});
      const history = [];
      for (let i = Math.max(0,rows-HISTORY_WINDOWS+1); i <= rows; i++) history.push(...(windows.get(i)||[]));
      const from = Math.max(start,t+5000-HISTORY_WINDOWS*5000)/1000, to = (t+5000)/1000;
      const client = v2 ? clientBehavior(history,from,to) : {};
      // Live control only: the same measures per client, for the firewall. Never a model input.
      if (v2 && options.clients && t+5000 <= finish) clientRows.push({window_start:new Date(t).toISOString(),
        clients:[...clientMeasures(history,from,to)].map(([ip,row]) => ({ip,seconds:to-from,
          ...Object.fromEntries(CLIENT_MEASURES.map((name,i) => [name,row[i]]))}))});
      const windowLabel = manifest.window_labels ? manifest.window_labels[rows]??null : manifest.window_label;
      const row = [v2?VERSION:'traffic-window.v1',manifest.session_id,new Date(t).toISOString(),new Date(Math.min(t+5000,finish)).toISOString(),...FEATURES.map(k => result.values[k]),windowLabel||'',t+5000>finish?'partial':requests.length?'complete':'empty',result.reasons,result.coverage,'events.jsonl',...Object.values(client)];
      fs.writeSync(fd,row.map(csvCell).join(',')+'\n');
      if (v2) records.push({schema_version:VERSION,session_id:manifest.session_id,
        split_group_id:manifest.split_group_id||manifest.session_id,
        window_start:new Date(t).toISOString(),window_end:new Date(Math.min(t+5000,finish)).toISOString(),
        window_label:windowLabel||null,window_status:t+5000>finish?'partial':requests.length?'complete':'empty',
        ...result.values,...client,missing_reasons:result.reasons,coverage:result.coverage});
      rows++;
    }
    fs.fsyncSync(fd);
  } finally { fs.closeSync(fd); }
  fs.renameSync(temporary,path.join(directory,'windows.csv'));
  if (v2) {
    const output=path.join(directory,'windows.jsonl');
    fs.writeFileSync(output+'.tmp',records.map(r=>JSON.stringify(r)+'\n').join(''));
    // clients.jsonl is replaced first, so a reader that sees a window also finds its clients.
    if (options.clients) {
      const clients=path.join(directory,'clients.jsonl');
      fs.writeFileSync(clients+'.tmp',clientRows.map(r=>JSON.stringify(r)+'\n').join(''));
      fs.renameSync(clients+'.tmp',clients);
    }
    fs.renameSync(output+'.tmp',output);
  }
  Object.assign(manifest,{ended_at:end,rows,duplicates,late_completions:late,malformed_lines:truncated,markov_version:markov?.version||null,markov_kind:markov?.kind||null,profiles_version:profiles?.version||null,csv_sha256:createHash('sha256').update(fs.readFileSync(path.join(directory,'windows.csv'))).digest('hex')});
  atomicJSON(manifestPath,manifest);
  return manifest;
}
function atomicJSON(file,value) {
  const temporary = file+'.tmp';
  const fd = fs.openSync(temporary,'w');
  try {
    fs.writeSync(fd,JSON.stringify(value,null,2));
    fs.fsyncSync(fd);
  } finally { fs.closeSync(fd); }
  fs.renameSync(temporary,file);
}
function createCollector(directory,sessionId,options = {}) {
  if (options.label && !['Normal','Flash_Crowd','Pure_L7_DDoS','Mixed_Traffic'].includes(options.label)) throw Error('Invalid window label');
  fs.mkdirSync(directory,{recursive:true});
  if (fs.existsSync(path.join(directory,'manifest.json'))) throw Error('Refuse to overwrite an existing dataset session');
  atomicJSON(path.join(directory,'manifest.json'),{schema_version:VERSION,session_id:sessionId,started_at:new Date().toISOString(),window_label:options.label||null,label_source:options.label?'operator_declared':null,state:'recording'});
  fs.writeFileSync(path.join(directory,'events.jsonl'),'',{flag:'wx'});
  const profilesFile = path.join(__dirname, '../data/fingerprint-profiles.json');
  if (fs.existsSync(profilesFile)) fs.copyFileSync(profilesFile,path.join(directory,'fingerprint-profiles.json'));
  if (options.markovFile) fs.copyFileSync(options.markovFile,path.join(directory,'markov-reference.json'));
  let buffer = '', count = 0, pending = Promise.resolve(), closed = false;
  function flush() {
    const end = new Date().toISOString();
    pending = pending.then(() => replay(directory,end,null,{clients:options.clients}));
    return pending;
  }
  return {
    ingest(chunk) {
      if (closed) throw Error('Collector is closed');
      buffer += chunk.toString();
      if (buffer.length > 1048576) throw Error('Collector line limit exceeded');
      let split;
      while ((split=buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0,split); buffer=buffer.slice(split+1);
        let event;
        try { event=JSON.parse(line); } catch { continue; }
        if (!['gateway_request','gateway_tls','gateway_h2','gateway_h2_stream'].includes(event.event)) continue;
        if (++count > 100000) throw Error('Collector event limit exceeded');
        fs.appendFileSync(path.join(directory,'events.jsonl'),JSON.stringify(event)+'\n');
      }
    },
    flush,
    async close() {
      closed = true;
      const result = await flush();
      if (buffer.trim()) result.unterminated_bytes = Buffer.byteLength(buffer);
      result.state = 'closed';
      atomicJSON(path.join(directory,'manifest.json'),result);
      return result;
    }
  };
}
module.exports = {FEATURES,CLIENT_FEATURES,ALL_FEATURES,CLIENT_MEASURES,clientMeasures,clientBehavior,VERSION,entropy,summarize,replay,createCollector};
