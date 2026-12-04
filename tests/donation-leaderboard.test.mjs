import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';

test('donation rankings require verified ownership and opt-in; aggregate real USD payments with refunds and month boundaries',async()=>{
 const db=new PGlite();
 const owner=randomUUID(),alice=randomUUID(),bob=randomUUID();
 const val=async(sql,args=[])=>(await db.query(sql,args)).rows[0].v;
 async function as(id,role='authenticated'){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id||'']);await db.exec(`set role ${role}`);}
 const board=(period='all')=>val('select public.donation_leaderboard($1) v',[period]);
 const claim=(ref,id=randomUUID())=>val('select public.donation_claim($1,$2) v',[id,ref]);
 const approve=(id,ref,verified=true)=>db.query("select public.donation_review($1,'approved',$2,$3,'Checked receipt ownership.')",[id,ref,verified]);
 try{
 await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key,email text);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;
 create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,metadata jsonb,unique(bucket_id,name));alter table storage.objects enable row level security;grant usage on schema storage to anon,authenticated;grant select,insert,delete,update on storage.objects to anon,authenticated;`);
 for(const name of ['202612020001_forum','202612020002_support','202612030003_members','202612030004_supporter_rewards','202612040007_forum_images','202612040008_achievements','202612040009_leaderboards'])await db.exec(await readFile(`supabase/migrations/${name}.sql`,'utf8'));
 await db.query('insert into auth.users values($1,$2),($3,$4),($5,$6)',[owner,'owner@example.test',alice,'alice-private@example.test',bob,'bob-private@example.test']);
 await db.query('insert into public.fund_admins values($1)',[owner]);
 await db.exec("update public.fund_goals set starts_at=date_trunc('month',now())-interval '60 days'");
 for(const[id,name]of[[alice,'Alice'],[bob,'Bob']]){await as(id);await db.query('select public.portal_save_profile($1,\'\',\'moon\',false,null)',[name]);}
 const pay=async(ref,amount='5.00',currency='USD',env='live',old=false)=>{
  await as(null,'service_role');await db.query(`select public.fund_record_payment($1,$2,$3,${old?"date_trunc('month',now())-interval '1 day'":"now()"},$4,$5)`,[env,randomUUID(),ref,currency,amount]);
  await db.exec('reset role');return(await db.query('select id,goal_id from public.fund_payments where environment=$1 and transaction_id=$2',[env,ref])).rows[0];
 };
 await pay('A-one');const second=await pay('A-two','10.00');await pay('B-one','15.00');await pay('unclaimed','3.00');await pay('A-old','2.00','USD','live',true);
 await pay('sandbox','999.00','USD','test');await pay('euro','99.00','EUR');
 await as(null,'anon');assert.equal((await board()).amountMinor,3500);assert.equal((await board('month')).amountMinor,3300);assert.equal((await board()).rows.length,0);
 for(const sql of ['select * from public.donation_claims','select * from public.donation_claim_events','select public.donation_net(null)','select public.donation_my_support()','select public.donation_admin_queue()'])await assert.rejects(db.query(sql),/permission denied/);
 await assert.rejects(board('invalid'),/Choose all-time/);
 await as(alice);const a1=await claim('A-one'),a2=await claim('A-two'),old=await claim('A-old');
 assert.equal(await claim('A-one'),a1);assert.equal(await claim('A-one',a1),a1);
 await assert.rejects(claim('different',a1),/conflict/);
 await assert.rejects(approve(a1,'A-one'),/Owner access/);
 await assert.rejects(db.query('select public.donation_admin_queue()'),/Owner access/);
 await assert.rejects(db.query("update public.donation_claims set status='approved'"),/permission denied/);
 await db.query('select public.donation_set_public(true)');assert.equal((await board()).total,0);
 await as(bob);const b1=await claim('B-one'),imposter=await claim('A-one');
 assert.equal((await val('select public.donation_my_support() v')).claims.length,2);
 await assert.rejects(db.query('select public.donation_withdraw($1)',[a1]),/unavailable/);
 await as(owner);await assert.rejects(approve(a1,'A-one',false),/Verify who/);
 for(const ref of ['sandbox','euro','missing'])await assert.rejects(approve(a1,ref),/live USD/);
 await approve(a1,'A-one');await approve(a1,'A-one');await approve(a2,'A-two');await approve(b1,'B-one');
 await assert.rejects(approve(imposter,'A-one'),/already linked/);
 await assert.rejects(approve(a1,'B-one'),/cannot be replaced/);
 const queue=await val('select public.donation_admin_queue() v');assert.equal(queue.find(r=>r.id===a1).email,'alice-private@example.test');
 await as(null,'anon');let b=await board();assert.equal(b.total,1);assert.equal(b.rows[0].name,'Alice');assert.equal(b.rows[0].amountMinor,1500);assert.equal(b.rows[0].id,null);assert.equal(b.listedMinor,1500);
 assert.doesNotMatch(JSON.stringify(b),/private|reference|A-one|payment|@|creator_note|member_id/);
 await as(bob);await db.query('select public.donation_set_public(true)');b=await board();assert.deepEqual(b.rows.map(r=>r.rank),[1,1]);assert.equal(b.my_rank,1);
 await as(alice);const before=(await val('select public.portal_achievement_summary() v')).points;
 await as(owner);await approve(old,'A-old');await db.query("select public.fund_adjust($1,$2,-300,'Partial refund',$3)",[randomUUID(),second.goal_id,second.id]);
 await as(alice);b=await board();assert.equal(b.rows.find(r=>r.self).amountMinor,1400);assert.equal(b.my_rank,2);assert.equal((await board('month')).my_amount,1200);assert.equal((await val('select public.portal_achievement_summary() v')).points,before);
 await db.query('select public.donation_set_public(false)');assert.equal((await board()).rows.some(r=>r.name==='Alice'),false);assert.equal((await val('select public.donation_my_support() v')).amountMinor,1400);
 await as(owner);await db.query("select public.fund_adjust($1,$2,-700,'Remaining refund',$3)",[randomUUID(),second.goal_id,second.id]);
 await as(alice);assert.equal((await val('select public.donation_my_support() v')).claims.find(r=>r.id===a2).amountMinor,0);
 await db.query('select public.donation_set_public(true)');await db.query('select public.donation_withdraw($1)',[a1]);assert.equal((await board()).my_amount,200);
 await as(owner);await assert.rejects(approve(a1,'A-one'),/unavailable/);
 await db.query("select public.donation_review($1,'declined','',false,'Unable to verify ownership.')",[old]);
 await as(alice);assert.equal((await board()).my_rank,null);
 await db.exec('reset role');await db.query('update public.forum_members set banned=true where id=$1',[bob]);
 await as(null,'anon');assert.equal((await board()).total,0);assert.equal((await board()).amountMinor,2500);
 await as(bob);await assert.rejects(claim('extra'),/restricted/);
 // Deleting an account removes its claims but preserves the payment ledger.
 await db.exec('reset role');await db.query('delete from auth.users where id=$1',[alice]);assert.equal((await db.query('select * from public.donation_claims where member_id=$1',[alice])).rows.length,0);
 await as(null,'anon');assert.equal((await board()).amountMinor,2500);
 // A later Patron review cannot assign an already linked donation to someone else.
 await db.exec('reset role');await db.query('insert into auth.users values($1,$2)',[alice,'alice-private@example.test']);await db.query('update public.forum_members set banned=false where id=$1',[bob]);
 await as(alice);await db.query("select public.portal_save_profile('Alice','','moon',false,null)");await pay('patron-linked','100.00');
 await as(alice);const patronDonation=await claim('patron-linked');await as(owner);await approve(patronDonation,'patron-linked');
 await as(bob);const patronClaim=randomUUID();await db.query("select public.perk_request($1,'patron-linked','','',false)",[patronClaim]);
 await as(owner);await assert.rejects(db.query("select public.perk_review($1,'approved','patron-linked',true,null,'Checked')",[patronClaim]),/already linked to another member/);
 }finally{await db.close();}
});
