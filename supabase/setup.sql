-- RINGBUCH: Server-Seite des Geräteabgleichs.
-- Einmal im Supabase-Dashboard unter "SQL Editor" ausführen. Mehrfaches Ausführen ist unschädlich.
--
-- Jeder Datensatz der App liegt als JSON in einer Zeile und gehört genau einem Konto (owner).
-- Row Level Security: ein Konto sieht und ändert nur eigene Zeilen. Ohne Anmeldung gibt es keinen Zugriff.

create sequence if not exists public.sync_seq;

create table if not exists public.sync_accounts (
  owner uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  -- changes when the cloud copy is wiped, so other devices stop instead of uploading everything again
  epoch uuid not null default gen_random_uuid()
);

create table if not exists public.sync_records (
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  tbl text not null check (tbl ~ '^[A-Za-z]{1,40}$'),
  id text not null check (length(id) between 1 and 100),
  data jsonb check (data is null or length(data::text) < 1000000),
  deleted boolean not null default false,
  -- time of the change on the device (ms), the later change wins
  ts bigint not null,
  -- schema version of the app that wrote the row
  schema integer not null,
  -- server order, devices fetch everything after the last number they have seen
  seq bigint not null,
  primary key (owner, tbl, id),
  check (deleted = (data is null))
);
create index if not exists sync_records_owner_seq on public.sync_records (owner, seq);

alter table public.sync_accounts enable row level security;
alter table public.sync_records enable row level security;

drop policy if exists own_account on public.sync_accounts;
create policy own_account on public.sync_accounts for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
drop policy if exists own_records on public.sync_records;
create policy own_records on public.sync_records for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));

revoke all on public.sync_accounts, public.sync_records from anon, public;
revoke all on sequence public.sync_seq from anon, public;
grant select, insert, update, delete on public.sync_accounts, public.sync_records to authenticated;
grant usage on sequence public.sync_seq to authenticated;

-- Everything that changed after p_after, oldest first, at most 1000 rows per call.
create or replace function public.sync_pull(p_after bigint) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
  v_epoch uuid;
  v_rows jsonb;
begin
  if v_owner is null then raise exception 'not signed in' using errcode = '42501'; end if;
  insert into public.sync_accounts (owner) values (v_owner) on conflict do nothing;
  select epoch into v_epoch from public.sync_accounts where owner = v_owner;
  select coalesce(jsonb_agg(to_jsonb(r) order by r.seq), '[]'::jsonb) into v_rows
  from (
    select tbl, id, data, deleted, ts, schema, seq from public.sync_records
    where owner = v_owner and seq > p_after order by seq limit 1000
  ) r;
  return jsonb_build_object('epoch', v_epoch, 'rows', v_rows);
end $$;

-- Stores changes. Returns the keys that were accepted; a newer version on the server is never overwritten.
create or replace function public.sync_push(p_epoch uuid, p_items jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
  v_keys jsonb;
begin
  if v_owner is null then raise exception 'not signed in' using errcode = '42501'; end if;
  -- one writer per account at a time: seq numbers become visible in order, no device can miss a row
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_owner::text, 0));
  if not exists (select 1 from public.sync_accounts where owner = v_owner and epoch = p_epoch) then
    raise exception 'epoch changed' using errcode = 'P0001';
  end if;
  with saved as (
    insert into public.sync_records as cur (owner, tbl, id, data, deleted, ts, schema, seq)
    select v_owner, i.tbl, i.id, case when i.deleted then null else i.data end, i.deleted, i.ts, i.schema, nextval('public.sync_seq')
    from jsonb_to_recordset(p_items) as i (tbl text, id text, data jsonb, deleted boolean, ts bigint, schema integer)
    on conflict (owner, tbl, id) do update
      set data = excluded.data, deleted = excluded.deleted, ts = excluded.ts, schema = excluded.schema, seq = excluded.seq
      where excluded.ts > cur.ts
    returning cur.tbl, cur.id
  )
  select coalesce(jsonb_agg(saved.tbl || '|' || saved.id), '[]'::jsonb) into v_keys from saved;
  return v_keys;
end $$;

-- Deletes the complete cloud copy of the signed-in account.
create or replace function public.sync_wipe() returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
begin
  if v_owner is null then raise exception 'not signed in' using errcode = '42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_owner::text, 0));
  delete from public.sync_records where owner = v_owner;
  update public.sync_accounts set epoch = gen_random_uuid() where owner = v_owner;
end $$;

revoke all on function public.sync_pull(bigint), public.sync_push(uuid, jsonb), public.sync_wipe() from public, anon;
grant execute on function public.sync_pull(bigint), public.sync_push(uuid, jsonb), public.sync_wipe() to authenticated;
