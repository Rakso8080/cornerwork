-- CORNERWORK crew training loop
-- Weekly coach plan, RSVP reminders, and a private aggregate recap.
-- Run after supabase/crew-rsvp.sql, supabase/presence-crew-qr.sql, and supabase/push.sql.

-- ---------------------------------------------------------------------------
-- Weekly plan assigned by the owner or a coach
-- ---------------------------------------------------------------------------

create table if not exists public.cw_crew_plans (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.cw_conversations(id) on delete cascade,
  week_start date not null default (date_trunc('week', now()))::date,
  title text not null check (char_length(title) between 1 and 80),
  payload jsonb not null default '{}'::jsonb,
  created_by uuid not null references public.cw_profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (conversation_id, week_start)
);

create index if not exists cw_crew_plans_week_idx
  on public.cw_crew_plans (conversation_id, week_start desc);

alter table public.cw_crew_plans enable row level security;

create or replace function public.cw_get_crew_plan(p_conversation uuid)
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

  select jsonb_build_object(
    'status', 'ok',
    'weekStart', p.week_start,
    'title', p.title,
    'payload', p.payload,
    'createdBy', p.created_by,
    'createdByName', coalesce(pr.display_name, 'Coach'),
    'updatedAt', p.updated_at
  )
  into v_result
  from public.cw_crew_plans p
  join public.cw_profiles pr on pr.id = p.created_by
  where p.conversation_id = p_conversation
    and p.week_start = (date_trunc('week', now()))::date;

  return coalesce(v_result, jsonb_build_object('status', 'none'));
end;
$$;

