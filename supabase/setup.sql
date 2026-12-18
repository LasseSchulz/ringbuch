-- RINGBUCH: Server-Seite des Geräteabgleichs.
-- Einmal im Supabase-Dashboard unter "SQL Editor" ausführen. Mehrfaches Ausführen ist unschädlich.
--
-- Jeder Datensatz der App liegt als JSON in einer Zeile und gehört genau einem Konto (owner).
-- Row Level Security: ein Konto sieht und ändert nur eigene Zeilen. Ohne Anmeldung gibt es keinen Zugriff.
-- Trainer (sync_members) sehen die Daten des Athleten, der sie eingetragen hat, außer Schlaf und Kurz-Check. Schreiben dürfen sie nur
-- Pläne, Wettkämpfe, Trainernotizen, neue Übungen sowie Techniken und Kugelgewichte. Das prüft sync_push.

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

create table if not exists public.sync_members (
  owner uuid not null references auth.users (id) on delete cascade,
  member uuid not null references auth.users (id) on delete cascade,
  email text not null,
  created_at timestamptz not null default now(),
  primary key (owner, member),
  check (owner <> member)
);
create index if not exists sync_members_member on public.sync_members (member);

alter table public.sync_members enable row level security;
alter table public.sync_accounts enable row level security;
alter table public.sync_records enable row level security;

drop policy if exists own_account on public.sync_accounts;
create policy own_account on public.sync_accounts for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
drop policy if exists own_records on public.sync_records;
create policy own_records on public.sync_records for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));

drop policy if exists read_members on public.sync_members;
create policy read_members on public.sync_members for select to authenticated
  using (owner = (select auth.uid()) or member = (select auth.uid()));
drop policy if exists remove_members on public.sync_members;
create policy remove_members on public.sync_members for delete to authenticated
  using (owner = (select auth.uid()));
drop policy if exists trainer_reads_account on public.sync_accounts;
create policy trainer_reads_account on public.sync_accounts for select to authenticated
  using (exists (select 1 from public.sync_members m where m.owner = sync_accounts.owner and m.member = (select auth.uid())));
drop policy if exists trainer_reads_records on public.sync_records;
create policy trainer_reads_records on public.sync_records for select to authenticated
  using (tbl not in ('checkIns', 'complaints')
    and exists (select 1 from public.sync_members m where m.owner = sync_records.owner and m.member = (select auth.uid())));

revoke all on public.sync_accounts, public.sync_records, public.sync_members from anon, authenticated, public;
revoke all on sequence public.sync_seq from anon, public;
grant select, insert, update, delete on public.sync_accounts, public.sync_records to authenticated;
grant select, delete on public.sync_members to authenticated;
grant usage on sequence public.sync_seq to authenticated;

-- earlier versions without p_owner
drop function if exists public.sync_pull(bigint);
drop function if exists public.sync_push(uuid, jsonb);

-- Everything that changed after p_after, oldest first, at most 1000 rows per call.
create or replace function public.sync_pull(p_after bigint, p_owner uuid default null) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_owner uuid := coalesce(p_owner, v_uid);
  v_epoch uuid;
  v_rows jsonb;
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if v_owner = v_uid then
    insert into public.sync_accounts (owner) values (v_owner) on conflict do nothing;
  elsif not exists (select 1 from public.sync_members where owner = v_owner and member = v_uid) then
    raise exception 'no access' using errcode = '42501';
  end if;
  select epoch into v_epoch from public.sync_accounts where owner = v_owner;
  select coalesce(jsonb_agg(to_jsonb(r) order by r.seq), '[]'::jsonb) into v_rows
  from (
    select tbl, id, data, deleted, ts, schema, seq from public.sync_records
    where owner = v_owner and seq > p_after order by seq limit 1000
  ) r;
  return jsonb_build_object('epoch', v_epoch, 'rows', v_rows);
end $$;

