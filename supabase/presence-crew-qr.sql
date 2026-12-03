-- CORNERWORK opt-in gym presence and crew QR joins
-- Run after supabase/chat.sql. Safe to run again.

-- ---------------------------------------------------------------------------
-- Opt-in presence
-- ---------------------------------------------------------------------------

create table if not exists public.cw_presence (
  user_id uuid primary key references public.cw_profiles(id) on delete cascade,
  gym text not null check (char_length(gym) between 1 and 60),
  until timestamptz not null,
  updated_at timestamptz not null default now()
);

-- A status comes from the calendar ("Boxing class") or a manual check-in.
-- `gym` stays the place, so older rows and clients keep working unchanged.
alter table public.cw_presence add column if not exists label text
  check (label is null or char_length(label) <= 80);
alter table public.cw_presence add column if not exists kind text not null default 'manual'
  check (kind in ('manual', 'class', 'gym'));
alter table public.cw_presence add column if not exists source text not null default 'manual'
  check (source in ('manual', 'calendar'));

alter table public.cw_presence enable row level security;

-- Drop the old two-argument form first: a new overload with defaults would
-- make every two-argument call ambiguous.
drop function if exists public.cw_set_presence(text, integer);

create or replace function public.cw_set_presence(
  p_gym text default null,
  p_minutes integer default 90,
  p_label text default null,
  p_kind text default 'manual',
  p_source text default 'manual',
  p_until timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_source text;
  v_kind text;
  v_minutes integer;
  v_until timestamptz;
  v_gym text;
  v_label text;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;

  v_source := case when p_source = 'calendar' then 'calendar' else 'manual' end;
  v_kind := case when p_kind in ('class', 'gym') then p_kind else 'manual' end;
  v_minutes := greatest(
    15,
    least(case when v_source = 'calendar' then 300 else 240 end, coalesce(p_minutes, 90))
  );

  select coalesce(nullif(trim(coalesce(p_gym, '')), ''), nullif(trim(gym), ''), 'At the gym')
  into v_gym
  from public.cw_profiles where id = v_uid;
  if v_gym is null then
    v_gym := 'At the gym';
  end if;
  v_label := left(coalesce(nullif(trim(coalesce(p_label, '')), ''), v_gym), 80);

  -- Calendar rows may run to the end of the class, but never beyond five hours.
  v_until := coalesce(p_until, now() + make_interval(mins => v_minutes));
  v_until := least(v_until, now() + interval '300 minutes');
  if v_until <= now() then
    v_until := now() + interval '5 minutes';
  end if;

  insert into public.cw_presence (user_id, gym, until, label, kind, source, updated_at)
  values (v_uid, left(v_gym, 60), v_until, v_label, v_kind, v_source, now())
  on conflict (user_id) do update
    set gym = excluded.gym,
        until = excluded.until,
        label = excluded.label,
        kind = excluded.kind,
        source = excluded.source,
        updated_at = now();

  return jsonb_build_object(
    'status', 'on',
    'until', v_until,
    'label', v_label,
    'kind', v_kind,
    'source', v_source
  );
end;
$$;

create or replace function public.cw_clear_presence()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  delete from public.cw_presence where user_id = auth.uid();
  return jsonb_build_object('status', 'off');
end;
$$;

create or replace function public.cw_get_presence()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_result jsonb;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'userId', p.user_id,
    'gym', p.gym,
    'until', p.until,
    'label', p.label,
    'kind', p.kind,
    'source', p.source
  ) order by p.until), '[]'::jsonb)
  into v_result
  from public.cw_presence p
  where p.until > now()
    and (
      p.user_id = v_uid
      or exists (
        select 1 from public.cw_friendships f
        where f.status = 'accepted'
          and f.pair_key = public.cw_pair_key(v_uid, p.user_id)
      )
    );

  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Crew QR join codes
-- ---------------------------------------------------------------------------

alter table public.cw_crews add column if not exists join_code text;
update public.cw_crews
  set join_code = upper(substr(md5(conversation_id::text), 1, 8))
  where join_code is null;
alter table public.cw_crews alter column join_code set default upper(substr(md5(gen_random_uuid()::text), 1, 8));
alter table public.cw_crews alter column join_code set not null;
create unique index if not exists cw_crews_join_code_idx on public.cw_crews (join_code);

create or replace function public.cw_get_crew_code(p_conversation uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_code text;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  select cr.join_code into v_code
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
  return jsonb_build_object('status', 'ok', 'code', v_code);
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
  where cr.join_code = v_code;
  if v_conversation is null then
    return jsonb_build_object('status', 'not_found');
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

revoke all on function public.cw_set_presence(text, integer, text, text, text, timestamptz) from public, anon;
revoke all on function public.cw_clear_presence() from public, anon;
revoke all on function public.cw_get_presence() from public, anon;
revoke all on function public.cw_get_crew_code(uuid) from public, anon;
revoke all on function public.cw_join_crew_by_code(text) from public, anon;
grant execute on function public.cw_set_presence(text, integer, text, text, text, timestamptz) to authenticated;
grant execute on function public.cw_clear_presence() to authenticated;
grant execute on function public.cw_get_presence() to authenticated;
grant execute on function public.cw_get_crew_code(uuid) to authenticated;
grant execute on function public.cw_join_crew_by_code(text) to authenticated;
