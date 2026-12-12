import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
test("forum enforces auth, authorship, throttling, hidden posts and moderator boundaries", async () => {
  const pg = new PGlite();
  await pg.exec(
    `create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;`,
  );
  await pg.exec(
    await readFile("supabase/migrations/202612020001_forum.sql", "utf8"),
  );
  await pg.exec(
    await readFile("supabase/migrations/202612020002_support.sql", "utf8"),
  );
  const alice = "10000000-0000-0000-0000-000000000001",
    bob = "10000000-0000-0000-0000-000000000002",
    mod = "10000000-0000-0000-0000-000000000003";
  await pg.query("insert into auth.users(id) values($1),($2),($3)", [
    alice,
    bob,
    mod,
  ]);
  async function as(id, role = "authenticated") {
    await pg.exec("reset role");
    await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
      id || "",
    ]);
    await pg.exec(`set role ${role}`);
  }
  await as(null, "anon");
  assert.equal(
    (await pg.query("select * from public.forum_topics")).rows.length,
    0,
  );
  await assert.rejects(
    pg.query(
      "select public.forum_create_topic('episodes','A topic','A proper topic body',false)",
    ),
    /permission denied/,
  );
  await as(alice);
  await pg.query("select public.forum_set_name('Alice')");
  const topic = (
    await pg.query(
      "select public.forum_create_topic('episodes','The first episode','This is a real test discussion.',true) as id",
    )
  ).rows[0].id;
  await assert.rejects(
    pg.query(
      "select public.forum_create_topic('episodes','Second topic','Too soon for another post.',false)",
    ),
    /wait 30 seconds/,
  );
  await assert.rejects(
    pg.query("update public.forum_members set role='moderator' where id=$1", [
      alice,
    ]),
    /permission denied/,
  );
  await as(bob);
  await pg.query("select public.forum_set_name('Bob')");
  await assert.rejects(
    pg.query("update public.forum_topics set author_id=$1 where id=$2", [
      bob,
      topic,
    ]),
    /permission denied/,
  );
  const reply = (
    await pg.query(
      "select public.forum_create_reply($1,'A genuine reply.') as id",
      [topic],
    )
  ).rows[0].id;
  await assert.rejects(
    pg.query("select public.forum_moderate('topic',$1,'hide')", [topic]),
    /Moderator access required/,
  );
  await pg.query(
    "select public.forum_report('topic',$1,'Please review this discussion.')",
    [topic],
  );
  assert.equal(
    (await pg.query("select * from public.forum_reports")).rows.length,
    0,
  );
  await as(mod);
  await pg.query("select public.forum_set_name('Moderator')");
  await pg.exec("reset role");
  await pg.query(
    "update public.forum_members set role='moderator' where id=$1",
    [mod],
  );
  await as(mod);
  assert.equal(
    (await pg.query("select * from public.forum_reports")).rows.length,
    1,
  );
  await pg.query("select public.forum_moderate('topic',$1,'hide')", [topic]);
  await as(null, "anon");
  assert.equal(
    (await pg.query("select * from public.forum_topics")).rows.length,
    0,
  );
  assert.equal(
    (await pg.query("select * from public.forum_replies")).rows.length,
    0,
  );
  await assert.rejects(
    pg.query("select * from public.fund_payments"),
    /permission denied/,
  );
  await assert.rejects(
    pg.query("select public.fund_public_goal()"),
    /permission denied/,
  );
  await as(mod);
  await pg.query("select public.forum_moderate('topic',$1,'restore')", [topic]);
  await pg.query("select public.forum_moderate('topic',$1,'lock')", [topic]);
  await pg.exec("reset role");
  await pg.query(
    "update public.forum_members set last_post_at=null where id=$1",
    [bob],
  );
  await as(bob);
  await assert.rejects(
    pg.query("select public.forum_create_reply($1,'Another reply.')", [topic]),
    /not open for replies/,
  );
  await as(mod);
  await pg.query("select public.forum_moderate('member',$1,'ban')", [bob]);
  await as(bob);
  await assert.rejects(
    pg.query(
      "select public.forum_create_topic('theories','Banned topic','A sufficiently long body.',false)",
    ),
    /cannot post/,
  );
  await as(alice);
  await assert.rejects(
    pg.query("select public.forum_set_name('Moderator')"),
    /already in use/,
  );
  await pg.close();
});
