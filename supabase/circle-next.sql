-- CORNERWORK next Circle features
-- Weekly pact + nudge, coach plan check-ins, owner report review,
-- private message search, and self-serve Circle data deletion.
-- Run after supabase/chat.sql and supabase/crew-training-loop.sql.
-- Safe to run again: tables and indexes are guarded and functions are replaced.

-- ---------------------------------------------------------------------------
-- 1. Weekly pact
-- A single weekly target per conversation. Progress is a neutral aggregate:
-- how many active members already trained the target number of days.
-- ---------------------------------------------------------------------------

create table if not exists public.cw_pacts (
  conversation_id uuid primary key references public.cw_conversations(id) on delete cascade,
  target_days integer not null check (target_days between 1 and 7),
  note text check (note is null or char_length(note) <= 80),
  created_by uuid not null references public.cw_profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.cw_pacts enable row level security;

create or replace function public.cw_get_pact(p_conversation uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_pact public.cw_pacts;
  v_members integer := 0;
  v_on_track integer := 0;
  v_name text;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  if not public.cw_is_conversation_member(p_conversation, v_uid) then
    return jsonb_build_object('status', 'not_found');
  end if;

  select * into v_pact from public.cw_pacts where conversation_id = p_conversation;
  if not found then
    return jsonb_build_object(
      'status', 'none',
      'weekStart', (date_trunc('week', now()))::date
    );
  end if;

  select count(*),
         count(*) filter (where coalesce(p.week_days, 0) >= v_pact.target_days)
    into v_members, v_on_track
  from public.cw_conversation_members m
  join public.cw_profiles p on p.id = m.user_id
  where m.conversation_id = p_conversation
    and m.status = 'active'
    and m.left_at is null;

  select display_name into v_name from public.cw_profiles where id = v_pact.created_by;

  return jsonb_build_object(
    'status', 'ok',
    'weekStart', (date_trunc('week', now()))::date,
    'targetDays', v_pact.target_days,
    'note', v_pact.note,
    'createdByName', coalesce(v_name, 'Athlete'),
    'members', coalesce(v_members, 0),
    'onTrack', coalesce(v_on_track, 0),
    'updatedAt', v_pact.updated_at
  );
end;
$$;

create or replace function public.cw_set_pact(
  p_conversation uuid,
  p_target_days integer,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_target integer := greatest(1, least(coalesce(p_target_days, 3), 7));
  v_note text := nullif(left(trim(coalesce(p_note, '')), 80), '');
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  if not public.cw_is_conversation_member(p_conversation, v_uid) then
    return jsonb_build_object('status', 'not_found');
  end if;

  insert into public.cw_pacts (conversation_id, target_days, note, created_by, updated_at)
  values (p_conversation, v_target, v_note, v_uid, now())
  on conflict (conversation_id) do update set
    target_days = excluded.target_days,
    note = excluded.note,
    created_by = excluded.created_by,
    updated_at = now();

  return jsonb_build_object('status', 'saved', 'targetDays', v_target);
end;
$$;

create or replace function public.cw_clear_pact(p_conversation uuid)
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
  if not public.cw_is_conversation_member(p_conversation, v_uid) then
    return jsonb_build_object('status', 'not_found');
  end if;
  delete from public.cw_pacts where conversation_id = p_conversation;
  return jsonb_build_object('status', case when found then 'cleared' else 'none' end);
end;
$$;

-- One nudge per person per conversation per 30 minutes. Muted members are skipped.
create or replace function public.cw_send_nudge(p_conversation uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_member uuid;
  v_muted boolean;
  v_sent integer := 0;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  if not public.cw_is_conversation_member(p_conversation, v_uid) then
    return jsonb_build_object('status', 'not_found');
  end if;
  if exists (
    select 1 from public.cw_notifications
    where actor_id = v_uid
      and type = 'nudge'
      and conversation_id = p_conversation
      and created_at > now() - interval '30 minutes'
  ) then
    return jsonb_build_object('status', 'throttled');
  end if;

  for v_member, v_muted in
    select user_id, muted from public.cw_conversation_members
    where conversation_id = p_conversation
      and user_id <> v_uid
      and status = 'active'
      and left_at is null
  loop
    continue when v_muted;
    insert into public.cw_notifications (user_id, actor_id, type, conversation_id)
    values (v_member, v_uid, 'nudge', p_conversation);
    v_sent := v_sent + 1;
  end loop;

  return jsonb_build_object('status', case when v_sent > 0 then 'sent' else 'nobody' end, 'sent', v_sent);
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Coach plan check-ins
-- Members mark the current week's plan as done. Only an aggregate is shown.
-- ---------------------------------------------------------------------------

create table if not exists public.cw_plan_checks (
  conversation_id uuid not null references public.cw_conversations(id) on delete cascade,
  user_id uuid not null references public.cw_profiles(id) on delete cascade,
  week_start date not null,
  done_at timestamptz not null default now(),
  primary key (conversation_id, user_id, week_start)
);

create index if not exists cw_plan_checks_week_idx
  on public.cw_plan_checks (conversation_id, week_start desc);

alter table public.cw_plan_checks enable row level security;

create or replace function public.cw_set_plan_done(p_conversation uuid, p_done boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_week date := (date_trunc('week', now()))::date;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  if not public.cw_is_conversation_member(p_conversation, v_uid) then
    return jsonb_build_object('status', 'not_found');
  end if;

  if coalesce(p_done, false) then
    insert into public.cw_plan_checks (conversation_id, user_id, week_start, done_at)
    values (p_conversation, v_uid, v_week, now())
    on conflict (conversation_id, user_id, week_start) do update set done_at = now();
    return jsonb_build_object('status', 'done', 'weekStart', v_week);
  end if;

  delete from public.cw_plan_checks
  where conversation_id = p_conversation and user_id = v_uid and week_start = v_week;
  return jsonb_build_object('status', 'cleared', 'weekStart', v_week);
end;
$$;

create or replace function public.cw_get_plan_tally(p_conversation uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_week date := (date_trunc('week', now()))::date;
  v_members integer := 0;
  v_done integer := 0;
  v_mine boolean := false;
  v_has_plan boolean := false;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  if not public.cw_is_conversation_member(p_conversation, v_uid) then
    return jsonb_build_object('status', 'not_found');
  end if;

  select count(*) into v_members
  from public.cw_conversation_members
  where conversation_id = p_conversation and status = 'active' and left_at is null;

  select count(*) into v_done
  from public.cw_plan_checks
  where conversation_id = p_conversation and week_start = v_week;

  select exists (
    select 1 from public.cw_plan_checks
    where conversation_id = p_conversation and week_start = v_week and user_id = v_uid
  ) into v_mine;

  select exists (
    select 1 from public.cw_crew_plans
    where conversation_id = p_conversation and week_start = v_week
  ) into v_has_plan;

  return jsonb_build_object(
    'status', 'ok',
    'weekStart', v_week,
    'done', v_done,
    'members', v_members,
    'mine', coalesce(v_mine, false),
    'hasPlan', coalesce(v_has_plan, false)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Owner report review
-- The first device to claim reviewer access becomes the reviewer. Reports stay
-- readable only by that account, and matched profile names are shown.
-- ---------------------------------------------------------------------------

create table if not exists public.cw_app_config (
  key text primary key,
  value text,
  updated_at timestamptz not null default now()
);

alter table public.cw_app_config enable row level security;

create or replace function public.cw_owner_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select nullif((select value from public.cw_app_config where key = 'owner_id'), '')::uuid;
$$;

create or replace function public.cw_claim_owner()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_owner uuid;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  select public.cw_owner_id() into v_owner;
  if v_owner is not null then
    return jsonb_build_object('status', case when v_owner = v_uid then 'already' else 'taken' end);
  end if;
  insert into public.cw_app_config (key, value, updated_at)
  values ('owner_id', v_uid::text, now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
  return jsonb_build_object('status', 'claimed');
end;
$$;

create or replace function public.cw_get_reports()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_owner uuid := public.cw_owner_id();
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  if v_owner is null then
    return jsonb_build_object('status', 'unclaimed');
  end if;
  if v_owner <> v_uid then
    return jsonb_build_object('status', 'not_owner');
  end if;

  return jsonb_build_object(
    'status', 'ok',
    'reports', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id,
        'reporterName', coalesce(rp.display_name, 'Athlete'),
        'targetName', coalesce(tp.display_name, 'Athlete'),
        'reason', r.reason,
        'details', r.details,
        'messageId', r.context->>'messageId',
        'status', r.status,
        'createdAt', r.created_at
      ) order by r.created_at desc)
      from (
        select * from public.cw_reports
        where status = 'open'
        order by created_at desc
        limit 30
      ) r
      left join public.cw_profiles rp on rp.id = r.reporter
      left join public.cw_profiles tp on tp.id = r.target
    ), '[]'::jsonb)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Private message search
-- Searches only conversations the caller is an active member of.
-- ---------------------------------------------------------------------------

create or replace function public.cw_search_messages(p_query text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_query text := left(trim(coalesce(p_query, '')), 60);
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  if char_length(v_query) < 2 then
    return jsonb_build_object('status', 'short', 'messages', '[]'::jsonb);
  end if;

  return jsonb_build_object(
    'status', 'ok',
    'messages', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', msg.id,
        'conversationId', msg.conversation_id,
        'senderName', coalesce(sp.display_name, 'Athlete'),
        'body', msg.body,
        'createdAt', msg.created_at
      ) order by msg.created_at desc)
      from (
        select m.* from public.cw_messages m
        join public.cw_conversation_members me
          on me.conversation_id = m.conversation_id
         and me.user_id = v_uid
         and me.status = 'active'
         and me.left_at is null
        where m.deleted_at is null
          and m.kind <> 'system'
          and m.body ilike '%' || v_query || '%'
          and m.created_at >= coalesce(me.joined_at, m.created_at)
        order by m.created_at desc
        limit 30
      ) msg
      left join public.cw_profiles sp on sp.id = msg.sender_id
    ), '[]'::jsonb)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Delete my Circle data
-- Crews with other members are handed to the longest-standing member first, so
-- deleting your own data does not delete someone else's crew.
-- ---------------------------------------------------------------------------

create or replace function public.cw_delete_my_data()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_crew record;
  v_transferred integer := 0;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;

  -- Direct chats go with the person; crews stay with the remaining members.
  delete from public.cw_conversations c
  where c.kind = 'direct'
    and exists (
      select 1 from public.cw_conversation_members m
      where m.conversation_id = c.id and m.user_id = v_uid
    );

  for v_crew in
    select c.id,
           (
             select m.user_id from public.cw_conversation_members m
             where m.conversation_id = c.id
               and m.user_id <> v_uid
               and m.status = 'active'
               and m.left_at is null
             order by m.joined_at nulls last, m.user_id
             limit 1
           ) as heir
    from public.cw_conversations c
    where c.kind = 'crew' and c.created_by = v_uid
  loop
    continue when v_crew.heir is null;
    update public.cw_conversations set created_by = v_crew.heir where id = v_crew.id;
    update public.cw_conversation_members
      set role = 'owner'
      where conversation_id = v_crew.id and user_id = v_crew.heir;
    v_transferred := v_transferred + 1;
  end loop;

  delete from public.cw_profiles where id = v_uid;

  return jsonb_build_object('status', 'deleted', 'transferred', v_transferred);
end;
$$;

-- ---------------------------------------------------------------------------
-- Permissions
-- ---------------------------------------------------------------------------

revoke all on function public.cw_get_pact(uuid) from public, anon;
revoke all on function public.cw_set_pact(uuid, integer, text) from public, anon;
revoke all on function public.cw_clear_pact(uuid) from public, anon;
revoke all on function public.cw_send_nudge(uuid) from public, anon;
revoke all on function public.cw_set_plan_done(uuid, boolean) from public, anon;
revoke all on function public.cw_get_plan_tally(uuid) from public, anon;
revoke all on function public.cw_get_reports() from public, anon;
revoke all on function public.cw_claim_owner() from public, anon;
revoke all on function public.cw_search_messages(text) from public, anon;
revoke all on function public.cw_delete_my_data() from public, anon;

grant execute on function public.cw_get_pact(uuid) to authenticated;
grant execute on function public.cw_set_pact(uuid, integer, text) to authenticated;
grant execute on function public.cw_clear_pact(uuid) to authenticated;
grant execute on function public.cw_send_nudge(uuid) to authenticated;
grant execute on function public.cw_set_plan_done(uuid, boolean) to authenticated;
grant execute on function public.cw_get_plan_tally(uuid) to authenticated;
grant execute on function public.cw_get_reports() to authenticated;
grant execute on function public.cw_claim_owner() to authenticated;
grant execute on function public.cw_search_messages(text) to authenticated;
grant execute on function public.cw_delete_my_data() to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Recurring crew sessions
-- A single session can be repeated weekly for up to four weeks.
-- ---------------------------------------------------------------------------

alter table public.cw_crew_events add column if not exists series_id uuid;
alter table public.cw_crew_events add column if not exists repeat_weekly boolean not null default false;

create table if not exists public.cw_crew_event_checkins (
  event_id uuid not null references public.cw_crew_events(id) on delete cascade,
  user_id uuid not null references public.cw_profiles(id) on delete cascade,
  went boolean not null default true,
  note text check (note is null or char_length(note) <= 120),
  updated_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

alter table public.cw_crew_event_checkins enable row level security;

drop function if exists public.cw_create_crew_event(uuid, text, timestamptz, text);

create or replace function public.cw_create_crew_event(
  p_conversation uuid,
  p_title text,
  p_starts_at timestamptz,
  p_location text default null,
  p_repeat_weeks integer default 0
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
  v_weeks integer := greatest(0, least(coalesce(p_repeat_weeks, 0), 4));
  v_series uuid;
  v_first uuid;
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

  if v_weeks > 0 then
    v_series := gen_random_uuid();
  end if;

  for i in 0..v_weeks loop
    insert into public.cw_crew_events (conversation_id, created_by, title, starts_at, location, series_id, repeat_weekly)
    values (
      p_conversation,
      v_uid,
      v_title,
      p_starts_at + make_interval(weeks => i),
      v_location,
      v_series,
      v_weeks > 0
    )
    returning id into v_id;

    insert into public.cw_crew_event_rsvps (event_id, user_id, status)
    values (v_id, v_uid, 'in');

    if v_first is null then
      v_first := v_id;
    end if;
  end loop;

  select display_name into v_name from public.cw_profiles where id = v_uid;
  perform public.cw_system_message(
    p_conversation,
    v_uid,
    coalesce(v_name, 'A member') || ' added a session: ' || v_title
      || case when v_weeks > 0 then ' (weekly for ' || (v_weeks + 1) || ' weeks)' else '' end
  );

  return jsonb_build_object('status', 'created', 'id', v_first, 'count', v_weeks + 1);
end;
$$;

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
    'seriesId', e.series_id,
    'repeatWeekly', e.repeat_weekly,
    'going', (select count(*) from public.cw_crew_event_rsvps r where r.event_id = e.id and r.status = 'in'),
    'maybe', (select count(*) from public.cw_crew_event_rsvps r where r.event_id = e.id and r.status = 'maybe'),
    'out', (select count(*) from public.cw_crew_event_rsvps r where r.event_id = e.id and r.status = 'out'),
    'mine', (select r.status from public.cw_crew_event_rsvps r where r.event_id = e.id and r.user_id = v_uid),
    'went', (select count(*) from public.cw_crew_event_checkins c where c.event_id = e.id and c.went),
    'skipped', (select count(*) from public.cw_crew_event_checkins c where c.event_id = e.id and not c.went),
    'myCheck', (select c.went from public.cw_crew_event_checkins c where c.event_id = e.id and c.user_id = v_uid),
    'notes', coalesce((
      select jsonb_agg(jsonb_build_object('name', coalesce(cp.display_name, 'Athlete'), 'note', c.note) order by c.updated_at desc)
      from (
        select * from public.cw_crew_event_checkins
        where event_id = e.id and note is not null
        order by updated_at desc
        limit 4
      ) c
      join public.cw_profiles cp on cp.id = c.user_id
    ), '[]'::jsonb)
  ) order by e.starts_at), '[]'::jsonb)
  into v_result
  from public.cw_crew_events e
  join public.cw_profiles p on p.id = e.created_by
  where e.conversation_id = p_conversation
    and e.starts_at > now() - interval '14 days';

  return v_result;
end;
$$;

create or replace function public.cw_set_event_checkin(
  p_event uuid,
  p_went boolean,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_conversation uuid;
  v_starts timestamptz;
  v_note text := nullif(left(trim(coalesce(p_note, '')), 120), '');
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;

  select conversation_id, starts_at into v_conversation, v_starts
  from public.cw_crew_events where id = p_event;
  if v_conversation is null or not public.cw_is_conversation_member(v_conversation, v_uid) then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_starts > now() + interval '1 hour' then
    return jsonb_build_object('status', 'too_early');
  end if;

  insert into public.cw_crew_event_checkins (event_id, user_id, went, note, updated_at)
  values (p_event, v_uid, coalesce(p_went, true), v_note, now())
  on conflict (event_id, user_id) do update set
    went = excluded.went,
    note = coalesce(excluded.note, public.cw_crew_event_checkins.note),
    updated_at = now();

  return jsonb_build_object('status', 'saved');
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Notification preferences and quiet hours
-- A trigger suppresses notifications the person has switched off, everywhere.
-- ---------------------------------------------------------------------------

create table if not exists public.cw_notification_prefs (
  user_id uuid primary key references public.cw_profiles(id) on delete cascade,
  messages boolean not null default true,
  nudges boolean not null default true,
  reminders boolean not null default true,
  quiet_from integer check (quiet_from is null or quiet_from between 0 and 23),
  quiet_to integer check (quiet_to is null or quiet_to between 0 and 23),
  utc_offset integer not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.cw_notification_prefs enable row level security;

create or replace function public.cw_notification_allowed(p_user uuid, p_type text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_pref public.cw_notification_prefs;
  v_local integer;
begin
  select * into v_pref from public.cw_notification_prefs where user_id = p_user;
  if not found then
    return true;
  end if;

  if p_type = 'message' and not v_pref.messages then
    return false;
  end if;
  if p_type in ('nudge', 'pact') and not v_pref.nudges then
    return false;
  end if;
  if p_type in ('crew_reminder', 'plan') and not v_pref.reminders then
    return false;
  end if;

  if v_pref.quiet_from is not null and v_pref.quiet_to is not null and v_pref.quiet_from <> v_pref.quiet_to then
    v_local := extract(hour from (now() + make_interval(mins => coalesce(v_pref.utc_offset, 0))))::integer;
    if v_pref.quiet_from < v_pref.quiet_to then
      if v_local >= v_pref.quiet_from and v_local < v_pref.quiet_to then
        return false;
      end if;
    elsif v_local >= v_pref.quiet_from or v_local < v_pref.quiet_to then
      return false;
    end if;
  end if;

  return true;
end;
$$;

create or replace function public.cw_filter_notification()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.cw_notification_allowed(new.user_id, new.type) then
    return null;
  end if;
  return new;
end;
$$;

drop trigger if exists cw_notifications_prefs on public.cw_notifications;
create trigger cw_notifications_prefs
  before insert on public.cw_notifications
  for each row execute function public.cw_filter_notification();

create or replace function public.cw_get_notification_prefs()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_pref public.cw_notification_prefs;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  select * into v_pref from public.cw_notification_prefs where user_id = v_uid;
  return jsonb_build_object(
    'messages', coalesce(v_pref.messages, true),
    'nudges', coalesce(v_pref.nudges, true),
    'reminders', coalesce(v_pref.reminders, true),
    'quietFrom', v_pref.quiet_from,
    'quietTo', v_pref.quiet_to
  );
end;
$$;

create or replace function public.cw_set_notification_prefs(p_prefs jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_quiet_from integer := nullif(p_prefs->>'quietFrom', '')::integer;
  v_quiet_to integer := nullif(p_prefs->>'quietTo', '')::integer;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  if v_quiet_from is not null then
    v_quiet_from := greatest(0, least(23, v_quiet_from));
  end if;
  if v_quiet_to is not null then
    v_quiet_to := greatest(0, least(23, v_quiet_to));
  end if;

  insert into public.cw_notification_prefs (
    user_id, messages, nudges, reminders, quiet_from, quiet_to, utc_offset, updated_at
  )
  values (
    v_uid,
    coalesce((p_prefs->>'messages')::boolean, true),
    coalesce((p_prefs->>'nudges')::boolean, true),
    coalesce((p_prefs->>'reminders')::boolean, true),
    v_quiet_from,
    v_quiet_to,
    coalesce((p_prefs->>'utcOffset')::integer, 0),
    now()
  )
  on conflict (user_id) do update set
    messages = excluded.messages,
    nudges = excluded.nudges,
    reminders = excluded.reminders,
    quiet_from = excluded.quiet_from,
    quiet_to = excluded.quiet_to,
    utc_offset = excluded.utc_offset,
    updated_at = now();

  return jsonb_build_object('status', 'saved');
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. Message edits
-- ---------------------------------------------------------------------------

alter table public.cw_messages add column if not exists edited_at timestamptz;

create or replace function public.cw_edit_message(p_message uuid, p_body text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_body text := left(trim(coalesce(p_body, '')), 2000);
  v_sent timestamptz;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  if char_length(v_body) < 1 then
    return jsonb_build_object('status', 'empty');
  end if;

  select created_at into v_sent
  from public.cw_messages
  where id = p_message and sender_id = v_uid and deleted_at is null and kind = 'text';
  if v_sent is null then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_sent < now() - interval '24 hours' then
    return jsonb_build_object('status', 'too_late');
  end if;

  update public.cw_messages
    set body = v_body, edited_at = now()
    where id = p_message;

  return jsonb_build_object('status', 'edited', 'editedAt', now());
end;
$$;

create or replace function public.cw_get_edited_messages(p_conversation uuid)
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
  if not public.cw_is_conversation_member(p_conversation, v_uid) then
    return '[]'::jsonb;
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object('id', m.id, 'editedAt', m.edited_at))
    from (
      select id, edited_at from public.cw_messages
      where conversation_id = p_conversation and edited_at is not null and deleted_at is null
      order by created_at desc
      limit 100
    ) m
  ), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------
-- 9. Copy last week's crew plan
-- ---------------------------------------------------------------------------

create or replace function public.cw_get_previous_crew_plan(p_conversation uuid)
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
    return jsonb_build_object('status', 'not_found');
  end if;

  select jsonb_build_object('status', 'ok', 'title', p.title, 'payload', p.payload, 'weekStart', p.week_start)
  into v_result
  from public.cw_crew_plans p
  where p.conversation_id = p_conversation
    and p.week_start < (date_trunc('week', now()))::date
  order by p.week_start desc
  limit 1;

  return coalesce(v_result, jsonb_build_object('status', 'none'));
end;
$$;

-- ---------------------------------------------------------------------------
-- Permissions for the additions
-- ---------------------------------------------------------------------------

revoke all on function public.cw_create_crew_event(uuid, text, timestamptz, text, integer) from public, anon;
revoke all on function public.cw_set_event_checkin(uuid, boolean, text) from public, anon;
revoke all on function public.cw_get_notification_prefs() from public, anon;
revoke all on function public.cw_set_notification_prefs(jsonb) from public, anon;
revoke all on function public.cw_notification_allowed(uuid, text) from public, anon;
revoke all on function public.cw_edit_message(uuid, text) from public, anon;
revoke all on function public.cw_get_edited_messages(uuid) from public, anon;
revoke all on function public.cw_get_previous_crew_plan(uuid) from public, anon;

grant execute on function public.cw_create_crew_event(uuid, text, timestamptz, text, integer) to authenticated;
grant execute on function public.cw_set_event_checkin(uuid, boolean, text) to authenticated;
grant execute on function public.cw_get_notification_prefs() to authenticated;
grant execute on function public.cw_set_notification_prefs(jsonb) to authenticated;
grant execute on function public.cw_edit_message(uuid, text) to authenticated;
grant execute on function public.cw_get_edited_messages(uuid) to authenticated;
grant execute on function public.cw_get_previous_crew_plan(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 10. Session editing, cancellation, attendee names and coach replies
-- ---------------------------------------------------------------------------

alter table public.cw_crew_event_checkins add column if not exists photo_path text
  check (photo_path is null or char_length(photo_path) <= 200);
alter table public.cw_crew_event_checkins add column if not exists coach_note text
  check (coach_note is null or char_length(coach_note) <= 120);
alter table public.cw_crew_event_checkins add column if not exists coach_id uuid
  references public.cw_profiles(id) on delete set null;
alter table public.cw_crew_event_checkins add column if not exists coach_at timestamptz;

drop function if exists public.cw_set_event_checkin(uuid, boolean, text);

create or replace function public.cw_set_event_checkin(
  p_event uuid,
  p_went boolean,
  p_note text default null,
  p_photo_path text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_conversation uuid;
  v_starts timestamptz;
  v_note text := nullif(left(trim(coalesce(p_note, '')), 120), '');
  v_photo text := nullif(trim(coalesce(p_photo_path, '')), '');
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;

  select conversation_id, starts_at into v_conversation, v_starts
  from public.cw_crew_events where id = p_event;
  if v_conversation is null or not public.cw_is_conversation_member(v_conversation, v_uid) then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_starts > now() + interval '1 hour' then
    return jsonb_build_object('status', 'too_early');
  end if;

  insert into public.cw_crew_event_checkins (event_id, user_id, went, note, photo_path, updated_at)
  values (p_event, v_uid, coalesce(p_went, true), v_note, v_photo, now())
  on conflict (event_id, user_id) do update set
    went = excluded.went,
    note = coalesce(excluded.note, public.cw_crew_event_checkins.note),
    photo_path = coalesce(excluded.photo_path, public.cw_crew_event_checkins.photo_path),
    updated_at = now();

  return jsonb_build_object('status', 'saved');
end;
$$;

create or replace function public.cw_update_crew_event(
  p_event uuid,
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
  v_conversation uuid;
  v_title text := left(trim(coalesce(p_title, '')), 80);
  v_location text := nullif(left(trim(coalesce(p_location, '')), 80), '');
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

  select conversation_id into v_conversation from public.cw_crew_events where id = p_event;
  if v_conversation is null or not exists (
    select 1 from public.cw_conversation_members
    where conversation_id = v_conversation
      and user_id = v_uid
      and role in ('owner', 'coach')
      and status = 'active'
      and left_at is null
  ) then
    return jsonb_build_object('status', 'not_leader');
  end if;

  update public.cw_crew_events
    set title = v_title, starts_at = p_starts_at, location = v_location
    where id = p_event;

  select display_name into v_name from public.cw_profiles where id = v_uid;
  perform public.cw_system_message(
    v_conversation,
    v_uid,
    coalesce(v_name, 'A coach') || ' updated a session: ' || v_title
  );

  return jsonb_build_object('status', 'updated');
end;
$$;

create or replace function public.cw_cancel_crew_event(p_event uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_conversation uuid;
  v_title text;
  v_name text;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;

  select conversation_id, title into v_conversation, v_title
  from public.cw_crew_events where id = p_event;
  if v_conversation is null or not exists (
    select 1 from public.cw_conversation_members
    where conversation_id = v_conversation
      and user_id = v_uid
      and role in ('owner', 'coach')
      and status = 'active'
      and left_at is null
  ) then
    return jsonb_build_object('status', 'not_leader');
  end if;

  delete from public.cw_crew_events where id = p_event;

  select display_name into v_name from public.cw_profiles where id = v_uid;
  perform public.cw_system_message(
    v_conversation,
    v_uid,
    coalesce(v_name, 'A coach') || ' cancelled a session: ' || v_title
  );

  return jsonb_build_object('status', 'cancelled');
end;
$$;

create or replace function public.cw_reply_checkin(
  p_event uuid,
  p_user uuid,
  p_note text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_conversation uuid;
  v_note text := nullif(left(trim(coalesce(p_note, '')), 120), '');
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  if v_note is null then
    return jsonb_build_object('status', 'empty');
  end if;

  select conversation_id into v_conversation from public.cw_crew_events where id = p_event;
  if v_conversation is null or not exists (
    select 1 from public.cw_conversation_members
    where conversation_id = v_conversation
      and user_id = v_uid
      and role in ('owner', 'coach')
      and status = 'active'
      and left_at is null
  ) then
    return jsonb_build_object('status', 'not_leader');
  end if;

  update public.cw_crew_event_checkins
    set coach_note = v_note, coach_id = v_uid, coach_at = now()
    where event_id = p_event and user_id = p_user;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  return jsonb_build_object('status', 'saved');
end;
$$;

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
    'seriesId', e.series_id,
    'repeatWeekly', e.repeat_weekly,
    'going', (select count(*) from public.cw_crew_event_rsvps r where r.event_id = e.id and r.status = 'in'),
    'maybe', (select count(*) from public.cw_crew_event_rsvps r where r.event_id = e.id and r.status = 'maybe'),
    'out', (select count(*) from public.cw_crew_event_rsvps r where r.event_id = e.id and r.status = 'out'),
    'mine', (select r.status from public.cw_crew_event_rsvps r where r.event_id = e.id and r.user_id = v_uid),
    'inNames', coalesce((
      select jsonb_agg(coalesce(mp.display_name, 'Athlete') order by mp.display_name)
      from public.cw_crew_event_rsvps r
      join public.cw_conversation_members m
        on m.conversation_id = e.conversation_id and m.user_id = r.user_id
       and m.status = 'active' and m.left_at is null
      join public.cw_profiles mp on mp.id = r.user_id
      where r.event_id = e.id and r.status = 'in'
    ), '[]'::jsonb),
    'went', (select count(*) from public.cw_crew_event_checkins c where c.event_id = e.id and c.went),
    'skipped', (select count(*) from public.cw_crew_event_checkins c where c.event_id = e.id and not c.went),
    'myCheck', (select c.went from public.cw_crew_event_checkins c where c.event_id = e.id and c.user_id = v_uid),
    'notes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'userId', c.user_id,
        'name', coalesce(cp.display_name, 'Athlete'),
        'note', c.note,
        'reply', c.coach_note,
        'photoPath', c.photo_path
      ) order by c.updated_at desc)
      from (
        select * from public.cw_crew_event_checkins
        where event_id = e.id and (note is not null or coach_note is not null or photo_path is not null)
        order by updated_at desc
        limit 6
      ) c
      join public.cw_profiles cp on cp.id = c.user_id
    ), '[]'::jsonb)
  ) order by e.starts_at), '[]'::jsonb)
  into v_result
  from public.cw_crew_events e
  join public.cw_profiles p on p.id = e.created_by
  where e.conversation_id = p_conversation
    and e.starts_at > now() - interval '14 days';

  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- 11. Availability poll
-- ---------------------------------------------------------------------------

create table if not exists public.cw_crew_polls (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.cw_conversations(id) on delete cascade,
  created_by uuid not null references public.cw_profiles(id) on delete cascade,
  question text not null check (char_length(question) between 1 and 80),
  closed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.cw_crew_poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.cw_crew_polls(id) on delete cascade,
  label text not null check (char_length(label) between 1 and 40),
  starts_at timestamptz,
  position integer not null default 0
);

create table if not exists public.cw_crew_poll_votes (
  option_id uuid not null references public.cw_crew_poll_options(id) on delete cascade,
  user_id uuid not null references public.cw_profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (option_id, user_id)
);

alter table public.cw_crew_polls enable row level security;
alter table public.cw_crew_poll_options enable row level security;
alter table public.cw_crew_poll_votes enable row level security;

create or replace function public.cw_create_poll(
  p_conversation uuid,
  p_question text,
  p_options jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_question text := left(trim(coalesce(p_question, '')), 80);
  v_poll uuid;
  v_option jsonb;
  v_position integer := 0;
  v_count integer := 0;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  if char_length(v_question) < 1 then
    return jsonb_build_object('status', 'invalid_question');
  end if;
  if not public.cw_is_conversation_member(p_conversation, v_uid) then
    return jsonb_build_object('status', 'not_found');
  end if;
  if jsonb_typeof(p_options) <> 'array' or jsonb_array_length(p_options) < 2 then
    return jsonb_build_object('status', 'invalid_options');
  end if;

  update public.cw_crew_polls
    set closed_at = now()
    where conversation_id = p_conversation and closed_at is null;

  insert into public.cw_crew_polls (conversation_id, created_by, question)
  values (p_conversation, v_uid, v_question)
  returning id into v_poll;

  for v_option in select * from jsonb_array_elements(p_options) loop
    continue when v_position >= 5;
    insert into public.cw_crew_poll_options (poll_id, label, starts_at, position)
    values (
      v_poll,
      left(coalesce(nullif(trim(v_option->>'label'), ''), 'Option ' || (v_position + 1)), 40),
      nullif(v_option->>'startsAt', '')::timestamptz,
      v_position
    );
    v_position := v_position + 1;
    v_count := v_count + 1;
  end loop;

  if v_count < 2 then
    delete from public.cw_crew_polls where id = v_poll;
    return jsonb_build_object('status', 'invalid_options');
  end if;

  return jsonb_build_object('status', 'created', 'id', v_poll);
end;
$$;

create or replace function public.cw_get_poll(p_conversation uuid)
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
    return jsonb_build_object('status', 'none');
  end if;

  select jsonb_build_object(
    'status', 'ok',
    'id', p.id,
    'question', p.question,
    'createdByName', coalesce(cp.display_name, 'Athlete'),
    'createdBy', p.created_by,
    'options', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', o.id,
        'label', o.label,
        'startsAt', o.starts_at,
        'votes', (select count(*) from public.cw_crew_poll_votes v where v.option_id = o.id),
        'mine', exists (select 1 from public.cw_crew_poll_votes v where v.option_id = o.id and v.user_id = v_uid)
      ) order by o.position)
      from public.cw_crew_poll_options o
      where o.poll_id = p.id
    ), '[]'::jsonb)
  )
  into v_result
  from public.cw_crew_polls p
  join public.cw_profiles cp on cp.id = p.created_by
  where p.conversation_id = p_conversation and p.closed_at is null
  order by p.created_at desc
  limit 1;

  return coalesce(v_result, jsonb_build_object('status', 'none'));
