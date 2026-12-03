import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import * as fs from 'node:fs'
import * as path from 'node:path'

describe('scoped delivery digest SQL candidate — isolated populated fixtures', () => {
  let db: PGlite
  let branchA: string, branchB: string, owner: string
  const users: Record<string,string> = {}
  const jobs: Record<string,string> = {}
  const one = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql,params)).rows[0]!
  const day = '2099-12-23'
  const read = async (id: string, date: string | null = day) => (await one<{digest:{target_date:string;scope:string;can_view_money:boolean;jobs:Record<string,unknown>[]}}>('select public.get_scoped_delivery_digest($1,$2::date) as digest',[id,date])).digest
  const jobIds = (digest: Awaited<ReturnType<typeof read>>) => digest.jobs.map(j => j.job_id).sort()

  beforeAll(async () => {
    db = await PGlite.create({extensions:{pgcrypto,btree_gist}})
    const root = process.cwd()
    await db.exec(fs.readFileSync(path.join(root,'supabase/pglite-prelude.sql'),'utf8'))
    const dir = path.join(root,'supabase/migrations')
    for(const f of fs.readdirSync(dir).filter(f=>f.endsWith('.sql')).sort()) await db.exec(fs.readFileSync(path.join(dir,f),'utf8'))
    await db.exec(fs.readFileSync(path.join(root,'docs/security/scoped-delivery-digest-draft.sql'),'utf8'))
    owner=(await one<{id:string}>("select id from public.users where primary_role='Owner' order by created_at limit 1")).id
    branchA=(await one<{id:string}>('select id from public.branches order by created_at limit 1')).id
    branchB=(await one<{id:string}>(`insert into public.branches(client_uuid,branch_code,name,address,phone,created_by)
      values(gen_random_uuid(),'BR-DIGEST-TEST','Digest test branch','Synthetic','9800000009',$1) returning id`,[owner])).id
    const actors = [
      ['manager','Manager',branchA,true],['coordinator','Coordinator',branchA,true],
      ['warehouse','Warehouse',branchB,true],['driver','Driver',branchA,true],
      ['otherDriver','Driver',branchA,true],['inactive','Driver',branchA,false],
      ['client','Client',branchA,true],['technician','Technician',branchA,true],
      ['accounts','Accounts',branchA,true],
    ] as const
    for(const [i,[key,role,branch,active]] of actors.entries()){
      users[key]=(await one<{id:string}>(`insert into public.users(id,client_uuid,employee_code,email,full_name,mobile,primary_role,branch_id,is_active,created_by)
        values(gen_random_uuid(),gen_random_uuid(),$1,$2,$3,$4,$5,$6,$7,$8) returning id`,
        ['DG-'+key,'digest-'+key+'@example.invalid','Synthetic '+key,'+977-980000490'+i,role,branch,active,owner])).id
    }
    let clientSequence = 0
    const create = async (key:string,branch:string,driver:string|null,at:string,status='Scheduled')=>{
      const code=(await one<{code:string}>("select public.next_document_number('client') as code")).code
      // Each isolated fixture must satisfy both the canonical phone format and uniqueness.
      const phone = '+9779700007' + String(clientSequence++).padStart(3, '0')
      const client=(await one<{id:string}>(`insert into public.clients(client_uuid,client_code,name,phone,type_parent,created_by)
        values(gen_random_uuid(),$1,$2,$3,'Individual',$4) returning id`,[code,'Synthetic '+key,phone,owner])).id
      const no=(await one<{no:string}>("select public.next_document_number('booking') as no")).no
      const booking=(await one<{id:string}>(`insert into public.bookings(client_uuid,booking_no,client_id,branch_id,pickup_at,return_at,delivery_type,stage,created_by,updated_by)
        values(gen_random_uuid(),$1,$2,$3,'2099-12-20T04:00:00Z','2099-12-26T04:00:00Z','Babin Delivery','Booked',$4,$4) returning id`,[no,client,branch,owner])).id
      jobs[key]=(await one<{id:string}>(`insert into public.delivery_jobs(client_uuid,booking_id,branch_id,leg,scheduled_at,status,assigned_driver_id,created_by,updated_by)
        values(gen_random_uuid(),$1,$2,'Outbound',$3::timestamptz,$4,$5,$6,$6) returning id`,[booking,branch,at,status,driver,owner])).id
    }
    await create('assigned',branchA,users.driver!,'2099-12-23T00:15:00Z')
    await create('other',branchA,users.otherDriver!,'2099-12-23T09:00:00Z')
    await create('unassigned',branchA,null,'2099-12-23T10:00:00Z')
    await create('otherBranch',branchB,null,'2099-12-23T11:00:00Z')
    await create('prior',branchA,users.driver!,'2099-12-23T00:14:59Z')
    await create('next',branchA,users.driver!,'2099-12-24T00:15:00Z')
    await create('failed',branchA,users.driver!,'2099-12-23T12:00:00Z','Failed')
  },120_000)
  afterAll(async()=>{await db?.close()})

  it('restricts Manager and Coordinator to the authoritative recipient branch',async()=>{
    try{
      await db.exec('set role service_role')
      for(const role of ['manager','coordinator']){
        expect(jobIds(await read(users[role]!))).toEqual([jobs.assigned,jobs.other,jobs.unassigned].sort())
      }
      expect(jobIds(await read(users.warehouse!))).toEqual([jobs.otherBranch])
    }finally{await db.exec('reset role')}
  })
  it('restricts Driver to assigned active trips and Kathmandu 06:00 operational day',async()=>{
    try{
      await db.exec('set role service_role')
      const digest=await read(users.driver!)
      expect(jobIds(digest)).toEqual([jobs.assigned])
      expect(jobIds(await read(users.otherDriver!))).toEqual([jobs.other])
      expect(digest.can_view_money).toBe(false)
      expect(digest.scope).toBe('delivery_only')
      expect(Object.keys(digest.jobs[0]!).sort()).toEqual(['job_id','booking_no','leg','scheduled_at','status','client_name'].sort())
    }finally{await db.exec('reset role')}
  })
  it('rejects inactive or unsupported recipients even for service',async()=>{
    try{
      await db.exec('set role service_role')
      for(const key of ['inactive','client','technician','accounts']) await expect(read(users[key]!)).rejects.toThrow(/Digest access denied/i)
      await expect(read(users.driver!,null)).rejects.toThrow(/Operational date required/i)
    }finally{await db.exec('reset role')}
  })
  it.each(['anon','authenticated'])('denies direct calls from %s',async role=>{
    try{
      await db.exec('set role '+role)
      await expect(read(users.driver!)).rejects.toThrow(/permission denied/i)
    }finally{await db.exec('reset role')}
  })
})
