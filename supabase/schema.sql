-- =============================================================================
-- Steady — Postgres schema (Supabase)
--
-- NOT YET APPLIED. The Supabase free tier is at its limit of 2 active projects
-- (Mabola Mosque, Tably), so this waits for a decision on where it lands. It is
-- written to be applied as-is, in one transaction, against an empty project.
--
-- THE SHAPE OF THIS, AND WHY
-- --------------------------
-- Steady encrypts a person's habits in the browser, under a key derived from
-- their passcode. The server must never be able to read them. So the sync table
-- here stores the SAME sealed blob the browser writes to localStorage: opaque
-- bytes, an IV, and the KDF parameters needed to re-derive the key on another
-- device. Postgres holds a box it cannot open.
--
-- That means:
--   * A database breach exposes ciphertext, not habits.
--   * An employee with full SQL access still sees nothing.
--   * We cannot reset anyone's passcode, cannot recover anyone's data, and
--     cannot run server-side analytics over habit content. That is the trade,
--     and it is the right way round for a product holding personal routines.
--
-- What IS stored in the clear is deliberately limited to what sync needs:
-- row ids, timestamps, byte sizes, device labels. No names, no habit text, no
-- onboarding answers. The onboarding answers live inside the sealed blob with
-- everything else.
--
-- Every table is protected by row-level security keyed to auth.uid(). There is
-- no policy anywhere that lets one account read another's row.
-- =============================================================================

begin;

-- Supabase ships these, but be explicit so the file stands alone.
create extension if not exists "pgcrypto";

-- =============================================================================
-- 1. Accounts
-- =============================================================================
-- Mirrors auth.users with the handful of fields the app needs. Deliberately
-- thin: anything personal belongs in the sealed vault, not here.

create table public.accounts (
  id            uuid primary key references auth.users (id) on delete cascade,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),

  -- A label the person chose for themselves, shown only back to them. Optional,
  -- and NOT the profile name from signup — that stays sealed.
  handle        text,

  -- Soft delete, so a mistaken tap is recoverable for a window before the
  -- nightly job hard-deletes. Nothing reads a row where this is set.
  deleted_at    timestamptz,

  constraint accounts_handle_len check (handle is null or char_length(handle) between 1 and 40)
);

comment on table public.accounts is
  'One row per signed-in account. Holds no habit data and no personal details.';

-- =============================================================================
-- 2. Vaults — the sealed blob
-- =============================================================================
-- One current vault per account. `payload` is AES-256-GCM ciphertext produced in
-- the browser; the server treats it as bytes and never decrypts it.
--
-- `pass_salt` / `pass_iter` and `rec_salt` / `rec_iter` are the PBKDF2
-- parameters for the two seals over the data key (passcode and recovery code).
-- Salts are not secret — publishing them costs nothing, and another device needs
-- them to derive the same key.

create table public.vaults (
  account_id    uuid primary key references public.accounts (id) on delete cascade,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),

  -- Schema version of the plaintext inside the blob, so a future client knows
  -- whether it can read what it just decrypted.
  data_version  smallint not null default 3,

  payload       bytea not null,
  payload_iv    bytea not null,

  pass_salt     bytea  not null,
  pass_iter     integer not null,
  rec_salt      bytea,
  rec_iter      integer,

  -- Passcode length, so the unlock screen can draw the right number of dots
  -- before anything is decrypted. Reveals nothing useful on its own.
  pin_length    smallint not null default 6,

  -- Bumped by the client on every write. Two devices racing resolve by refusing
  -- the stale write rather than silently overwriting a day of ticks.
  revision      bigint not null default 1,

  constraint vaults_payload_size   check (octet_length(payload) between 1 and 4194304),
  constraint vaults_iv_size        check (octet_length(payload_iv) = 12),
  constraint vaults_pass_salt_size check (octet_length(pass_salt) = 16),
  constraint vaults_rec_salt_size  check (rec_salt is null or octet_length(rec_salt) = 16),
  -- Refuse to persist a weakened KDF, even if a tampered client asks for one.
  constraint vaults_pass_iter_min  check (pass_iter >= 600000),
  constraint vaults_rec_iter_min   check (rec_iter is null or rec_iter >= 210000),
  constraint vaults_pin_length     check (pin_length between 4 and 12),
  constraint vaults_data_version   check (data_version between 1 and 100),
  -- A recovery seal is all-or-nothing.
  constraint vaults_rec_complete   check (num_nulls(rec_salt, rec_iter) in (0, 2))
);