end;
$$;

create or replace function public.cw_vote_poll(p_option uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_poll uuid;
  v_conversation uuid;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;

  select o.poll_id, p.conversation_id into v_poll, v_conversation
  from public.cw_crew_poll_options o
  join public.cw_crew_polls p on p.id = o.poll_id
  where o.id = p_option;
  if v_poll is null or not public.cw_is_conversation_member(v_conversation, v_uid) then
    return jsonb_build_object('status', 'not_found');
  end if;
  if exists (select 1 from public.cw_crew_polls where id = v_poll and closed_at is not null) then
    return jsonb_build_object('status', 'closed');
  end if;

  if exists (select 1 from public.cw_crew_poll_votes where option_id = p_option and user_id = v_uid) then
    delete from public.cw_crew_poll_votes where option_id = p_option and user_id = v_uid;
    return jsonb_build_object('status', 'removed');
  end if;

  insert into public.cw_crew_poll_votes (option_id, user_id)
  values (p_option, v_uid)
  on conflict do nothing;
  return jsonb_build_object('status', 'voted');
end;
$$;

create or replace function public.cw_close_poll(p_poll uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_poll public.cw_crew_polls;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  select * into v_poll from public.cw_crew_polls where id = p_poll;
  if not found or not public.cw_is_conversation_member(v_poll.conversation_id, v_uid) then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_poll.created_by <> v_uid and not exists (
    select 1 from public.cw_conversation_members
    where conversation_id = v_poll.conversation_id
      and user_id = v_uid
      and role in ('owner', 'coach')
      and status = 'active'
  ) then
    return jsonb_build_object('status', 'not_leader');
  end if;

  update public.cw_crew_polls set closed_at = now() where id = p_poll;
  return jsonb_build_object('status', 'closed');
end;
$$;

-- ---------------------------------------------------------------------------
-- 12. Morning digest and Sunday pact close-out
-- ---------------------------------------------------------------------------

alter table public.cw_notifications drop constraint if exists cw_notifications_type_check;
alter table public.cw_notifications
  add constraint cw_notifications_type_check
  check (type in (
    'friend_request', 'friend_accepted', 'crew_invite', 'coach_invite',
    'message', 'plan', 'nudge', 'pact', 'crew_reminder', 'digest'
  ));

create or replace function public.cw_send_digests()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pref record;
  v_count integer := 0;
begin
  for v_pref in
    select user_id
    from public.cw_notification_prefs
    where quiet_from is not null
      and quiet_to is not null
      and quiet_from <> quiet_to
      and extract(hour from (now() + make_interval(mins => coalesce(utc_offset, 0)))) = 7
  loop
    if not exists (
      select 1 from public.cw_notifications
      where user_id = v_pref.user_id
        and type = 'digest'
        and created_at > now() - interval '20 hours'
    ) then
      insert into public.cw_notifications (user_id, type)
      values (v_pref.user_id, 'digest');
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end;
$$;

create or replace function public.cw_send_pact_closeouts()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pact record;
  v_member uuid;
  v_count integer := 0;
begin
  for v_pact in
    select p.conversation_id from public.cw_pacts p
    where not exists (
      select 1 from public.cw_notifications n
      where n.conversation_id = p.conversation_id
        and n.type = 'pact'
        and n.created_at > now() - interval '6 days'
    )
  loop
    for v_member in
      select user_id from public.cw_conversation_members
      where conversation_id = v_pact.conversation_id
        and status = 'active'
        and left_at is null
    loop
      insert into public.cw_notifications (user_id, type, conversation_id)
      values (v_member, 'pact', v_pact.conversation_id);
      v_count := v_count + 1;
    end loop;
  end loop;
  return v_count;
end;
$$;

do $$
begin
  perform cron.unschedule('cw-morning-digest');
exception when others then null;
end $$;
do $$
begin
  perform cron.unschedule('cw-pact-closeout');
exception when others then null;
end $$;

select cron.schedule('cw-morning-digest', '5 * * * *', $$select public.cw_send_digests();$$);
select cron.schedule('cw-pact-closeout', '0 18 * * 0', $$select public.cw_send_pact_closeouts();$$);

-- ---------------------------------------------------------------------------
-- 13. Private session photos
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit)
values ('cw-session', 'cw-session', false, 5242880)
on conflict (id) do update set public = false, file_size_limit = 5242880;

drop policy if exists "cw session read" on storage.objects;
create policy "cw session read"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'cw-session'
    and public.cw_is_conversation_member(((storage.foldername(name))[1])::uuid, auth.uid())
  );