create or replace function public.cw_set_crew_plan(
  p_conversation uuid,
  p_title text,
  p_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_title text := left(trim(coalesce(p_title, '')), 80);
  v_week date := (date_trunc('week', now()))::date;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  if char_length(v_title) < 1 then
    return jsonb_build_object('status', 'invalid_title');
  end if;
  if not exists (
    select 1 from public.cw_conversation_members
    where conversation_id = p_conversation
      and user_id = v_uid
      and role in ('owner', 'coach')
      and status = 'active'
      and left_at is null
  ) then
    return jsonb_build_object('status', 'not_leader');
  end if;

  insert into public.cw_crew_plans (conversation_id, week_start, title, payload, created_by, updated_at)
  values (p_conversation, v_week, v_title, coalesce(p_payload, '{}'::jsonb), v_uid, now())
  on conflict (conversation_id, week_start) do update set
    title = excluded.title,
    payload = excluded.payload,
    created_by = excluded.created_by,
    updated_at = now();

  return jsonb_build_object('status', 'saved', 'weekStart', v_week);
end;
$$;

create or replace function public.cw_clear_crew_plan(p_conversation uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  if not exists (
    select 1 from public.cw_conversation_members
    where conversation_id = p_conversation
      and user_id = auth.uid()
      and role in ('owner', 'coach')
      and status = 'active'
      and left_at is null
  ) then
    return jsonb_build_object('status', 'not_leader');
  end if;
  delete from public.cw_crew_plans
  where conversation_id = p_conversation
    and week_start = (date_trunc('week', now()))::date;
  return jsonb_build_object('status', 'cleared');
end;
$$;

-- ---------------------------------------------------------------------------
-- Private weekly recap: aggregates only, never per-person rankings
-- ---------------------------------------------------------------------------

create or replace function public.cw_get_crew_recap(p_conversation uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_week date := (date_trunc('week', now()))::date;
  v_result jsonb;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  if not public.cw_is_conversation_member(p_conversation, v_uid) then
    return jsonb_build_object('status', 'not_found');
  end if;

  select jsonb_build_object(
    'status', 'ok',
    'weekStart', v_week,
    'sessions', (
      select count(*) from public.cw_crew_events
      where conversation_id = p_conversation
        and starts_at >= v_week::timestamptz
        and starts_at < (v_week + 7)::timestamptz
    ),
    'going', (
      select count(*) from public.cw_crew_event_rsvps r
      join public.cw_crew_events e on e.id = r.event_id
      where e.conversation_id = p_conversation
        and e.starts_at >= v_week::timestamptz
        and e.starts_at < (v_week + 7)::timestamptz
        and r.status = 'in'
    ),
    'messages', (
      select count(*) from public.cw_messages
      where conversation_id = p_conversation
        and deleted_at is null
        and created_at >= v_week::timestamptz
        and created_at < (v_week + 7)::timestamptz
    ),
    'members', (
      select count(*) from public.cw_conversation_members
      where conversation_id = p_conversation
        and status = 'active'
        and left_at is null
    ),
    'nextSession', (
      select jsonb_build_object('title', e.title, 'startsAt', e.starts_at)
      from public.cw_crew_events e
      where e.conversation_id = p_conversation
        and e.starts_at >= now()
      order by e.starts_at
      limit 1
    )
  ) into v_result;

  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- RSVP reminders: a five-minute database job creates notification rows,
-- which then flow through the existing cw_notify push trigger.
-- ---------------------------------------------------------------------------

create table if not exists public.cw_crew_reminder_log (
  event_id uuid not null references public.cw_crew_events(id) on delete cascade,
  user_id uuid not null references public.cw_profiles(id) on delete cascade,
  kind text not null check (kind in ('24h', '1h')),
  created_at timestamptz not null default now(),
  primary key (event_id, user_id, kind)
);

alter table public.cw_crew_reminder_log enable row level security;

alter table public.cw_notifications add column if not exists event_id uuid;
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'cw_notifications_event_id_fkey'
      and conrelid = 'public.cw_notifications'::regclass
  ) then
    alter table public.cw_notifications
      add constraint cw_notifications_event_id_fkey
      foreign key (event_id) references public.cw_crew_events(id) on delete cascade;
  end if;
end $$;

alter table public.cw_notifications drop constraint if exists cw_notifications_type_check;
alter table public.cw_notifications
  add constraint cw_notifications_type_check
  check (type in (
    'friend_request', 'friend_accepted', 'crew_invite', 'coach_invite',
    'message', 'plan', 'nudge', 'pact', 'crew_reminder'
  ));

create or replace function public.cw_send_crew_reminders()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event record;
  v_rsvp record;
  v_kind text;
  v_count integer := 0;
begin
  for v_event in
    select e.id, e.conversation_id, e.created_by, e.title, e.starts_at
    from public.cw_crew_events e
    where (
      e.starts_at between now() + interval '23 hours 50 minutes' and now() + interval '24 hours 10 minutes'
      or e.starts_at between now() + interval '50 minutes' and now() + interval '70 minutes'
    )
  loop
    for v_rsvp in
      select r.user_id
      from public.cw_crew_event_rsvps r
      join public.cw_conversation_members m
        on m.conversation_id = v_event.conversation_id
       and m.user_id = r.user_id
       and m.status = 'active'
       and m.left_at is null
      where r.event_id = v_event.id and r.status = 'in'
    loop
      v_kind := case
        when v_event.starts_at <= now() + interval '70 minutes' then '1h'
        else '24h'
      end;

      insert into public.cw_crew_reminder_log (event_id, user_id, kind)
      values (v_event.id, v_rsvp.user_id, v_kind)
      on conflict do nothing;

      if found then
        insert into public.cw_notifications (user_id, actor_id, type, conversation_id, event_id)
        values (v_rsvp.user_id, v_event.created_by, 'crew_reminder', v_event.conversation_id, v_event.id);
        v_count := v_count + 1;
      end if;
    end loop;
  end loop;

  return v_count;
end;
$$;

create extension if not exists pg_cron;

do $$
begin
  perform cron.unschedule('cw-crew-reminders');
exception when others then
  null;
end $$;

select cron.schedule(
  'cw-crew-reminders',
  '*/5 * * * *',
  $$select public.cw_send_crew_reminders();$$
);

revoke all on function public.cw_get_crew_plan(uuid) from public, anon;
revoke all on function public.cw_set_crew_plan(uuid, text, jsonb) from public, anon;
revoke all on function public.cw_clear_crew_plan(uuid) from public, anon;
revoke all on function public.cw_get_crew_recap(uuid) from public, anon;
revoke all on function public.cw_send_crew_reminders() from public, anon;
grant execute on function public.cw_get_crew_plan(uuid) to authenticated;
grant execute on function public.cw_set_crew_plan(uuid, text, jsonb) to authenticated;
grant execute on function public.cw_clear_crew_plan(uuid) to authenticated;
grant execute on function public.cw_get_crew_recap(uuid) to authenticated;