comment on table public.vaults is
  'The client-side-encrypted habit vault. The server cannot read payload.';
comment on column public.vaults.payload is
  'AES-256-GCM ciphertext sealed in the browser. Opaque bytes to Postgres.';

-- =============================================================================
-- 3. Vault history — a short undo window
-- =============================================================================
-- Keeps the last handful of sealed blobs so a bad sync or a corrupted write is
-- recoverable. Still ciphertext; still unreadable here.

create table public.vault_versions (
  id            uuid primary key default gen_random_uuid(),
  account_id    uuid not null references public.accounts (id) on delete cascade,
  created_at    timestamptz not null default now(),
  revision      bigint not null,
  data_version  smallint not null,
  payload       bytea not null,
  payload_iv    bytea not null,
  pass_salt     bytea not null,
  pass_iter     integer not null,
  rec_salt      bytea,
  rec_iter      integer,

  constraint vault_versions_iv_size check (octet_length(payload_iv) = 12),
  constraint vault_versions_size    check (octet_length(payload) between 1 and 4194304),
  unique (account_id, revision)
);

create index vault_versions_recent
  on public.vault_versions (account_id, created_at desc);

-- =============================================================================
-- 4. Devices
-- =============================================================================
-- So a person can see what is signed in and cut one off. The label is typed by
-- the user; treat it as hostile text and cap it.

create table public.devices (
  id            uuid primary key default gen_random_uuid(),
  account_id    uuid not null references public.accounts (id) on delete cascade,
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz not null default now(),
  label         text not null,
  platform      text,
  revoked_at    timestamptz,

  constraint devices_label_len    check (char_length(label) between 1 and 60),
  constraint devices_platform_ok  check (platform is null or platform in ('web', 'android', 'ios', 'desktop'))
);

create index devices_by_account on public.devices (account_id, last_seen_at desc);

-- =============================================================================
-- 5. Security log
-- =============================================================================
-- Append-only. Records that something happened, never what was in it. The
-- client cannot update or delete rows here — only insert and read its own.

create table public.security_events (
  id            bigserial primary key,
  account_id    uuid not null references public.accounts (id) on delete cascade,
  created_at    timestamptz not null default now(),
  kind          text not null,
  -- Coarse only: a country or an ASN at most, never a full address.
  context       jsonb not null default '{}'::jsonb,

  constraint security_events_kind check (kind in (
    'signup', 'unlock', 'unlock_failed', 'recovery_used', 'passcode_changed',
    'device_added', 'device_revoked', 'vault_restored', 'account_deleted'
  )),
  constraint security_events_context_size check (pg_column_size(context) <= 2048)
);

create index security_events_by_account on public.security_events (account_id, created_at desc);

-- =============================================================================
-- 6. updated_at, kept honest in the database
-- =============================================================================
-- A client that forgets to set it, or lies about it, does not get to.

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger accounts_touch
  before update on public.accounts
  for each row execute function public.touch_updated_at();

create trigger vaults_touch
  before update on public.vaults
  for each row execute function public.touch_updated_at();

-- =============================================================================
-- 7. Keep a copy of every sealed blob we replace
-- =============================================================================

create or replace function public.archive_vault()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.vault_versions (
    account_id, revision, data_version, payload, payload_iv,
    pass_salt, pass_iter, rec_salt, rec_iter
  )
  values (
    old.account_id, old.revision, old.data_version, old.payload, old.payload_iv,
    old.pass_salt, old.pass_iter, old.rec_salt, old.rec_iter
  )
  on conflict (account_id, revision) do nothing;

  -- Keep the last 10. Unbounded history on a free tier is how you run out of
  -- disk at 3am.
  delete from public.vault_versions v
  where v.account_id = old.account_id
    and v.id not in (
      select id from public.vault_versions
      where account_id = old.account_id
      order by created_at desc
      limit 10
    );

  return new;
end;
$$;

create trigger vaults_archive
  before update of payload on public.vaults
  for each row
  when (old.payload is distinct from new.payload)
  execute function public.archive_vault();

-- =============================================================================
-- 8. Refuse stale writes
-- =============================================================================
-- Two devices that were both offline will both try to push. The second one in
-- must lose loudly rather than quietly erase the first.

create or replace function public.guard_revision()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.revision <= old.revision then
    raise exception 'stale vault write: incoming revision % is not newer than %',
      new.revision, old.revision
      using errcode = '40001';
  end if;
  return new;
