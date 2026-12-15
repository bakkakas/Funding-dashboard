import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
test("private IPO RLS, non-writable client, exclusive refresh and failed-run preservation", async () => {
  const db = new PGlite();
  const a = "00000000-0000-0000-0000-000000000001",
    b = "00000000-0000-0000-0000-000000000002";
  try {
    await db.exec(
      `create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated;insert into auth.users values('${a}'),('${b}');`,
    );
    await db.exec(
      fs.readFileSync(
        new URL(
          "../supabase/migrations/202612150001_private_ipo.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    await db.exec(
      fs.readFileSync(
        new URL(
          "../supabase/migrations/202612150003_ipo_explicit_update_scope.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    await db.query("insert into ipo_snapshots(user_id,payload) values($1,$2)", [
      a,
      JSON.stringify({ schemaVersion: 1, stocks: [{ code: "123450" }] }),
    ]);
    await db.exec(`set role authenticated;set request.jwt.claim.sub='${a}';`);
    assert.equal(
      (await db.query("select * from ipo_snapshots")).rows.length,
      1,
    );
    await assert.rejects(
      db.query("update ipo_snapshots set payload=null"),
      /permission denied/,
    );
    await assert.rejects(
      db.query("select claim_ipo_refresh()"),
      /permission denied/,
    );
    await db.exec(`set request.jwt.claim.sub='${b}';`);
    assert.equal(
      (await db.query("select * from ipo_snapshots")).rows.length,
      0,
    );
    await db.exec("reset role;set role anon");
    await assert.rejects(
      db.query("select * from ipo_snapshots"),
      /permission denied/,
    );
    await db.exec("reset role;set role service_role");
    const claim = (await db.query("select claim_ipo_refresh() c")).rows[0].c;
    assert.ok(claim);
    assert.equal(
      (await db.query("select claim_ipo_refresh() c")).rows[0].c,
      null,
    );
    assert.equal(
      (await db.query("select finish_ipo_refresh($1,null,null) ok", [a]))
        .rows[0].ok,
      false,
    );
    await db.query("select finish_ipo_refresh($1,null,'provider down')", [
      claim,
    ]);
    await db.exec("reset role");
    let row = (await db.query("select * from ipo_snapshots")).rows[0];
    assert.equal(row.payload.stocks.length, 1);
    assert.equal(row.last_error, "provider down");
    await db.exec("set role service_role");
    const c2 = (await db.query("select claim_ipo_refresh() c")).rows[0].c;
    await assert.rejects(
      db.query("select finish_ipo_refresh($1,$2,null)", [
        c2,
        JSON.stringify({ stocks: [] }),
      ]),
      /Invalid/,
    );
    await db.query("select finish_ipo_refresh($1,$2,null)", [
      c2,
      JSON.stringify({ schemaVersion: 1, stocks: [{ code: "567890" }] }),
    ]);
    await db.exec("reset role");
    row = (await db.query("select * from ipo_snapshots")).rows[0];
    assert.equal(row.payload.stocks[0].code, "567890");
    assert.equal(row.last_error, null);
  } finally {
    await db.close();
  }
});
