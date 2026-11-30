-- CORNERWORK class and gym plans shared with accepted friends
-- Run after supabase/circle-next.sql. Safe to run again.
--
-- A class or gym entry stays on the phone that created it. This table only holds
-- the answer you choose to share: going, not going, or that you showed up. Your
-- friends read it through cw_get_friend_class_plans(), never by querying the
-- table directly. The reminder time is used by cw_send_class_reminders() so the
-- alert still arrives when the app is closed.

create table if not exists public.cw_class_plans (
  user_id uuid not null references public.cw_profiles(id) on delete cascade,
  event_key text not null check (char_length(event_key) between 1 and 80),
  title text not null check (char_length(title) between 1 and 80),
  kind text not null default 'class' check (kind in ('class', 'gym')),
  starts_at timestamptz not null,
  location text check (location is null or char_length(location) <= 120),
  status text not null default 'going' check (status in ('going', 'not-going')),
  attended boolean not null default false,
  reminder_min integer check (reminder_min is null or reminder_min between 0 and 1440),
  updated_at timestamptz not null default now(),
  primary key (user_id, event_key)
);

alter table public.cw_class_plans add column if not exists reminder_min integer
  check (reminder_min is null or reminder_min between 0 and 1440);

create index if not exists cw_class_plans_starts_idx
  on public.cw_class_plans (starts_at);

alter table public.cw_class_plans enable row level security;

-- The table is only read through the functions below, so no policy is added.

alter table public.cw_notifications drop constraint if exists cw_notifications_type_check;
alter table public.cw_notifications
  add constraint cw_notifications_type_check
  check (type in (
    'friend_request', 'friend_accepted', 'crew_invite', 'coach_invite',
    'message', 'plan', 'nudge', 'pact', 'crew_reminder',
    'class_rsvp', 'class_reminder', 'digest'
  ));

-- Class alerts belong with the other reminders, so the existing preference and
-- quiet-hours switch applies to them too.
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
  if p_type in ('crew_reminder', 'plan', 'class_rsvp', 'class_reminder') and not v_pref.reminders then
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

-- The signature gained p_reminder_min, so replace the old one explicitly.
drop function if exists public.cw_set_class_plan(text, text, text, timestamptz, text, text, boolean);

