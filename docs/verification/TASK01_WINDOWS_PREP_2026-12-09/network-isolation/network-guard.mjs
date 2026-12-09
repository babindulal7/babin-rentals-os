// Pure decision helpers. Not a firewall, network namespace or credential verifier.
const HTTP = new Set(['http://localhost:4179','http://127.0.0.1:54321']);
const WS = new Set(['ws://localhost:4179','ws://127.0.0.1:54321']);
function fail(reason) { throw new Error('HOLD: '+reason); }
export function destination(raw, kind='http') {
  if (typeof raw!=='string' || raw!==raw.trim() || /[\\\x00-\x20\x7f]/.test(raw)) return false;
  const permitted=kind==='http'?HTTP:kind==='websocket'?WS:null;
  if (!permitted) return false;
  // Require exact literal authority, not URL normalization of alternative IPs.
  const prefix=raw.match(/^[a-z]+:\/\/[^/?#]+/)?.[0];
  if (!permitted.has(prefix)) return false;
  try {const u=new URL(raw);return permitted.has(u.origin)&&!u.username&&!u.password&&!u.hash;} catch {return false;}
}
// Must derive booleans from independently inspected real machine state; missing is HOLD.
export function validateIsolation(e) {
  const yes=['dedicatedDisposableGuest','exclusiveEngine','externalUplinksDisconnected','noHostForwarding','noExternalDns','noProxy','localArtifactsReady','allWorkersInsideGuest','containerPortsLoopbackOnly','noSharedHostMounts','offlineReviewed'];
  const no=['externalRoutePresent','hostBridgePresent','providerCredentialsPresent','remoteDockerEndpointPresent','externalNetworkAttached'];
  if (!e || typeof e!=='object') fail('missing isolation evidence');
  for(const k of yes) if(e[k]!==true) fail(k);
  for(const k of no) if(e[k]!==false) fail(k);
  if(e.probe?.localApp!==true||e.probe?.localApi!==true||e.probe?.externalRouteBlocked!==true||e.probe?.externalDnsBlocked!==true) fail('probe evidence incomplete');
  if(e.probe?.method!=='isolated-route-and-controlled-sink') fail('unapproved probe method');
  return true;
}
// Deliberately copy only OS/runtime necessities; never spread the inherited environment.
// Paths and binaries must be verified by the caller (absolute, trusted guest-only).
const BASE = new Set(['PATH','SYSTEMROOT','WINDIR','COMSPEC','PATHEXT','TEMP','TMP','USERPROFILE','LOCALAPPDATA','APPDATA','PLAYWRIGHT_BROWSERS_PATH']);
export function childEnv(inherited, publicKey) {
  if(!inherited||typeof inherited!=='object') fail('missing environment');
  if(typeof publicKey!=='string'||!publicKey||/\s/.test(publicKey)) fail('missing local public key');
  // This is a format check only. Caller must prove key provenance and use original key guard.
  if(!publicKey.startsWith('sb_publishable_')) {
    try {const p=publicKey.split('.');if(p.length!==3||JSON.parse(Buffer.from(p[1],'base64url')).role!=='anon') fail('not an anon key');}
    catch {fail('not an anon key');}
  }
  const out=Object.create(null);
  for(const [name,value] of Object.entries(inherited)) {
    const key=name.toUpperCase();
    if(!BASE.has(key)) continue;
    if(Object.hasOwn(out,key)) fail('ambiguous environment key');
    if(typeof value!=='string'||!value||/[\x00\r\n]/.test(value)) fail('invalid runtime value');
    out[key]=value;
  }
  if(!out.PATH||!out.SYSTEMROOT||!out.TEMP) fail('required Windows runtime environment missing');
  return Object.assign(out,{VITE_SUPABASE_URL:'http://127.0.0.1:54321',VITE_SUPABASE_ANON_KEY:publicKey,VITE_DATA_SOURCE:'local-supabase',E2E_LOCAL_URL:'http://127.0.0.1:54321',E2E_LOCAL_ANON_KEY:publicKey});
}
