import test from 'node:test'
import assert from 'node:assert/strict'
import { planOwnedCleanup, verifyRestoredBaseline } from './windows-disposable-ownership.mjs'
const base = {"kind":"network","name":"bridge","identity":"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc","createdAt":"baseline","project":""}
const owned = {"kind":"container","name":"supabase_db_babin-rentals-os","identity":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","createdAt":"created","project":"babin-rentals-os"}
function throws(fn){try{fn();return false}catch{return true}}
test("only exact receipt accepted", () => assert.equal((()=>planOwnedCleanup({before:[base],current:[base,owned],receipts:[owned]}).length===1)(), true))
test("unowned rejected", () => assert.equal((()=>throws(()=>planOwnedCleanup({before:[base],current:[base,owned],receipts:[]})))(), true))
test("replaced resource rejected", () => assert.equal((()=>throws(()=>planOwnedCleanup({before:[base],current:[base,{...owned,identity:"b".repeat(64)}],receipts:[owned]})))(), true))
test("baseline mutation rejected", () => assert.equal((()=>throws(()=>planOwnedCleanup({before:[base],current:[{...base,createdAt:"changed"},owned],receipts:[owned]})))(), true))
test("preexisting project rejected", () => assert.equal((()=>throws(()=>planOwnedCleanup({before:[owned],current:[owned],receipts:[]})))(), true))
test("partial cleanup accepted", () => assert.equal((()=>planOwnedCleanup({before:[base],current:[base],receipts:[owned]}).length===0)(), true))
test("restoration succeeds", () => assert.equal((()=>verifyRestoredBaseline([base],[base]))(), true))
test("residual rejected", () => assert.equal((()=>throws(()=>verifyRestoredBaseline([base],[base,owned])))(), true))
test("duplicate rejected", () => assert.equal((()=>throws(()=>planOwnedCleanup({before:[base,base],current:[base],receipts:[]})))(), true))
test("name alone insufficient", () => assert.equal((()=>throws(()=>planOwnedCleanup({before:[base],current:[base,{...owned,project:""}],receipts:[owned]})))(), true))
test("wrong project rejected", () => assert.equal((()=>throws(()=>planOwnedCleanup({before:[],current:[],receipts:[],project:"other"})))(), true))

test('snapshot-only volume fingerprint never authorizes cleanup',()=>assert.throws(()=>{const volume={kind:'volume',name:'supabase_data',identity:'snapshot-only:example',createdAt:'created',project:'babin-rentals-os'};planOwnedCleanup({before:[],current:[volume],receipts:[volume]})},/not eligible/))
