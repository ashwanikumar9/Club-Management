/**
 * A real Postgres for the SQL tests.
 *
 * PGlite is Postgres compiled to WASM, so the migrations run as written rather than against a
 * hand-rolled imitation. What it does not give us is Supabase itself: there is no auth schema and no
 * `auth.jwt()`, so the helpers below stand those in. That is enough to test the policies' logic, and
 * not enough to prove the real instance behaves identically — only a live project can do that.
 */
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const MIGRATIONS = join(process.cwd(), "supabase", "migrations");

/** Minimal stand-ins for the Supabase objects the migrations reference. */
const PRELUDE = `
  -- Supabase ships these roles; the policies grant to them by name.
  do $$ begin
    if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
    if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
    if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
  end $$;

  create schema if not exists auth;
  create schema if not exists private;
  create schema if not exists extensions;

  -- The identity of the "signed in" caller for a test, set with select_identity() below.
  create table if not exists auth.test_identity (email text, phone text);
  insert into auth.test_identity values (null, null);

  create or replace function auth.jwt() returns jsonb
  language sql stable as $$
    select jsonb_strip_nulls(jsonb_build_object('email', email, 'phone', phone))
    from auth.test_identity limit 1
  $$;

  create or replace function auth.uid() returns uuid
  language sql stable as $$ select null::uuid $$;

  create or replace function auth.role() returns text
  language sql stable as $$
    select case when (select email is not null or phone is not null from auth.test_identity limit 1)
      then 'authenticated' else 'anon' end
  $$;

  -- Accounts. Only what the migrations read.
  create table if not exists auth.users (id uuid default gen_random_uuid(), email text, phone text);

  -- Supabase lets both roles use whatever is created in the public schema unless a migration takes it back.
  -- Granting everything afterwards instead, as this once did, undid every "revoke" and hid whether they worked.
  alter default privileges in schema public grant select, insert, update, delete on tables to anon, authenticated;
  alter default privileges in schema public grant execute on functions to anon, authenticated;

  -- The realtime publication the documents migration adds a table to.
  do $$ begin
    if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
      create publication supabase_realtime;
    end if;
  end $$;
`;

export interface TestDb {
  db: PGlite;
  /** Signs the session in as a mobile number or an email, or out when passed null. */
  signIn(identity: string | null): Promise<void>;
  /** Runs something with row level security out of the way, to set up fixtures. */
  asOwner(fn: () => Promise<void>): Promise<void>;
  /** Signs in and returns the id records know this person by, making them on their first visit as the app does. */
  person(identity: string): Promise<string>;
  /** Runs one migration by name, after `freshDb(before)`. */
  migrate(file: string): Promise<void>;
  close(): Promise<void>;
}

/** `before` stops short of a migration, to put old records in place and then run it over them. */
export async function freshDb(before?: string): Promise<TestDb> {
  const db = await PGlite.create();
  await db.exec(PRELUDE);

  const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort();
  const apply = async (file: string) => {
    try {
      await db.exec(readFileSync(join(MIGRATIONS, file), "utf8"));
    } catch (error) {
      throw new Error(`Migration ${file} failed: ${(error as Error).message}`);
    }
  };
  for (const file of files) {
    if (before && file >= before) break;
    await apply(file);
  }

  // Policies only bite for a non-owner role, so the tests run as `authenticated` (or `anon`). A
  // superuser bypasses row level security entirely and would make every policy test pass vacuously.
  await db.exec(`
    grant usage on schema public to anon, authenticated;
    grant usage on schema auth to anon, authenticated;
    grant execute on all functions in schema auth to anon, authenticated;
    grant select on auth.test_identity to anon, authenticated;
  `);

  const t: TestDb = {
    db,
    async signIn(identity) {
      const email = identity && identity.includes("@") ? identity.toLowerCase() : null;
      const phone = identity && !identity.includes("@") ? identity.replace(/^\+/, "") : null;
      await db.exec("reset role");
      await db.query("update auth.test_identity set email = $1, phone = $2", [email, phone]);
      await db.exec(`set role ${identity ? "authenticated" : "anon"}`);
    },
    /** Runs something with row level security out of the way, to set up fixtures. */
    async asOwner(fn) {
      await db.exec("reset role");
      await fn();
    },
    async person(identity) {
      await t.signIn(identity);
      const r = await db.query<{ person: string }>("select person from public.ensure_me()");
      return r.rows[0].person;
    },
    async migrate(file) {
      await db.exec("reset role");
      await apply(file);
    },
    close: () => db.close(),
  };
  return t;
}
