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
