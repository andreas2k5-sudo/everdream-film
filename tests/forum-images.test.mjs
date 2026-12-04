import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {validateImageFile,imageGallery} from '../src/forum-images.js';

test('image input validation and gallery escaping',()=>{
 for(const type of ['image/jpeg','image/png','image/webp'])assert.doesNotThrow(()=>validateImageFile({type,size:1024}));
 for(const type of ['image/svg+xml','text/html','application/pdf'])assert.throws(()=>validateImageFile({type,size:1024}),/JPG/);
 assert.throws(()=>validateImageFile({type:'image/jpeg',size:11*1024*1024}),/10 MB/);
 const html=imageGallery([{object_path:'a/b.jpg',alt_text:'<script>"',width:100,height:100,position:0}]);
 assert(!html.includes('<script>'));assert(html.includes('&lt;script&gt;'));assert(!html.includes('src="https://'));assert.equal(imageGallery([]),'');
});

test('image uploads enforce ownership, quotas, post visibility, moderation and atomic publication',async()=>{
 const db=new PGlite();
 try{
 await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;
 create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,metadata jsonb,unique(bucket_id,name));alter table storage.objects enable row level security;grant usage on schema storage to anon,authenticated;grant select,insert,delete,update on storage.objects to anon,authenticated;`);
 for(const name of ['202612020001_forum','202612040007_forum_images'])await db.exec(await readFile(`supabase/migrations/${name}.sql`,'utf8'));
 const a='10000000-0000-0000-0000-000000000001',b='10000000-0000-0000-0000-000000000002',mod='10000000-0000-0000-0000-000000000003';
 await db.query('insert into auth.users values($1),($2),($3)',[a,b,mod]);
 async function as(id,role='authenticated'){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id||'']);await db.exec(`set role ${role}`);}
 const scalar=async(sql,args=[])=> (await db.query(sql,args)).rows[0].v;
 async function reserve(n=1){return scalar('select public.forum_reserve_images($1::jsonb) v',[JSON.stringify(Array.from({length:n},()=>({width:800,height:600,size:1024})))]);}
 async function upload(image,actor){await as(actor);await db.query("insert into storage.objects(bucket_id,name,metadata) values('forum-images',$1,'{\"size\":1024,\"mimetype\":\"image/jpeg\"}')",[image.path]);}
 async function resetThrottle(){await db.exec('reset role');await db.query('update public.forum_members set last_post_at=null');}
 await as(null,'anon');await assert.rejects(reserve(),/permission denied/);
 for(const [id,name] of [[a,'Alice'],[b,'Bob'],[mod,'Mod']]){await as(id);await db.query('select public.forum_set_name($1)',[name]);}
 await db.exec('reset role');await db.query("update public.forum_members set role='moderator' where id=$1",[mod]);
 await as(a);await assert.rejects(reserve(4),/up to 3/);
 const [image]=await reserve();
 await as(b);await assert.rejects(upload(image,b),/row-level security/);
 await as(null,'anon');assert.equal(await scalar('select count(*)::int v from public.forum_images'),0);
 await upload(image,a);
 await as(null,'anon');assert.equal(await scalar('select count(*)::int v from storage.objects'),0);
 await as(a);assert.equal(await scalar('select count(*)::int v from storage.objects'),1);
 await assert.rejects(db.query('select public.forum_attach_images(null,null,$1)',[JSON.stringify([{id:image.id}])]),/permission denied/);
 await as(b);await assert.rejects(db.query("select public.forum_create_topic_images('fan-art','Stolen image','Trying to steal an upload',false,null,$1)",[JSON.stringify([{id:image.id}])]),/unavailable/);
 assert.equal(await scalar('select count(*)::int v from public.forum_topics'),0);
 await as(a);
 const topic=await scalar("select public.forum_create_topic_images('fan-art','My first artwork','A painting of the castle.',false,null,$1) v",[JSON.stringify([{id:image.id,alt:'Castle by the lake'}])]);
 await as(null,'anon');assert.equal(await scalar('select count(*)::int v from storage.objects'),1);
 assert.equal(await scalar('select alt_text v from public.forum_images'),'Castle by the lake');
 await as(a);await db.query("delete from storage.objects where name=$1",[image.path]);assert.equal(await scalar('select count(*)::int v from storage.objects'),1,'published objects cannot be removed by regular member');
 await assert.rejects(db.query("insert into storage.objects(bucket_id,name,metadata) values('forum-images',$1,'{}')",[a+'/unreserved.jpg']),/row-level security/);
 await as(b);const [replyImage]=await reserve();await upload(replyImage,b);
 const reply=await scalar('select public.forum_create_reply_images($1,$2,$3) v',[topic,'Here is another angle.',JSON.stringify([{id:replyImage.id,alt:'Another view'}])]);
 await as(mod);await db.query("select public.forum_moderate('reply',$1,'hide')",[reply]);
 await as(null,'anon');assert.equal(await scalar('select count(*)::int v from storage.objects'),1);
 await as(mod);await db.query("select public.forum_moderate('topic',$1,'hide')",[topic]);
 await as(null,'anon');assert.equal(await scalar('select count(*)::int v from storage.objects'),0);
 await as(mod);assert.equal(await scalar('select count(*)::int v from storage.objects'),2);
 await db.query("select public.forum_moderate('topic',$1,'restore')",[topic]);await db.query("select public.forum_moderate('reply',$1,'restore')",[reply]);
 await resetThrottle();await as(a);const [unfinished]=await reserve();
 await assert.rejects(db.query('select public.forum_create_reply_images($1,$2,$3)',[topic,'Not yet uploaded.',JSON.stringify([{id:unfinished.id}])]),/incomplete/);
 assert.equal(await scalar('select count(*)::int v from public.forum_replies'),1,'failed attachment rolls back the reply');
 await upload(unfinished,a);await db.query('select public.forum_discard_images($1)',[[unfinished.id]]);assert.equal(await scalar('select count(*)::int v from public.forum_images where id=$1',[unfinished.id]),1);
 await db.query('delete from storage.objects where name=$1',[unfinished.path]);await db.query('select public.forum_discard_images($1)',[[unfinished.id]]);assert.equal(await scalar('select count(*)::int v from public.forum_images where id=$1',[unfinished.id]),0);
 await as(mod);await db.query("select public.forum_moderate('topic',$1,'lock')",[topic]);await resetThrottle();await as(a);
 await assert.rejects(db.query('select public.forum_create_reply_images($1,$2)',[topic,'Locked thread reply']),/not open/);
 await reserve(3);await reserve(3);await assert.rejects(reserve(),/limit reached/);
 await as(mod);await db.query("select public.forum_moderate('member',$1,'ban')",[a]);await as(a);await assert.rejects(reserve(),/restricted/);
 }finally{await db.close();}
});