drop policy if exists "cw session upload" on storage.objects;
create policy "cw session upload"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'cw-session'
    and (storage.foldername(name))[2] = auth.uid()::text
    and public.cw_is_conversation_member(((storage.foldername(name))[1])::uuid, auth.uid())
  );

drop policy if exists "cw session delete own" on storage.objects;
create policy "cw session delete own"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'cw-session'
    and (storage.foldername(name))[2] = auth.uid()::text
    and public.cw_is_conversation_member(((storage.foldername(name))[1])::uuid, auth.uid())
  );

-- ---------------------------------------------------------------------------
-- Permissions
-- ---------------------------------------------------------------------------

revoke all on function public.cw_update_crew_event(uuid, text, timestamptz, text) from public, anon;
revoke all on function public.cw_cancel_crew_event(uuid) from public, anon;
revoke all on function public.cw_reply_checkin(uuid, uuid, text) from public, anon;
revoke all on function public.cw_create_poll(uuid, text, jsonb) from public, anon;
revoke all on function public.cw_get_poll(uuid) from public, anon;
revoke all on function public.cw_vote_poll(uuid) from public, anon;
revoke all on function public.cw_close_poll(uuid) from public, anon;
revoke all on function public.cw_send_digests() from public, anon;
revoke all on function public.cw_send_pact_closeouts() from public, anon;

grant execute on function public.cw_update_crew_event(uuid, text, timestamptz, text) to authenticated;
grant execute on function public.cw_cancel_crew_event(uuid) to authenticated;
grant execute on function public.cw_reply_checkin(uuid, uuid, text) to authenticated;
grant execute on function public.cw_create_poll(uuid, text, jsonb) to authenticated;
grant execute on function public.cw_get_poll(uuid) to authenticated;
grant execute on function public.cw_vote_poll(uuid) to authenticated;
grant execute on function public.cw_close_poll(uuid) to authenticated;