end;
$$;

create trigger vaults_guard_revision
  before update on public.vaults
  for each row execute function public.guard_revision();

-- =============================================================================
-- 9. Create the account row on signup
-- =============================================================================

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.accounts (id) values (new.id)
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- =============================================================================
-- 10. Row-level security
-- =============================================================================
-- Default deny. Every policy below is scoped to auth.uid(), and there is no
-- route from one account to another's rows.

alter table public.accounts        enable row level security;
alter table public.vaults          enable row level security;
alter table public.vault_versions  enable row level security;
alter table public.devices         enable row level security;
alter table public.security_events enable row level security;

-- Belt and braces: these also apply to the table owner.
alter table public.accounts        force row level security;
alter table public.vaults          force row level security;
alter table public.vault_versions  force row level security;
alter table public.devices         force row level security;
alter table public.security_events force row level security;

-- ---- accounts -------------------------------------------------------------
create policy accounts_select_own on public.accounts
  for select to authenticated
  using (id = (select auth.uid()) and deleted_at is null);

create policy accounts_update_own on public.accounts
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- No insert policy: rows arrive only via the signup trigger.
-- No delete policy: deletion goes through delete_my_account() below.

-- ---- vaults ---------------------------------------------------------------
create policy vaults_select_own on public.vaults
  for select to authenticated
  using (account_id = (select auth.uid()));

create policy vaults_insert_own on public.vaults
  for insert to authenticated
  with check (account_id = (select auth.uid()));

create policy vaults_update_own on public.vaults
  for update to authenticated
  using (account_id = (select auth.uid()))
  with check (account_id = (select auth.uid()));

create policy vaults_delete_own on public.vaults
  for delete to authenticated
  using (account_id = (select auth.uid()));

-- ---- vault_versions -------------------------------------------------------
-- Readable so a person can roll back; never writable by hand. Rows appear only
-- through the archive trigger.
create policy vault_versions_select_own on public.vault_versions
  for select to authenticated
  using (account_id = (select auth.uid()));

-- ---- devices --------------------------------------------------------------
create policy devices_select_own on public.devices
  for select to authenticated
  using (account_id = (select auth.uid()));

create policy devices_insert_own on public.devices
  for insert to authenticated
  with check (account_id = (select auth.uid()));

create policy devices_update_own on public.devices
  for update to authenticated
  using (account_id = (select auth.uid()))
  with check (account_id = (select auth.uid()));

create policy devices_delete_own on public.devices
  for delete to authenticated
  using (account_id = (select auth.uid()));

-- ---- security_events ------------------------------------------------------
-- Append-only by design: select and insert, deliberately no update or delete.
create policy security_events_select_own on public.security_events
  for select to authenticated
  using (account_id = (select auth.uid()));

create policy security_events_insert_own on public.security_events
  for insert to authenticated
  with check (account_id = (select auth.uid()));

-- =============================================================================
-- 11. Account deletion
-- =============================================================================
-- One call, everything goes. Runs as definer so it can reach auth.users, but it
-- only ever touches the caller's own id.

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  -- The cascade from auth.users clears accounts and everything under it.
  delete from auth.users where id = uid;
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- =============================================================================
-- 12. Grants
-- =============================================================================
-- RLS decides the rows; these decide the verbs. Anonymous callers get nothing.

revoke all on all tables in schema public from anon, authenticated;

grant select, update                 on public.accounts        to authenticated;
grant select, insert, update, delete on public.vaults          to authenticated;
grant select                         on public.vault_versions  to authenticated;
grant select, insert, update, delete on public.devices         to authenticated;
grant select, insert                 on public.security_events to authenticated;
grant usage, select                  on sequence public.security_events_id_seq to authenticated;

commit;

-- =============================================================================
-- Applying this
-- =============================================================================
--   supabase db push                  -- with the CLI, against a linked project
--   psql "$DATABASE_URL" -f supabase/schema.sql
--
-- Afterwards, verify rather than assume:
--   select tablename, rowsecurity from pg_tables where schemaname = 'public';
--     -> rowsecurity must be true for all five tables
--   select * from pg_policies where schemaname = 'public';
--     -> every policy's qual must mention auth.uid()
--
-- Then sign in as two different accounts and confirm each sees exactly one
-- vault row and zero of the other's. A schema that has not been tested from two
-- accounts has not been tested.
-- =============================================================================
