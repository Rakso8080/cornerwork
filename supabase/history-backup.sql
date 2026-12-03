-- CORNERWORK private training-history backup
-- Run after supabase/social.sql. Safe to run again.
--
-- A copy of the training history this device holds, so a new phone can restore
-- it. The payload is only ever read back by the account that wrote it: the
-- table has no direct policy, and all access goes through the functions below,
-- which derive the user from auth.uid() rather than from anything the browser
-- sends. Photos are not included; they stay on the device.

create table if not exists public.cw_history_backups (
  user_id uuid primary key references public.cw_profiles(id) on delete cascade,
  payload jsonb not null,
  size_bytes integer not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.cw_history_backups enable row level security;

create or replace function public.cw_save_history_backup(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_size integer;
begin
  if v_user is null then
    raise exception 'not signed in';
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'a backup must be an object';
  end if;
  v_size := octet_length(p_payload::text);
  -- The app keeps at most 500 sessions; anything far beyond that is not a
  -- backup this table should store.
  if v_size > 4_000_000 then
    raise exception 'backup too large';
  end if;

  insert into public.cw_history_backups (user_id, payload, size_bytes, updated_at)
  values (v_user, p_payload, v_size, now())
  on conflict (user_id) do update
    set payload = excluded.payload,
        size_bytes = excluded.size_bytes,
        updated_at = now();

  return jsonb_build_object('ok', true, 'size', v_size, 'at', now());
end;
$$;

create or replace function public.cw_get_history_backup()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_row public.cw_history_backups;
begin
  if v_user is null then
    raise exception 'not signed in';
  end if;
  select * into v_row from public.cw_history_backups where user_id = v_user;
  if not found then
    return null;
  end if;
  return jsonb_build_object('payload', v_row.payload, 'at', v_row.updated_at);
end;
$$;

create or replace function public.cw_delete_history_backup()
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'not signed in';
  end if;
  delete from public.cw_history_backups where user_id = v_user;
  return true;
end;
$$;

revoke all on function public.cw_save_history_backup(jsonb) from public;
revoke all on function public.cw_get_history_backup() from public;
revoke all on function public.cw_delete_history_backup() from public;
grant execute on function public.cw_save_history_backup(jsonb) to authenticated;
grant execute on function public.cw_get_history_backup() to authenticated;
grant execute on function public.cw_delete_history_backup() to authenticated;
