import test from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { onRequest as live } from "../functions/api/kofi.js";
import { onRequest as sandbox } from "../functions/api/kofi-test.js";
import { onRequest as support } from "../functions/api/support.js";
import { onRequest as config } from "../functions/api/admin-config.js";
import { fundingNumbers, signedCents, money } from "../src/funding-model.js";
import { minorUnits, kofiURL } from "../server/fundraising.js";
const env = {
  FUNDRAISER_ENABLED: "true",
  KOFI_LIVE_ENABLED: "true",
  KOFI_TEST_ENABLED: "true",
  KOFI_VERIFICATION_TOKEN: "UNIT-TEST-ONLY-live",
  KOFI_TEST_VERIFICATION_TOKEN: "UNIT-TEST-ONLY-sandbox",
  SUPABASE_URL: "https://test.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "sb_secret_UNIT_TEST_ONLY",
};
const getRequest = () => new Request("https://example.test/api/support");
const event = (overrides) => ({
  verification_token: env.KOFI_VERIFICATION_TOKEN,
  message_id: randomUUID(),
  kofi_transaction_id: randomUUID(),
  timestamp: new Date().toISOString(),
  type: "Donation",
  is_subscription_payment: false,
  is_first_subscription_payment: false,
  amount: "50.00",
  currency: "USD",
  from_name: "TEST PRIVATE DONOR",
  email: "private-donor@example.test",
  message: "TEST PRIVATE MESSAGE",
  ...overrides,
});
function webhook(data, handler = live, config = env) {
  return handler({
    env: config,
    request: new Request("https://example.test/api/kofi", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ data: JSON.stringify(data) }),
    }),
  });
}
test("funding UI arithmetic uses exact cents, keeps overfunding and validates links", () => {
  assert.equal(minorUnits("10.25"), 1025);
  for (const n of ["10.999", "-1", "1e3", "0"])
    assert.equal(minorUnits(n), null);
  assert.equal(signedCents("-0.29"), -29);
  assert.equal(money(50), "$0.50");
  assert.equal(
    fundingNumbers({ raisedMinor: 5000, targetMinor: 35000, currency: "USD" })
      .percent,
    14,
  );
  assert.deepEqual(
    fundingNumbers({ raisedMinor: 40000, targetMinor: 35000, currency: "USD" }),
    { raised: 40000, target: 35000, percent: 114, bar: 100, complete: true },
  );
  assert.equal(kofiURL("https://ko-fi.com.evil.example/name"), null);
  assert.equal(kofiURL("javascript:alert(1)"), null);
  assert.equal(kofiURL(null), null);
});
test("webhook → durable ledger → public meter; auth, duplicates, currencies, refunds and goal rollover", async () => {
  const dir = await mkdtemp(join(tmpdir(), "draconia-funding-test-"));
  let pg = new PGlite(dir);
  const originalFetch = globalThis.fetch;
  let databaseCalls = 0;
  const owner = randomUUID(),
    outsider = randomUUID();
  try {
    await pg.exec(
      `create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;`,
    );
    await pg.exec(
      await readFile("supabase/migrations/202612020002_support.sql", "utf8"),
    );
    await pg.exec(await readFile("supabase/migrations/202612040006_youtube_funding.sql", "utf8"));
    await pg.query("insert into auth.users(id) values($1),($2)", [
      owner,
      outsider,
    ]);
    await pg.query("insert into public.fund_admins(user_id) values($1)", [
      owner,
    ]);
    async function as(id, role = "authenticated") {
      await pg.exec("reset role");
      await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
        id || "",
      ]);
      await pg.exec(`set role ${role}`);
    }
    globalThis.fetch = async (url, options) => {
      databaseCalls++;
      assert.ok(String(url).startsWith(env.SUPABASE_URL + "/rest/v1/rpc/"));
      const name = String(url).split("/").pop();
      const p = JSON.parse(options.body);
      await as(null, "service_role");
      try {
        let row;
        if (name === "fund_record_payment") {
          assert.deepEqual(Object.keys(p).sort(), [
            "p_amount",
            "p_currency",
            "p_environment",
            "p_message",
            "p_paid_at",
            "p_transaction",
          ]);
          row = await pg.query(
            "select public.fund_record_payment($1,$2,$3,$4,$5,$6) as result",
            [
              p.p_environment,
              p.p_message,
              p.p_transaction,
              p.p_paid_at,
              p.p_currency,
              p.p_amount,
            ],
          );
        } else if (name === "fund_public_goal") {
          row = await pg.query("select public.fund_public_goal() as result");
        } else throw Error("Unexpected RPC");
        return Response.json(row.rows[0].result);
      } catch {
        return Response.json({ error: "database error" }, { status: 400 });
      } finally {
        await pg.exec("reset role");
      }
    };
    const publicGoal = async () => {
      const r = await support({
        request: getRequest(),
        env,
        waitUntil: () => {},
      });
      assert.equal(r.status, 200);
      const payload = await r.json();
      assert.deepEqual(Object.keys(payload).sort(), [
        "goal",
        "status",
        "supportUrl",
      ]);
      return payload.goal;
    };
    const initial = await publicGoal();
    assert.equal(initial.raisedMinor, 0);
    assert.equal(initial.targetMinor, 35000);
    const count = databaseCalls;
    assert.equal(
      (await webhook(event({ verification_token: "wrong" }))).status,
      401,
    );
    assert.equal(databaseCalls, count);
    const one = event();
    assert.equal((await webhook(one)).status, 200);
    assert.equal((await publicGoal()).raisedMinor, 5000);
    assert.equal((await (await webhook(one)).json()).disposition, "duplicate");
    assert.equal((await (await webhook({ ...one, type: "Tip" })).json()).disposition, "duplicate");
    assert.equal(
      (await (await webhook({ ...one, message_id: randomUUID() })).json())
        .disposition,
      "duplicate",
    );
    assert.equal((await publicGoal()).raisedMinor, 5000);
    assert.equal((await webhook({ ...one, amount: "500.00" })).status, 503);
    assert.equal((await publicGoal()).raisedMinor, 5000);
    for (const input of [
      { is_subscription_payment: true },
      { type: "Shop Order" },
      { type: "Commission" },
      { type: "Subscription" },
      { type: "Tip", is_subscription_payment: true },
      { is_first_subscription_payment: true },
    ]) {
      assert.match(
        (await (await webhook(event(input))).json()).disposition,
        /ignored/,
      );
    }
    assert.equal(
      (
        await (
          await webhook(event({ currency: "EUR", amount: "10.00" }))
        ).json()
      ).disposition,
      "currency_mismatch",
    );
    assert.equal((await publicGoal()).raisedMinor, 5000);
    for (const input of [
      { amount: "2.999" },
      { amount: "-5" },
      { amount: "1e2" },
      { timestamp: "bad-date" },
      { timestamp: new Date(Date.now() + 3600000).toISOString() },
      { currency: "usd" },
    ])
      assert.equal((await webhook(event(input))).status, 400);
    const testPayment = event({
      verification_token: env.KOFI_TEST_VERIFICATION_TOKEN,
      type: "Tip",
      amount: "999.00",
    });
    assert.equal((await webhook(testPayment, sandbox)).status, 200);
    assert.equal((await publicGoal()).raisedMinor, 5000);
    assert.equal((await webhook(testPayment, live)).status, 401);
    const tooLarge = event({ message: "x".repeat(70000) });
    assert.equal((await webhook(tooLarge)).status, 413);
    // No account or forum moderator can gain owner powers from browser code.
    await as(null, "anon");
    await assert.rejects(
      pg.query("select * from public.fund_payments"),
      /permission denied/,
    );
    await assert.rejects(
      pg.query("select public.fund_public_goal()"),
      /permission denied/,
    );
    await as(outsider);
    assert.equal(
      (await pg.query("select * from public.fund_payments")).rows.length,
      0,
    );
    assert.equal(
      (await pg.query("select public.fund_is_admin() as allowed")).rows[0]
        .allowed,
      false,
    );
    await assert.rejects(
      pg.query("insert into public.fund_admins(user_id) values($1)", [
        outsider,
      ]),
      /permission denied/,
    );
    await assert.rejects(
      pg.query("select public.fund_edit_goal($1,'Unapproved',100)", [
        initial.id,
      ]),
      /Owner access/,
    );
    await assert.rejects(
      pg.query("update public.fund_goals set target_minor=100"),
      /permission denied/,
    );
    await as(owner);
    const correction = randomUUID();
    await pg.query(
      "select public.fund_adjust($1,$2,2000,'TEST external support')",
      [correction, initial.id],
    );
    await pg.query(
      "select public.fund_adjust($1,$2,2000,'TEST external support')",
      [correction, initial.id],
    );
    const payment = (
      await pg.query(
        "select id from public.fund_payments where transaction_id=$1",
        [one.kofi_transaction_id],
      )
    ).rows[0].id;
    const refund = randomUUID();
    await pg.query(
      "select public.fund_adjust($1,$2,-1000,'TEST partial refund',$3)",
      [refund, initial.id, payment],
    );
    await pg.query(
      "select public.fund_adjust($1,$2,-1000,'TEST partial refund',$3)",
      [refund, initial.id, payment],
    );
    await assert.rejects(
      pg.query(
        "select public.fund_adjust($1,$2,-5000,'TEST excess refund',$3)",
        [randomUUID(), initial.id, payment],
      ),
      /Refund exceeds/,
    );
    await assert.rejects(
      pg.query(
        "select public.fund_adjust($1,$2,-99999,'TEST negative total')",
        [randomUUID(), initial.id],
      ),
      /total negative/,
    );
    await pg.query(
      "select public.fund_edit_goal($1,'TEST live episode goal',5000)",
      [initial.id],
    );
    let current = await publicGoal();
    assert.equal(current.raisedMinor, 6000);
    assert.equal(current.targetMinor, 5000);
    assert.equal(current.id, initial.id);
    assert.equal(fundingNumbers(current).complete, true);
    // A new goal archives the previous one atomically, and duplicate submissions are harmless.
    await as(owner);
    const next = randomUUID();
    await pg.query(
      "select public.fund_start_goal($1,'live','TEST next episode',35000)",
      [next],
    );
    await pg.query(
      "select public.fund_start_goal($1,'live','TEST next episode',35000)",
      [next],
    );
    current = await publicGoal();
    assert.equal(current.id, next);
    assert.equal(current.raisedMinor, 0);
    await webhook(event({ amount: "5.00", timestamp: one.timestamp }));
    assert.equal((await publicGoal()).raisedMinor, 0);
    await webhook(event({ amount: "7.25" }));
    assert.equal((await publicGoal()).raisedMinor, 725);
    await as(owner);
    const history = (
      await pg.query("select * from public.fund_admin_goals('live')")
    ).rows;
    assert.equal(history.length, 2);
    assert.equal(
      Number(history.find((g) => g.id === initial.id).raised_minor),
      6500,
    );
    assert.ok(history.find((g) => g.id === initial.id).ends_at);
    const snapshot = JSON.stringify(
      (await pg.query("select * from public.fund_payments")).rows,
    );
    for (const pii of [
      "TEST PRIVATE DONOR",
      "private-donor@example.test",
      "TEST PRIVATE MESSAGE",
      "verification_token",
    ])
      assert.ok(!snapshot.includes(pii));
    // Close and reopen the same on-disk database: sums/history must survive process restart.
    await pg.close();
    pg = new PGlite(dir);
    current = await publicGoal();
    assert.equal(current.id, next);
    assert.equal(current.raisedMinor, 725);
    await as(owner);
    assert.equal(
      (await pg.query("select * from public.fund_admin_goals('live')")).rows
        .length,
      2,
    );
    // A database outage must cause retries; public data must never reset to a fictitious $0.
    globalThis.fetch = async () => {
      throw Error("offline");
    };
    assert.equal((await webhook(event())).status, 503);
    assert.equal((await support({ request: getRequest(), env })).status, 503);
  } finally {
    globalThis.fetch = originalFetch;
    await pg.close();
    await rm(dir, { recursive: true, force: true });
  }
});
test("missing setup stays at the real empty starting state and secrets never leave config", async () => {
  const r = await support({ request: getRequest(), env: {} });
  const data = await r.json();
  assert.equal(data.goal.raisedMinor, 0);
  assert.equal(data.goal.targetMinor, 35000);
  assert.equal(data.supportUrl, null);
  assert.equal((await webhook(event(), live, {})).status, 503);
  assert.deepEqual(
    await config({
      request: getRequest(),
      env: { ...env, SUPABASE_PUBLISHABLE_KEY: env.SUPABASE_SERVICE_ROLE_KEY },
    }).json(),
    { enabled: false },
  );
  assert.equal(
    (await live({ request: new Request("https://example.test/api/kofi"), env }))
      .status,
    405,
  );
});
