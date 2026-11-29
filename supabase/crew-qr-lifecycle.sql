-- CORNERWORK crew QR lifecycle: expiry, rotation and revocation
-- Run after supabase/presence-crew-qr.sql. Safe to run again.

alter table public.cw_crews add column if not exists join_code_active boolean not null default true;
alter table public.cw_crews add column if not exists join_code_expires_at timestamptz;

update public.cw_crews
  set join_code_expires_at = now() + interval '7 days'
  where join_code_expires_at is null;

alter table public.cw_crews alter column join_code_expires_at set default (now() + interval '7 days');
alter table public.cw_crews alter column join_code_expires_at set not null;

create or replace function public.cw_get_crew_code(p_conversation uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_code text;
  v_expires timestamptz;
  v_active boolean;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;

  select cr.join_code, cr.join_code_expires_at, cr.join_code_active
  into v_code, v_expires, v_active
  from public.cw_crews cr
  join public.cw_conversation_members m on m.conversation_id = cr.conversation_id
  where cr.conversation_id = p_conversation
    and m.user_id = v_uid
    and m.role = 'owner'
    and m.status = 'active'
    and m.left_at is null;

  if v_code is null then
    return jsonb_build_object('status', 'not_found');
  end if;
  if not coalesce(v_active, false) or v_expires <= now() then
    return jsonb_build_object('status', 'inactive');
  end if;
  return jsonb_build_object('status', 'ok', 'code', v_code, 'expiresAt', v_expires);
end;
$$;

create or replace function public.cw_rotate_crew_code(p_conversation uuid, p_hours integer default 24)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_hours integer := greatest(1, least(168, coalesce(p_hours, 24)));
  v_code text;
  v_expires timestamptz := now() + make_interval(hours => v_hours);
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  if not exists (
    select 1 from public.cw_conversation_members
    where conversation_id = p_conversation
      and user_id = v_uid
      and role = 'owner'
      and status = 'active'
      and left_at is null
  ) then
    return jsonb_build_object('status', 'not_owner');
  end if;

  loop
    v_code := upper(substr(md5(gen_random_uuid()::text), 1, 8));
    exit when not exists (select 1 from public.cw_crews where join_code = v_code);
  end loop;

  update public.cw_crews
  set join_code = v_code,
      join_code_active = true,
      join_code_expires_at = v_expires
  where conversation_id = p_conversation;

  return jsonb_build_object('status', 'rotated', 'code', v_code, 'expiresAt', v_expires);
end;
$$;

create or replace function public.cw_revoke_crew_code(p_conversation uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  if not exists (
    select 1 from public.cw_conversation_members
    where conversation_id = p_conversation
      and user_id = v_uid
      and role = 'owner'
      and status = 'active'
      and left_at is null
  ) then
    return jsonb_build_object('status', 'not_owner');
  end if;

  update public.cw_crews
  set join_code_active = false,
      join_code_expires_at = now()
  where conversation_id = p_conversation;

  return jsonb_build_object('status', 'revoked');
end;
$$;

create or replace function public.cw_join_crew_by_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(trim(coalesce(p_code, '')));
  v_conversation uuid;
  v_owner uuid;
  v_count integer;
  v_status text;
  v_name text;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  if v_code !~ '^[A-Z0-9]{6,12}$' then
    return jsonb_build_object('status', 'invalid');
  end if;

  select cr.conversation_id into v_conversation
  from public.cw_crews cr
  where cr.join_code = v_code
    and cr.join_code_active = true
    and cr.join_code_expires_at > now();
  if v_conversation is null then
    return jsonb_build_object('status', 'expired');
  end if;

  select user_id into v_owner
  from public.cw_conversation_members
  where conversation_id = v_conversation and role = 'owner' and status = 'active'
  limit 1;
  if v_owner is not null and public.cw_is_blocked(v_uid, v_owner) then
    return jsonb_build_object('status', 'blocked');
  end if;

  select status into v_status
  from public.cw_conversation_members
  where conversation_id = v_conversation and user_id = v_uid;

  if v_status = 'active' then
    return jsonb_build_object('status', 'already_member', 'conversationId', v_conversation);
  end if;

  if v_status is null then
    select count(*) into v_count
    from public.cw_conversation_members
    where conversation_id = v_conversation and status in ('active', 'invited');
    if v_count >= 8 then
      return jsonb_build_object('status', 'full');
    end if;
  end if;

  insert into public.cw_conversation_members
    (conversation_id, user_id, role, status, joined_at, last_read_at)
  values
    (v_conversation, v_uid, 'member', 'active', now(), now())
  on conflict (conversation_id, user_id) do update set
    status = 'active',
    joined_at = now(),
    last_read_at = now(),
    left_at = null;

  select display_name into v_name from public.cw_profiles where id = v_uid;
  perform public.cw_system_message(
    v_conversation,
    v_uid,
    coalesce(v_name, 'A member') || ' joined via the crew QR.'
  );

  return jsonb_build_object('status', 'joined', 'conversationId', v_conversation);
end;
$$;

revoke all on function public.cw_get_crew_code(uuid) from public, anon;
revoke all on function public.cw_rotate_crew_code(uuid, integer) from public, anon;
revoke all on function public.cw_revoke_crew_code(uuid) from public, anon;
revoke all on function public.cw_join_crew_by_code(text) from public, anon;
grant execute on function public.cw_get_crew_code(uuid) to authenticated;
grant execute on function public.cw_rotate_crew_code(uuid, integer) to authenticated;
grant execute on function public.cw_revoke_crew_code(uuid) to authenticated;
grant execute on function public.cw_join_crew_by_code(text) to authenticated;
