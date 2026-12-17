import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
test('private supporter requests: ownership review, USD threshold, consent, reuse, refunds, episode rollover and persistence',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'draconia-rewards-'));let pg=new PGlite(dir);
 const owner=randomUUID(),alice=randomUUID(),bob=randomUUID();
 const scalar=async(sql,args=[]) => (await pg.query(sql,args)).rows[0].value;
 async function as(id,role='authenticated'){await pg.exec('reset role');await pg.query("select set_config('request.jwt.claim.sub',$1,false)",[id||'']);await pg.exec(`set role ${role}`);}
 try{
 await pg.exec(`create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;`);
 for(const name of ['202612020001_forum','202612020002_support','202612030003_members','202612030004_supporter_rewards','202612040005_creator_branding'])await pg.exec(await readFile(`supabase/migrations/${name}.sql`,'utf8'));
 await pg.query('insert into auth.users values($1),($2),($3)',[owner,alice,bob]);await pg.query('insert into fund_admins values($1)',[owner]);
 await as(alice);await pg.query("select portal_save_profile('TEST Alice','','moon',false,null)");
 await as(bob);await pg.query("select portal_save_profile('TEST Bob','','book',false,null)");
 await as(null,'anon');await assert.rejects(pg.query('select * from perk_requests'),/permission denied/);await assert.rejects(pg.query('select perk_eligible($1)',[randomUUID()]),/permission denied/);
 await as(alice);
 const claim=randomUUID();await assert.rejects(pg.query("select perk_request($1,'TEST-one','','',true)",[claim]),/greeting name/);
 await pg.query("select perk_request($1,'TEST-one','TEST chosen name','TEST pronunciation',true)",[claim]);
 await pg.query("select perk_request($1,'TEST-one','TEST chosen name','TEST pronunciation',true)",[claim]);
 assert.equal(await scalar('select count(*)::int as value from perk_requests'),1);
 assert.equal(await scalar("select count(*)::int as value from portal_badges where badge='patron'"),0);
 await assert.rejects(pg.query("update perk_requests set status='approved'"),/permission denied/);
 await assert.rejects(pg.query("select perk_review($1,'approved','TEST-one',true,null,'')",[claim]),/Owner access/);
 await as(bob);assert.equal(await scalar('select count(*)::int as value from perk_requests'),0);await assert.rejects(pg.query('select perk_withdraw_greeting($1)',[claim]),/unavailable/);
 const second=randomUUID();await pg.query("select perk_request($1,'TEST-one','TEST imposter','',true)",[second]);
 const pay=async(ref,amount='100.00',currency='USD',environment='live')=>{await as(null,'service_role');await pg.query('select fund_record_payment($1,$2,$3,now(),$4,$5)',[environment,randomUUID(),ref,currency,amount]);await pg.exec('reset role');return (await pg.query('select id,goal_id from fund_payments where environment=$1 and transaction_id=$2',[environment,ref])).rows[0];};
 const payment=await pay('TEST-one');await pay('TEST-short','99.99');await pay('TEST-eur','500.00','EUR');await pay('TEST-sandbox','999.00','USD','test');
 await as(owner);
 await assert.rejects(pg.query("select perk_review($1,'approved','TEST-one',false,null,'')",[claim]),/Verify payment ownership/);
 for(const ref of ['TEST-short','TEST-eur','TEST-sandbox','TEST-missing'])await assert.rejects(pg.query("select perk_review($1,'approved',$2,true,null,'')",[claim,ref]),/at least \$100/);
 await pg.query("select perk_review($1,'approved','TEST-one',true,null,'Your chosen name is confirmed for the next episode.')",[claim]);
 await assert.rejects(pg.query("select perk_review($1,'approved','TEST-one',true,null,'')",[second]),/already has/);
 await as(alice);assert.equal(await scalar("select count(*)::int as value from portal_badges where badge='patron'"),1);
 await as(null,'anon');assert.equal(await scalar('select portal_public_profile($1) as value',[alice]),null);
 await as(owner);await pg.query("select fund_start_goal($1,'live','TEST next episode',35000)",[randomUUID()]);
 assert.equal(await scalar('select goal_id as value from perk_requests where id=$1',[claim]),payment.goal_id);
 await as(alice);await pg.query('select perk_withdraw_greeting($1)',[claim]);assert.equal(await scalar("select count(*)::int as value from portal_badges where badge='patron'"),1);
 await as(owner);await assert.rejects(pg.query("select perk_review($1,'delivered','',false,'DrXwW86dpkw','')",[claim]),/public consent/);
 await pg.query("select fund_adjust($1,$2,-1,'TEST partial refund',$3)",[randomUUID(),payment.goal_id,payment.id]);
 await as(alice);assert.equal(await scalar("select count(*)::int as value from portal_badges where badge='patron'"),0);assert.equal(await scalar('select status as value from perk_requests where id=$1',[claim]),'eligibility_lost');
 // A separate real payment can qualify. Delivery requires a valid video and remains auditable after a refund.
 const delivery=randomUUID();await pg.query("select perk_request($1,'TEST-two','TEST greeting','',true)",[delivery]);const p2=await pay('TEST-two','120.00');
 await as(owner);await pg.query("select perk_review($1,'approved','TEST-two',true,null,'Confirmed')",[delivery]);await assert.rejects(pg.query("select perk_review($1,'delivered','',false,'javascript:','')",[delivery]),/YouTube episode ID/);
 await pg.query("select perk_review($1,'delivered','',false,'DrXwW86dpkw','Included in this episode')",[delivery]);
 await as(alice);await assert.rejects(pg.query('select perk_withdraw_greeting($1)',[delivery]),/already in a released/);
 await pg.close();pg=new PGlite(dir);await as(alice);const delivered=(await pg.query('select * from perk_requests where id=$1',[delivery])).rows[0];assert.equal(delivered.status,'delivered');assert.equal(delivered.episode_id,'DrXwW86dpkw');assert.equal(await scalar("select count(*)::int as value from portal_badges where badge='patron'"),1);
 await as(owner);await pg.query("select fund_adjust($1,$2,-2001,'TEST refund after delivery',$3)",[randomUUID(),p2.goal_id,p2.id]);
 await as(alice);assert.equal(await scalar("select count(*)::int as value from portal_badges where badge='patron'"),0);assert.equal(await scalar('select episode_id as value from perk_requests where id=$1',[delivery]),'DrXwW86dpkw');
 await as(null,'service_role');const publicGoal=JSON.stringify(await scalar('select fund_public_goal() as value'));assert(!publicGoal.includes('TEST chosen'));assert(!publicGoal.includes('reference'));assert(!publicGoal.includes('greeting'));
 }finally{await pg.close();await rm(dir,{recursive:true,force:true});}
});
