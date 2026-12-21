-- COG-AI corpus sync table — idempotent; safe to re-run.
-- Lives in the Supabase project referenced by the app's panel (default vnbtutwwqxqgwklcjhua).
-- Run via the Supabase connector (create_migration / execute_query) once the connector is
-- re-authenticated into the account that owns that project — or paste into the SQL editor.

create table if not exists public.cog_memory (
  id         text primary key,
  kind       text not null default 'fact',
  title      text not null default '',
  source     text not null default '',
  body       text not null default '',
  updated_at timestamptz not null default now()
);

alter table public.cog_memory enable row level security;

-- the browser sync uses the PUBLISHABLE (anon) key; upsert = insert on_conflict=id with merge-duplicates
drop policy if exists "cog_memory anon select" on public.cog_memory;
create policy "cog_memory anon select" on public.cog_memory for select to anon using (true);

drop policy if exists "cog_memory anon insert" on public.cog_memory;
create policy "cog_memory anon insert" on public.cog_memory for insert to anon with check (true);

drop policy if exists "cog_memory anon update" on public.cog_memory;
create policy "cog_memory anon update" on public.cog_memory for update to anon using (true) with check (true);

grant usage on schema public to anon;
grant select, insert, update on public.cog_memory to anon;

-- verification (run after): table + 3 policies must list; column types:
-- select column_name, data_type from information_schema.columns
--   where table_schema = 'public' and table_name = 'cog_memory';
-- select policyname, cmd from pg_policies where tablename = 'cog_memory';
