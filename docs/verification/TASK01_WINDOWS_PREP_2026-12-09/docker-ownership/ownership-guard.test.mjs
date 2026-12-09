import {test} from 'node:test';
import assert from 'node:assert/strict';
import {captureOwned, cleanupPlan, verifyClean} from './ownership-guard.mjs';
const project='babin-t01-'+'a'.repeat(24);
const label={'org.babin.disposable-run':project};
const time='2026-12-09T10:00:00Z';
const base=()=>({engineId:'local-engine',contextEndpoint:'npipe:////./pipe/dockerDesktopLinuxEngine',osType:'linux',containers:[],volumes:[],networks:[{id:'1'.repeat(64),name:'bridge',builtin:true}]});
const current=()=>{let x=base();x.containers.push({id:'2'.repeat(64),name:'db-'+project,labels:label,createdAt:time,privileged:false,hasBindMounts:false,hasDeviceAccess:false,hostNetwork:false,hostPid:false,hostIpc:false});x.networks.push({id:'3'.repeat(64),name:'network-'+project,labels:label,createdAt:time});x.volumes.push({name:'data-'+project,labels:label,createdAt:time,driver:'local',hasDriverOptions:false});return x};
test('owned stack yields exact plan and excludes baseline',()=>{let b=base(),c=current(),l=captureOwned(b,c,project);assert.deepEqual(cleanupPlan(b,c,l).order.map(x=>x.kind),['container','network','volume']);assert.equal(verifyClean(b,base()),'BASELINE_RESTORED')});
const cases=[
['invalid project',(b,c)=>{},'babin-rentals-os'],
['remote endpoint',(b,c)=>c.contextEndpoint='tcp://remote:2375'],
['engine changed',(b,c)=>c.engineId='another'],
['wrong OS',(b,c)=>c.osType='windows'],
['baseline container',(b,c)=>b.containers.push(c.containers[0])],
['baseline volume',(b,c)=>b.volumes.push(c.volumes[0])],
['baseline custom network',(b,c)=>b.networks.push(c.networks[1])],
['missing inventory',(b,c)=>delete c.volumes],
['unknown label',(b,c)=>c.containers[0].labels={}],
['name mismatch',(b,c)=>c.containers[0].name='unrelated'],
['short ID',(b,c)=>c.containers[0].id='abc'],
['duplicate ID',(b,c)=>c.containers.push({...c.containers[0]})],
['missing baseline',(b,c)=>c.networks.shift()],
['missing created time',(b,c)=>delete c.volumes[0].createdAt],
['remote volume driver',(b,c)=>c.volumes[0].driver='nfs'],
['bind-backed volume',(b,c)=>c.volumes[0].hasDriverOptions=true],
['privileged container',(b,c)=>c.containers[0].privileged=true],
['bind mount',(b,c)=>c.containers[0].hasBindMounts=true],
['missing device evidence',(b,c)=>delete c.containers[0].hasDeviceAccess],
['host networking',(b,c)=>c.containers[0].hostNetwork=true],
['host pid',(b,c)=>c.containers[0].hostPid=true],
['host ipc',(b,c)=>c.containers[0].hostIpc=true],
['empty stack',(b,c)=>{c.containers=[];c.networks=base().networks}],
];
for(const [n,mut,p] of cases)test(n,()=>{let b=base(),c=current();mut(b,c);assert.throws(()=>captureOwned(b,c,p??project),/HOLD:/)});
for(const [n,mut] of [['replaced container',c=>c.containers[0].id='4'.repeat(64)],['recreated volume',c=>c.volumes[0].createdAt='2026-12-09T10:01:00Z'],['missing volume',c=>c.volumes=[]],['extra labeled container',c=>c.containers.push({...c.containers[0],id:'5'.repeat(64),name:'extra-'+project})]])test('cleanup rejects '+n,()=>{let b=base(),c=current(),l=captureOwned(b,c,project);mut(c);assert.throws(()=>cleanupPlan(b,c,l),/HOLD:/)});
test('cleanup rejects foreign ledger',()=>{let b=base(),c=current(),l=captureOwned(b,c,project);l.engineId='other';assert.throws(()=>cleanupPlan(b,c,l),/HOLD:/)});
test('cleanup evidence rejects remaining stack',()=>assert.throws(()=>verifyClean(base(),current()),/HOLD:/));
test('cleanup evidence rejects altered default network',()=>{let c=base();c.networks[0].id='9'.repeat(64);assert.throws(()=>verifyClean(base(),c),/HOLD:/)});
