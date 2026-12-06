import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {galleryPage} from '../scripts/gallery-template.mjs';

test('gallery presents upload, exhibition archive, private collage, daily collection and moderation',()=>{
  const [,description,page]=galleryPage();
  assert.match(description,/vote/);
  for(const id of ['gallery-week','gallery-wall','gallery-form','gallery-preview','daily-plates','gallery-review','gallery-dialog'])
    assert(page.includes('id="'+id+'"'));
  assert.match(page,/My collage/);
  assert.match(page,/textarea name="caption"/);
});

test('members and creator editions compete in the same weekly gallery, with private collages, moderation and frozen, tied historical winners',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`create role anon;create role authenticated;create role service_role;
   create schema auth;create table auth.users(id uuid primary key,email text);
   create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
   grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;
   create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
   create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,metadata jsonb,unique(bucket_id,name));alter table storage.objects enable row level security;
   grant usage on schema storage to anon,authenticated;grant select,insert,delete,update on storage.objects to anon,authenticated;`);
  for(const name of ['202612020001_forum','202612020002_support','202612030003_members','202612040007_forum_images','202612040008_achievements','202612060012_gallery'])
    await db.exec(await readFile('supabase/migrations/'+name+'.sql','utf8'));
  const val=async(sql,args=[])=>(await db.query(sql,args)).rows[0].v;
  async function as(id,role='authenticated'){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id||'']);await db.exec('set role '+role);}
  const members={};
  for(const name of ['Alice','Bob','Cleo','Moderator']){
    const id=randomUUID();members[name]=id;
    await db.exec('reset role');await db.query('insert into auth.users values($1,$2)',[id,name+'@example.test']);
    await as(id);await db.query('select public.forum_set_name($1)',[name]);
  }
  const {Alice,Bob,Cleo,Moderator}=members;
  const feed=(w=null,collage=false)=>val('select public.gallery_feed($1,$2) v',[w,collage]);
  const react=(id,act,active)=>val('select public.gallery_react($1,$2,$3) v',[id,act,active]);
  await db.exec('reset role');await db.query("update public.forum_members set role='moderator' where id=$1",[Moderator]);
  const monday=await val("select date_trunc('week',now() at time zone 'UTC')::date::text v");
  const inFuture=await val("select ((now() at time zone 'Europe/Stockholm')::date+1)::text v");
  const plate={day:1,date:monday,image:'assets/chronicle/day-001.webp',title:'A silver key',caption:'A little light on the windowsill.',alt:'A key.'};
  const publishEditions=editions=>val('select public.gallery_publish_plates($1::jsonb) v',[JSON.stringify(editions)]);
  await as(null,'anon');await assert.rejects(publishEditions([plate]),/permission denied/);
  await as(null,'service_role');assert.equal(await publishEditions([plate,{...plate,day:2,date:inFuture,image:'assets/chronicle/day-002.webp'}]),1);
  assert.equal(await publishEditions([plate]),0);
  await as(null,'anon');const edition=(await feed()).rows[0];assert.equal(edition.name,'Beyond Hogwarts');assert.equal(edition.official_day,1);assert.equal(edition.own,false);
  await assert.rejects(feed(null,true),/Sign in/);await assert.rejects(db.exec('select * from public.gallery_likes'),/permission denied/);
  await as(Alice);
  const image=(await val("select public.forum_reserve_images('[{\"width\":100,\"height\":100,\"size\":450}]') v"))[0];
  const publish=()=>val("select public.gallery_publish($1,'My hand-drawn stone tower.','A tower at sunset') v",[image.id]);
  await assert.rejects(publish(),/upload incomplete/);
  await db.query("insert into storage.objects(bucket_id,name,metadata) values('forum-images',$1,'{\"size\":450,\"mimetype\":\"image/jpeg\"}')",[image.path]);
  const picture=await publish();assert.equal(await publish(),picture);
  await assert.rejects(react(picture,'like',true),/another artist/);
  await as(Bob);await react(picture,'like',true);await react(picture,'like',true);await react(edition.id,'save',true);
  assert.equal((await feed(null,true)).rows[0].id,edition.id);
  await as(Cleo);assert.deepEqual((await feed(null,true)).rows,[]);await react(edition.id,'like',true);
  await as(Alice);await react(picture,'save',true);
  await as(null,'service_role');assert.deepEqual(await val('select public.gallery_metrics($1) v',[Alice]),{gallery_posts:1,gallery_likes_received:1,gallery_saved:1,gallery_wins:0});
  await db.exec('reset role');await db.query('insert into public.fund_admins values($1)',[Moderator]);
  await as(Moderator);await assert.rejects(react(edition.id,'like',true),/another artist/);assert.equal((await feed()).rows.find(r=>r.id===edition.id).own,true);
  await as(Bob);await db.query("select public.gallery_report($1,'Please check this picture.')",[edition.id]);
  await assert.rejects(db.query('select public.gallery_review()'),/Moderator access/);
  await as(Moderator);const review=await val('select public.gallery_review() v');assert.equal(review[0].day,1);
  await db.query("select public.gallery_moderate($1,'hide')",[edition.id]);assert.equal((await feed()).rows.length,1);assert.deepEqual(await val('select public.gallery_review() v'),[]);
  await as(Bob);assert.deepEqual((await feed(null,true)).rows,[]);await assert.rejects(react(edition.id,'like',true),/unavailable/);
  await as(Moderator);await db.query("select public.gallery_moderate($1,'restore')",[edition.id]);
  await db.query("select public.gallery_moderate($1,'hide')",[picture]);assert.equal((await feed()).rows.length,1);await db.query("select public.gallery_moderate($1,'restore')",[picture]);
  await db.exec('reset role');
  const previous=await val("select (date_trunc('week',now() at time zone 'UTC')::date-7)::text v");
  await db.query('update public.gallery_entries set week=$1',[previous]);
  await as(null,'anon');const archive=await feed(previous);assert.deepEqual(archive.weeks,[monday,previous]);assert.equal(archive.recap.closed,true);assert.equal(archive.recap.entries,2);assert.equal(archive.recap.likes,2);
  assert.deepEqual(archive.recap.leaders.map(r=>r.name).sort(),['Alice','Beyond Hogwarts']);
  await as(Bob);await assert.rejects(react(picture,'like',false),/closed/);await react(picture,'save',true);assert.equal((await feed(null,true)).rows.length,2);
  await as(null,'service_role');assert.equal((await val('select public.gallery_metrics($1) v',[Alice])).gallery_wins,1);
  await db.exec('reset role');await db.query('delete from auth.users where id=$1',[Bob]);
  await as(null,'anon');assert.equal((await feed(previous)).recap.likes,2);assert.equal((await feed(previous)).recap.leaders.length,2);
 }finally{await db.close();}
});

