// Pure decision helper. Never calls Docker or executes cleanup.
const id = /^[a-f0-9]{64}$/;
const name = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/;
const projectPattern = /^babin-t01-[a-f0-9]{24}$/;
const fail = message => { throw new Error('HOLD: '+message); };
const assert = (condition, message) => { if (!condition) fail(message); };
const kinds = ['containers','volumes','networks'];
function validateSnapshot(s) {
  assert(s && typeof s.engineId === 'string' && s.engineId.length > 0, 'missing engine identity');
  assert(s.contextEndpoint === 'npipe:////./pipe/dockerDesktopLinuxEngine' || s.contextEndpoint === 'npipe:////./pipe/docker_engine', 'unexpected local endpoint');
  assert(s.osType === 'linux', 'not Linux containers');
  for (const kind of kinds) {
    assert(Array.isArray(s[kind]), 'incomplete resource inventory');
    const keys = new Set();
    for (const item of s[kind]) {
      assert(item && name.test(item.name || ''), 'invalid resource name');
      if (kind !== 'volumes') assert(id.test(item.id || ''), 'full immutable ID required');
      const key = kind === 'volumes' ? item.name : item.id;
      assert(!keys.has(key), 'duplicate resource identity'); keys.add(key);
    }
  }
}
const key = (k,v) => k === 'volumes' ? v.name : v.id;
const same = (a,b) => a.engineId === b.engineId && a.contextEndpoint === b.contextEndpoint && a.osType === b.osType;
function baselineOK(b) {
  validateSnapshot(b);
  assert(!b.containers.length && !b.volumes.length, 'engine not empty');
  assert(b.networks.every(x=>['bridge','host','none'].includes(x.name) && x.builtin === true), 'non-default network present');
  assert(new Set(b.networks.map(x=>x.name)).size === b.networks.length, 'ambiguous baseline network');
}
// Normalize labels only from verified actual engine inspection, never invent them.
// The future harness must arrange its own explicit run label on resources;
// if a Supabase CLI version cannot do that, HOLD for a reviewed adapter design.
export function captureOwned(baseline, current, project) {
  assert(projectPattern.test(project || ''), 'invalid unique run project');
  baselineOK(baseline); validateSnapshot(current);
  assert(same(baseline,current), 'engine changed');
  const result={engineId:baseline.engineId,contextEndpoint:baseline.contextEndpoint,project,containers:[],volumes:[],networks:[]};
  for(const k of kinds){
    const before=new Map(baseline[k].map(x=>[key(k,x),x]));
    const now=new Map(current[k].map(x=>[key(k,x),x]));
    for(const [i,x] of before) assert(now.get(i)?.name===x.name, 'baseline resource changed or missing');
    for(const x of current[k]) {
      if(before.has(key(k,x))) continue;
      assert(x.labels?.['org.babin.disposable-run']===project, 'unknown or unlabeled resource');
      assert(x.name.includes(project), 'resource name not bound to run');
      assert(typeof x.createdAt==='string' && Number.isFinite(Date.parse(x.createdAt)), 'creation evidence missing');
      if(k==='volumes') assert(x.driver==='local' && x.hasDriverOptions===false, 'external or bind-backed volume');
      if(k==='containers') assert(x.privileged===false && x.hasBindMounts===false && x.hasDeviceAccess===false && x.hostNetwork===false && x.hostPid===false && x.hostIpc===false, 'unsafe container host access');
      result[k].push({name:x.name,...(k==='volumes'?{}:{id:x.id}),createdAt:x.createdAt});
    }
  }
  assert(result.containers.length>0 && result.networks.length>0, 'no owned stack');
  return result;
}
// Refuses cleanup on any unexpected additions/removals/replacements.
// Reinspect immediately before each actual operation; this is only a plan.
export function cleanupPlan(baseline, current, ledger) {
  assert(ledger && projectPattern.test(ledger.project || ''), 'missing ownership ledger');
  const now=captureOwned(baseline,current,ledger.project);
  assert(now.engineId===ledger.engineId && now.contextEndpoint===ledger.contextEndpoint, 'ledger engine mismatch');
  for(const k of kinds) {
    assert(Array.isArray(ledger[k]), 'incomplete ledger');
    const canon=xs=>JSON.stringify(xs.map(x=>[x.name,x.id??null,x.createdAt]).sort((a,b)=>a[0].localeCompare(b[0])));
    assert(canon(now[k])===canon(ledger[k]), 'ownership inventory drift');
  }
  return {status:'PLAN_ONLY', order:[...now.containers.map(x=>({kind:'container',id:x.id})),...now.networks.map(x=>({kind:'network',id:x.id})),...now.volumes.map(x=>({kind:'volume',name:x.name,createdAt:x.createdAt}))]};
}
export function verifyClean(baseline, current) {
  baselineOK(baseline); validateSnapshot(current);
  assert(same(baseline,current), 'engine changed during cleanup');
  assert(!current.containers.length && !current.volumes.length, 'resources remain');
  const keys=s=>JSON.stringify(s.networks.map(x=>[x.id,x.name,x.builtin]).sort((a,b)=>a[0].localeCompare(b[0])));
  assert(keys(baseline)===keys(current), 'network baseline not restored');
  return 'BASELINE_RESTORED';
}