-- Stores changes. Returns the keys that were accepted; a newer version on the server is never overwritten.
-- Runs with the rights of the function owner, so every permission is checked here.
create or replace function public.sync_push(p_epoch uuid, p_items jsonb, p_owner uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_owner uuid := coalesce(p_owner, v_uid);
  v_trainer boolean := v_owner <> v_uid;
  v_keys jsonb;
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  -- one writer per account at a time: seq numbers become visible in order, no device can miss a row
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_owner::text, 0));
  if v_trainer then
    if not exists (select 1 from public.sync_members where owner = v_owner and member = v_uid) then
      raise exception 'no access' using errcode = '42501';
    end if;
    if exists (
      select 1 from jsonb_to_recordset(p_items) as i (tbl text, deleted boolean)
      where not coalesce(i.tbl in ('plans', 'competitions', 'coachNotes') or (i.tbl in ('exercises', 'settings') and not i.deleted), false)
    ) then
      raise exception 'not allowed for trainers' using errcode = '42501';
    end if;
  end if;
  if not exists (select 1 from public.sync_accounts where owner = v_owner and epoch = p_epoch) then
    raise exception 'epoch changed' using errcode = 'P0001';
  end if;
  with saved as (
    insert into public.sync_records as cur (owner, tbl, id, data, deleted, ts, schema, seq)
    select v_owner, i.tbl, i.id,
      case
        when i.deleted then null
        -- of the settings a trainer only changes what a plan needs
        when v_trainer and i.tbl = 'settings' then (
          select r.data || jsonb_build_object('techniques', i.data -> 'techniques', 'shotWeightsG', i.data -> 'shotWeightsG')
          from public.sync_records r where r.owner = v_owner and r.tbl = 'settings' and r.id = i.id)
        else i.data
      end,
      i.deleted, i.ts, i.schema, nextval('public.sync_seq')
    from jsonb_to_recordset(p_items) as i (tbl text, id text, data jsonb, deleted boolean, ts bigint, schema integer)
    on conflict (owner, tbl, id) do update
      set data = excluded.data, deleted = excluded.deleted, ts = excluded.ts, schema = excluded.schema, seq = excluded.seq
      where excluded.ts > cur.ts
    returning cur.tbl, cur.id
  )
  select coalesce(jsonb_agg(saved.tbl || '|' || saved.id), '[]'::jsonb) into v_keys from saved;
  return v_keys;
end $$;

-- Role of the signed-in account: "athlete" is set when the account is the trainer of someone.
create or replace function public.sync_context() returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  return jsonb_build_object(
    -- hidden from trainers by the policy trainer_reads_records; the app sends these tables only if they are listed here
    'private', jsonb_build_array('checkIns', 'complaints'),
    'athlete', (select owner from public.sync_members where member = v_uid order by created_at limit 1),
    'trainers', (select coalesce(jsonb_agg(jsonb_build_object('id', member, 'email', email) order by created_at), '[]'::jsonb)
                 from public.sync_members where owner = v_uid));
end $$;

-- Gives an existing account read access as trainer. Accounts with own training data cannot become trainers.
create or replace function public.sync_add_trainer(p_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_member uuid;
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if exists (select 1 from public.sync_members where member = v_uid) then raise exception 'trainers cannot add trainers' using errcode = '42501'; end if;
  select id into v_member from auth.users where lower(email) = lower(trim(p_email)) limit 1;
  if v_member is null then raise exception 'unknown account' using errcode = 'P0001'; end if;
  if v_member = v_uid then raise exception 'own account' using errcode = 'P0001'; end if;
  if exists (select 1 from public.sync_records where owner = v_member and not deleted) then raise exception 'has own data' using errcode = 'P0001'; end if;
  insert into public.sync_accounts (owner) values (v_uid) on conflict do nothing;
  insert into public.sync_members (owner, member, email) values (v_uid, v_member, lower(trim(p_email))) on conflict do nothing;
end $$;

create or replace function public.sync_remove_trainer(p_member uuid) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  delete from public.sync_members where owner = auth.uid() and member = p_member;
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

revoke all on function public.sync_pull(bigint, uuid), public.sync_push(uuid, jsonb, uuid), public.sync_wipe(), public.sync_context(), public.sync_add_trainer(text), public.sync_remove_trainer(uuid) from public, anon;
grant execute on function public.sync_pull(bigint, uuid), public.sync_push(uuid, jsonb, uuid), public.sync_wipe(), public.sync_context(), public.sync_add_trainer(text), public.sync_remove_trainer(uuid) to authenticated;
