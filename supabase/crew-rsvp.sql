-- CORNERWORK crew training board and RSVPs
-- Run after supabase/chat.sql. Safe to run again.

create table if not exists public.cw_crew_events (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.cw_conversations(id) on delete cascade,
  created_by uuid not null references public.cw_profiles(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  starts_at timestamptz not null,
  location text check (location is null or char_length(location) <= 80),
  created_at timestamptz not null default now()
);

create table if not exists public.cw_crew_event_rsvps (
  event_id uuid not null references public.cw_crew_events(id) on delete cascade,
  user_id uuid not null references public.cw_profiles(id) on delete cascade,
  status text not null default 'in' check (status in ('in', 'maybe', 'out')),
  updated_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

create index if not exists cw_crew_events_conversation_idx
  on public.cw_crew_events (conversation_id, starts_at);

alter table public.cw_crew_events enable row level security;
alter table public.cw_crew_event_rsvps enable row level security;

create or replace function public.cw_get_crew_events(p_conversation uuid)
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
  if not public.cw_is_conversation_member(p_conversation, v_uid) then
    return '[]'::jsonb;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', e.id,
    'title', e.title,
    'startsAt', e.starts_at,
    'location', e.location,
    'createdBy', e.created_by,
    'createdByName', coalesce(p.display_name, 'Athlete'),
    'going', (select count(*) from public.cw_crew_event_rsvps r where r.event_id = e.id and r.status = 'in'),
    'maybe', (select count(*) from public.cw_crew_event_rsvps r where r.event_id = e.id and r.status = 'maybe'),
    'out', (select count(*) from public.cw_crew_event_rsvps r where r.event_id = e.id and r.status = 'out'),
    'mine', (select r.status from public.cw_crew_event_rsvps r where r.event_id = e.id and r.user_id = v_uid)
  ) order by e.starts_at), '[]'::jsonb)
  into v_result
  from public.cw_crew_events e
  join public.cw_profiles p on p.id = e.created_by
  where e.conversation_id = p_conversation
    and e.starts_at > now() - interval '1 day';

  return v_result;
end;
$$;

create or replace function public.cw_create_crew_event(
  p_conversation uuid,
  p_title text,
  p_starts_at timestamptz,
  p_location text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_title text := left(trim(coalesce(p_title, '')), 80);
  v_location text := nullif(left(trim(coalesce(p_location, '')), 80), '');
  v_id uuid;
  v_name text;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  if char_length(v_title) < 1 then
    return jsonb_build_object('status', 'invalid_title');
  end if;
  if p_starts_at is null or p_starts_at < now() - interval '1 hour' then
    return jsonb_build_object('status', 'invalid_time');
  end if;
  if not public.cw_is_conversation_member(p_conversation, v_uid) then
    return jsonb_build_object('status', 'not_found');
  end if;

  insert into public.cw_crew_events (conversation_id, created_by, title, starts_at, location)
  values (p_conversation, v_uid, v_title, p_starts_at, v_location)
  returning id into v_id;

  insert into public.cw_crew_event_rsvps (event_id, user_id, status)
  values (v_id, v_uid, 'in');

  select display_name into v_name from public.cw_profiles where id = v_uid;
  perform public.cw_system_message(
    p_conversation,
    v_uid,
    coalesce(v_name, 'A member') || ' added a session: ' || v_title
  );

  return jsonb_build_object('status', 'created', 'id', v_id);
end;
$$;

create or replace function public.cw_set_crew_rsvp(p_event uuid, p_status text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_conversation uuid;
  v_status text := case when p_status in ('in', 'maybe', 'out') then p_status else 'in' end;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;

  select conversation_id into v_conversation
  from public.cw_crew_events
  where id = p_event;
  if v_conversation is null or not public.cw_is_conversation_member(v_conversation, v_uid) then
    return jsonb_build_object('status', 'not_found');
  end if;

  insert into public.cw_crew_event_rsvps (event_id, user_id, status, updated_at)
  values (p_event, v_uid, v_status, now())
  on conflict (event_id, user_id) do update
    set status = excluded.status, updated_at = now();

  return jsonb_build_object('status', 'updated', 'rsvp', v_status);
end;
$$;

revoke all on function public.cw_get_crew_events(uuid) from public, anon;
revoke all on function public.cw_create_crew_event(uuid, text, timestamptz, text) from public, anon;
revoke all on function public.cw_set_crew_rsvp(uuid, text) from public, anon;
grant execute on function public.cw_get_crew_events(uuid) to authenticated;
grant execute on function public.cw_create_crew_event(uuid, text, timestamptz, text) to authenticated;
grant execute on function public.cw_set_crew_rsvp(uuid, text) to authenticated;