test('gallery controller renders trusted daily pictures, signs member images and saves and likes both through the same controls',async t=>{
  const [{JSDOM},{build}]=await Promise.all([import('jsdom'),import('esbuild')]);
  const compiled=await build({entryPoints:['src/gallery.js'],bundle:true,format:'iife',write:false,plugins:[{
    name:'gallery-account-fixture',setup(b){
      b.onResolve({filter:/^\.\/account\.js$/},()=>({path:'account-fixture',namespace:'gallery-fixture'}));
      b.onLoad({filter:/.*/,namespace:'gallery-fixture'},()=>({contents:'export const account=window.fixture.account,rpc=window.fixture.rpc,ready=Promise.resolve();'}));
    }
  }]});
  const dom=new JSDOM(galleryPage()[2],{url:'https://draconia.example/gallery',runScripts:'outside-only'});t.after(()=>dom.window.close());
  const w=dom.window,d=w.document,signed=[],calls=[];
  const base={name:'A member',caption:'Exploring the old tower.',alt:'A tower',width:200,height:200,week:'2026-11-30',likes:0,saved:false,liked:false,own:false};
  const items=[{...base,id:'a',path:'author/image.jpg',official_day:null},{...base,id:'b',official_day:1,name:'Beyond Hogwarts',path:'assets/chronicle/day-001.webp',title:'A silver key'}];
  w.fetch=async()=>{calls.push('reconcile');return {ok:true};};
  w.fixture={account:{db:{storage:{from:()=>({createSignedUrls:async paths=>{signed.push(...paths);return {data:paths.map(path=>({path,signedUrl:'https://storage.example/'+path}))};}})}},user:{id:'member'},profile:{display_name:'Reader'}},async rpc(name,args){
    calls.push(name);
    if(name==='gallery_react'){
      const row=items.find(r=>r.id===args.p_topic);
      if(args.p_action==='like'){row.liked=args.p_active;row.likes=args.p_active?1:0;}else row.saved=args.p_active;
      return;
    }
    assert.equal(name,'gallery_feed');
    return {current_week:base.week,week:base.week,weeks:[base.week],rows:args.p_collage?items.filter(i=>i.saved):items,moderator:false,has_more:false,recap:{closed:false,leaders:[],entries:2,likes:0}};
  }};
  w.eval(compiled.outputFiles[0].text);
  const settle=()=>new Promise(resolve=>setTimeout(resolve,10));
  await settle();
  assert.deepEqual(calls.slice(0,2),['reconcile','gallery_feed']);
  assert.deepEqual(signed,['author/image.jpg']);
  assert.equal(d.querySelector('#picture-b img').src,'https://draconia.example/assets/chronicle/day-001.webp');
  assert.match(d.querySelector('#picture-b').textContent,/By Beyond Hogwarts/);
  d.querySelector('#picture-b [data-action="like"]').click();await settle();
  assert.equal(d.querySelector('#picture-b [data-action="like"]').getAttribute('aria-pressed'),'true');
  d.querySelector('#picture-a [data-action="save"]').click();await settle();
  d.querySelector('[data-collection="collage"]').click();await settle();
  assert.equal(d.querySelector('#gallery-wall-title').textContent,'My collage');
  assert.equal(d.querySelectorAll('.gallery-card').length,1);assert(d.querySelector('#picture-a'));
  w.fixture.account.user=null;w.fixture.account.profile=null;d.dispatchEvent(new w.Event('draconia-account'));await settle();
  assert.equal(d.querySelectorAll('.gallery-card').length,0);assert(d.querySelector('#gallery-form').hidden);
});
