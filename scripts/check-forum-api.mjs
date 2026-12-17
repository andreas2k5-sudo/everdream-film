// Read-only smoke test against the configured live PostgREST schema.
// This never creates an account, post, reply or payment and logs no member data.
import assert from 'node:assert/strict';
import {createClient} from '@supabase/supabase-js';
import {topicQuery,THREAD_SELECT,REPLY_SELECT,boards} from '../src/forum-data.js';
const {SUPABASE_URL:url,SUPABASE_PUBLISHABLE_KEY:key}=process.env;
if(!url||!key)throw Error('Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY (public key only).');
const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
for(const board of [{id:'all'},...boards]){
 const {data,error,count}=await topicQuery(db,{category:board.id,size:1});
 assert.equal(error,null,error?.message);assert.ok(Array.isArray(data));assert.equal(typeof count,'number');
 console.log(`PASS topic list + exact count: ${board.id}`);
}
for(const [table,select] of [['forum_topics',THREAD_SELECT],['forum_replies',REPLY_SELECT]]){
 const {data,error}=await db.from(table).select(select).limit(1);
 assert.equal(error,null,error?.message);assert.ok(Array.isArray(data));console.log(`PASS explicit author relation: ${table}`);
}
const {error}=await db.from('forum_members').select('role').limit(1);
assert.ok(error,'Anonymous users must not read member roles.');
console.log('PASS anonymous member-role boundary');