create or replace function public.cw_set_class_plan(
  p_key text,
  p_title text,
  p_kind text,
  p_starts_at timestamptz,
  p_location text default null,
  p_status text default 'going',
  p_attended boolean default false,
  p_reminder_min integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_key text := left(trim(coalesce(p_key, '')), 80);
  v_title text := left(trim(coalesce(p_title, '')), 80);
  v_kind text := case when p_kind = 'gym' then 'gym' else 'class' end;
  v_location text := nullif(left(trim(coalesce(p_location, '')), 120), '');
  v_status text := case when p_status = 'not-going' then 'not-going' else 'going' end;
  v_reminder integer := case
    when p_reminder_min is null or p_reminder_min <= 0 then null
    else least(1440, p_reminder_min)
  end;
  v_previous text;
  v_previous_attended boolean;
  v_changed boolean := false;
  v_friend record;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  if char_length(v_key) < 1 or char_length(v_title) < 1 then
    return jsonb_build_object('status', 'invalid');
  end if;
  if p_starts_at is null then
    return jsonb_build_object('status', 'invalid');
  end if;

  select status, attended into v_previous, v_previous_attended
  from public.cw_class_plans
  where user_id = v_uid and event_key = v_key;

  v_changed := v_previous is null
    or v_previous <> v_status
    or coalesce(v_previous_attended, false) <> coalesce(p_attended, false);

  insert into public.cw_class_plans (
    user_id, event_key, title, kind, starts_at, location, status, attended, reminder_min, updated_at
  )
  values (
    v_uid, v_key, v_title, v_kind, p_starts_at, v_location, v_status, coalesce(p_attended, false), v_reminder, now()
  )
  on conflict (user_id, event_key) do update
    set title = excluded.title,
        kind = excluded.kind,
        starts_at = excluded.starts_at,
        location = excluded.location,
        status = excluded.status,
        attended = excluded.attended,
        reminder_min = excluded.reminder_min,
        updated_at = now();

  -- Only a change of plan is worth a friend's attention. Saying "not coming"
  -- stays visible in their calendar without pinging everyone.
  if v_changed and v_status = 'going' then
    for v_friend in
      select case when f.requester = v_uid then f.addressee else f.requester end as friend_id
      from public.cw_friendships f
      where f.status = 'accepted'
        and (f.requester = v_uid or f.addressee = v_uid)
    loop
      if not public.cw_is_blocked(v_uid, v_friend.friend_id)
        and not exists (
          select 1 from public.cw_notifications n
          where n.user_id = v_friend.friend_id
            and n.actor_id = v_uid
            and n.type = 'class_rsvp'
            and n.created_at > now() - interval '30 minutes'
        )
      then
        insert into public.cw_notifications (user_id, actor_id, type)
        values (v_friend.friend_id, v_uid, 'class_rsvp');
      end if;
    end loop;
  end if;

  return jsonb_build_object('status', 'saved', 'rsvp', v_status, 'attended', coalesce(p_attended, false));
end;
$$;

create or replace function public.cw_clear_class_plan(p_key text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_key text := left(trim(coalesce(p_key, '')), 80);
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  delete from public.cw_class_plans
  where user_id = v_uid and event_key = v_key;
  return jsonb_build_object('status', 'cleared');
end;
$$;

create or replace function public.cw_get_friend_class_plans()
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
    'userId', c.user_id,
    'name', coalesce(p.display_name, 'Athlete'),
    'avatar', p.avatar,
    'key', c.event_key,
    'title', c.title,
    'kind', c.kind,
    'startsAt', c.starts_at,
    'location', c.location,
    'status', c.status,
    'attended', c.attended
  ) order by c.starts_at), '[]'::jsonb)
  into v_result
  from public.cw_class_plans c
  join public.cw_profiles p on p.id = c.user_id
  where c.user_id <> v_uid
    and c.user_id in (
      select case when f.requester = v_uid then f.addressee else f.requester end
      from public.cw_friendships f
      where f.status = 'accepted'
        and (f.requester = v_uid or f.addressee = v_uid)
    )
    and not public.cw_is_blocked(v_uid, c.user_id)
    and c.starts_at > now() - interval '12 hours'
    and c.starts_at < now() + interval '21 days';

  return v_result;
end;
$$;

-- Class reminders are sent on the server, so they do not need the app open.
create table if not exists public.cw_class_reminder_log (
  user_id uuid not null references public.cw_profiles(id) on delete cascade,
  event_key text not null,
  starts_at timestamptz not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, event_key, starts_at)
);

alter table public.cw_class_reminder_log enable row level security;

create or replace function public.cw_send_class_reminders()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row record;
  v_count integer := 0;
begin
  for v_row in
    select user_id, event_key, starts_at
    from public.cw_class_plans
    where reminder_min is not null
      and status = 'going'
      and not attended
      and starts_at > now()
      and starts_at <= now() + make_interval(mins => reminder_min)
  loop
    insert into public.cw_class_reminder_log (user_id, event_key, starts_at)
    values (v_row.user_id, v_row.event_key, v_row.starts_at)
    on conflict do nothing;

    if found then
      insert into public.cw_notifications (user_id, type)
      values (v_row.user_id, 'class_reminder');
      v_count := v_count + 1;
    end if;
  end loop;

  return v_count;
end;
$$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule(
      'cw-class-reminders',
      '*/5 * * * *',
      $$select public.cw_send_class_reminders();$$
    );
  end if;
exception when others then null;
end $$;

revoke all on function public.cw_set_class_plan(text, text, text, timestamptz, text, text, boolean, integer) from public, anon;
revoke all on function public.cw_clear_class_plan(text) from public, anon;
revoke all on function public.cw_get_friend_class_plans() from public, anon;
revoke all on function public.cw_send_class_reminders() from public, anon;
grant execute on function public.cw_set_class_plan(text, text, text, timestamptz, text, text, boolean, integer) to authenticated;
grant execute on function public.cw_clear_class_plan(text) to authenticated;
grant execute on function public.cw_get_friend_class_plans() to authenticated;
