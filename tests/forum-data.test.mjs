import test from 'node:test';
import assert from 'node:assert/strict';
import {createClient} from '@supabase/supabase-js';
import {topicQuery,THREAD_SELECT,REPLY_SELECT,forumError} from '../src/forum-data.js';
test('forum REST requests select the author foreign key despite the new follow relationship',async()=>{
 const requests=[];const db=createClient('https://example.supabase.co','sb_publishable_test',{auth:{persistSession:false},global:{fetch:async(url,options)=>{requests.push({url:new URL(url),headers:new Headers(options.headers)});return new Response('[]',{status:200,headers:{'content-type':'application/json','content-range':'*/0'}});}}});
 await topicQuery(db,{category:'theories',search:'magic_%',author:'10000000-0000-0000-0000-000000000001',sort:'newest',page:2,size:20});
 await db.from('forum_topics').select(THREAD_SELECT).limit(1);
 await db.from('forum_replies').select(REPLY_SELECT).limit(1);
 const q=requests[0].url.searchParams;
 assert.match(q.get('select'),/author:forum_profiles!forum_topics_author_id_fkey\(display_name\)/);
 assert.match(requests[1].url.searchParams.get('select'),/!forum_topics_author_id_fkey/);
 assert.match(requests[2].url.searchParams.get('select'),/!forum_replies_author_id_fkey/);
 assert.equal(q.get('category'),'eq.theories');assert.equal(q.get('title'),'ilike.%magic%');
 assert.equal(q.get('order'),'created_at.desc,id.asc');assert.equal(q.get('offset'),'40');assert.equal(q.get('limit'),'20');
 assert.match(requests[0].headers.get('prefer'),/count=exact/);
});
test('forum errors preserve useful recovery instructions without exposing database internals',()=>{
 assert.match(forumError({message:'Please wait 30 seconds between posts.'}),/Your text is still here/);
 assert.match(forumError({message:'That display name is already in use.'}),/Try another name/);
 assert.doesNotMatch(forumError({message:'PGRST201 secret schema details'}),/PGRST|secret|schema/);
});
