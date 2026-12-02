import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("the SQL Editor Discover upgrade preserves an existing agency and prospect", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create table auth.users(id uuid primary key,email text);
      create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;
      create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);`);
    for (const file of readdirSync("supabase/migrations")
      .filter((name) => name.startsWith("20261201"))
      .sort())
      await db.exec(readFileSync("supabase/migrations/" + file, "utf8"));
    const user = randomUUID();
    await db.query(
      "insert into auth.users values ($1,'existing@example.test')",
      [user],
    );
    await db.query(
      'select public.add_prospect(id,\'{"name":"Existing client","url":"https://existing.example"}\') from public.workspaces where owner_id=$1',
      [user],
    );
    const state =
      "select p.id,p.name,w.owner_id from public.prospects p join public.workspaces w on p.workspace_id=w.id";
    const before = (await db.query(state)).rows;
    assert.equal(before.length, 1);
    await db.exec(readFileSync("supabase/upgrade-discover.sql", "utf8"));
    assert.deepEqual((await db.query(state)).rows, before);
    const tables = await db.query(
      "select tablename from pg_tables where schemaname='public' and tablename like 'discovery_%' and rowsecurity",
    );
    assert.equal(tables.rows.length, 5);
  } finally {
    await db.close();
  }
});
