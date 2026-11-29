-- CORNERWORK Circle cloud schema
-- Run this once in Supabase → SQL Editor → New query → Run.
-- It is safe to run again: tables, indexes and functions are replaced or skipped.

create extension if not exists pgcrypto;

create table if not exists public.cw_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Athlete' check (char_length(display_name) between 1 and 40),
  friend_code text not null unique check (friend_code ~ '^[A-Z2-9]{6}$'),
  gym text check (gym is null or char_length(gym) <= 60),
  location text check (location is null or char_length(location) <= 60),
  stance text not null default 'Orthodox' check (char_length(stance) <= 20),
  weight_class text check (weight_class is null or char_length(weight_class) <= 30),
  tagline text check (tagline is null or char_length(tagline) <= 80),
  avatar text check (avatar is null or char_length(avatar) <= 250000),
  level integer not null default 1 check (level between 1 and 99),
  level_name text not null default 'Rookie' check (char_length(level_name) <= 30),
  xp integer not null default 0 check (xp >= 0),
  streak integer not null default 0 check (streak >= 0),
  longest_streak integer not null default 0 check (longest_streak >= 0),
  sessions integer not null default 0 check (sessions >= 0),
  total_minutes integer not null default 0 check (total_minutes >= 0),
  total_rounds integer not null default 0 check (total_rounds >= 0),
  week_minutes integer not null default 0 check (week_minutes >= 0),
  week_days integer not null default 0 check (week_days between 0 and 7),
  last30 jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.cw_friendships (
  id uuid primary key default gen_random_uuid(),
  requester uuid not null references public.cw_profiles(id) on delete cascade,
  addressee uuid not null references public.cw_profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  pair_key text not null unique,
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  check (requester <> addressee)
);

create index if not exists cw_friendships_requester_idx on public.cw_friendships (requester);
create index if not exists cw_friendships_addressee_idx on public.cw_friendships (addressee);

create table if not exists public.cw_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.cw_profiles(id) on delete cascade,
  actor_id uuid references public.cw_profiles(id) on delete cascade,
  type text not null check (type in ('friend_request', 'friend_accepted')),
  friendship_id uuid references public.cw_friendships(id) on delete cascade,
  read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists cw_notifications_user_idx on public.cw_notifications (user_id, created_at desc);

alter table public.cw_profiles enable row level security;
alter table public.cw_friendships enable row level security;
alter table public.cw_notifications enable row level security;

-- Realtime can only deliver rows a user is allowed to select. Everything else
-- stays private and goes through the security-definer functions below.
drop policy if exists "read own circle notifications" on public.cw_notifications;
create policy "read own circle notifications"
  on public.cw_notifications
  for select
  to authenticated
  using (user_id = auth.uid());

create or replace function public.cw_generate_code()
returns text
language plpgsql
volatile
set search_path = public
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  result text := '';
  i integer;
begin
  for i in 1..6 loop
    result := result || substr(alphabet, 1 + floor(random() * length(alphabet))::integer, 1);
  end loop;
  return result;
end;
$$;

create or replace function public.cw_safe_int(value jsonb, max_value integer)
returns integer
language sql
immutable
as $$
  select greatest(0, least(coalesce(nullif(value #>> '{}', '')::integer, 0), max_value));
$$;

create or replace function public.cw_sync_profile(p_profile jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_code text;
  v_name text;
  v_gym text;
  v_location text;
  v_stance text;
  v_weight text;
  v_tagline text;
  v_avatar text;
  v_last30 jsonb := '[]'::jsonb;
  v_profile jsonb;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  if p_profile is null or jsonb_typeof(p_profile) <> 'object' then
    raise exception 'Invalid profile';
  end if;

  v_name := left(coalesce(nullif(trim(p_profile->>'name'), ''), 'Athlete'), 40);
  v_gym := nullif(left(coalesce(p_profile->>'gym', ''), 60), '');
  v_location := nullif(left(coalesce(p_profile->>'location', ''), 60), '');
  v_stance := left(coalesce(nullif(trim(p_profile->>'stance'), ''), 'Orthodox'), 20);
  v_weight := nullif(left(coalesce(p_profile->>'weightClass', ''), 30), '');
  v_tagline := nullif(left(coalesce(p_profile->>'tagline', ''), 80), '');
  v_avatar := nullif(left(coalesce(p_profile->>'avatar', ''), 250000), '');
  if v_avatar is not null
     and v_avatar !~ '^data:image/(png|jpeg|webp|gif);base64,'
     and v_avatar !~ '^https://' then
    v_avatar := null;
  end if;

  if jsonb_typeof(p_profile->'last30') = 'array' then
    select coalesce(
      jsonb_agg(greatest(0, least(coalesce(nullif(value #>> '{}', '')::integer, 0), 1440)) order by ord),
      '[]'::jsonb
    )
    into v_last30
    from jsonb_array_elements(p_profile->'last30') with ordinality as t(value, ord)
    where ord <= 30;
  end if;

  select friend_code into v_code from public.cw_profiles where id = v_uid;
  if v_code is null then
    loop
      v_code := public.cw_generate_code();
      exit when not exists (select 1 from public.cw_profiles where friend_code = v_code);
    end loop;
  end if;

  insert into public.cw_profiles (
    id, display_name, friend_code, gym, location, stance, weight_class, tagline, avatar,
    level, level_name, xp, streak, longest_streak, sessions, total_minutes, total_rounds,
    week_minutes, week_days, last30, updated_at
  )
  values (
    v_uid, v_name, v_code, v_gym, v_location, v_stance, v_weight, v_tagline, v_avatar,
    public.cw_safe_int(p_profile->'level', 99),
    left(coalesce(nullif(trim(p_profile->>'levelName'), ''), 'Rookie'), 30),
    public.cw_safe_int(p_profile->'xp', 999999),
    public.cw_safe_int(p_profile->'streak', 3650),
    public.cw_safe_int(p_profile->'longestStreak', 3650),
    public.cw_safe_int(p_profile->'sessions', 100000),
    public.cw_safe_int(p_profile->'totalMinutes', 10000000),
    public.cw_safe_int(p_profile->'totalRounds', 1000000),
    public.cw_safe_int(p_profile->'weekMinutes', 100000),
    public.cw_safe_int(p_profile->'weekDays', 7),
    v_last30,
    now()
  )
  on conflict (id) do update set
    display_name = excluded.display_name,
    gym = excluded.gym,
    location = excluded.location,
    stance = excluded.stance,
    weight_class = excluded.weight_class,
    tagline = excluded.tagline,
    avatar = excluded.avatar,
    level = excluded.level,
    level_name = excluded.level_name,
    xp = excluded.xp,
    streak = excluded.streak,
    longest_streak = excluded.longest_streak,
    sessions = excluded.sessions,
    total_minutes = excluded.total_minutes,
    total_rounds = excluded.total_rounds,
    week_minutes = excluded.week_minutes,
    week_days = excluded.week_days,
    last30 = excluded.last30,
    updated_at = now();

  select to_jsonb(p) into v_profile
  from public.cw_profiles p
  where p.id = v_uid;

  return v_profile;
end;
$$;

create or replace function public.cw_get_circle()
returns jsonb
language sql
security definer
set search_path = public
as $$
  with me as (
    select * from public.cw_profiles where id = auth.uid()
  ),
  friend_rows as (
    select f.id as friendship_id, p.*
    from public.cw_friendships f
    join public.cw_profiles p
      on p.id = case when f.requester = auth.uid() then f.addressee else f.requester end
    where f.status = 'accepted'
      and (f.requester = auth.uid() or f.addressee = auth.uid())
  ),
  incoming as (
    select f.id as friendship_id, p.*, f.created_at as requested_at
    from public.cw_friendships f
    join public.cw_profiles p on p.id = f.requester
    where f.addressee = auth.uid() and f.status = 'pending'
  ),
  outgoing as (
    select f.id as friendship_id, p.*, f.created_at as requested_at
    from public.cw_friendships f
    join public.cw_profiles p on p.id = f.addressee
    where f.requester = auth.uid() and f.status = 'pending'
  ),
  notes as (
    select n.id, n.type, n.actor_id, coalesce(p.display_name, 'Athlete') as actor_name,
           n.friendship_id, n.read, n.created_at
    from public.cw_notifications n
    left join public.cw_profiles p on p.id = n.actor_id
    where n.user_id = auth.uid()
    order by n.created_at desc
    limit 30
  )
  select jsonb_build_object(
    'me', (select to_jsonb(me) from me),
    'friends', coalesce((
      select jsonb_agg((to_jsonb(friend_rows) - 'friend_code') order by friend_rows.display_name)
      from friend_rows
    ), '[]'::jsonb),
    'incoming', coalesce((
      select jsonb_agg(
        (to_jsonb(incoming) - 'friend_code') || jsonb_build_object('friendshipId', incoming.friendship_id, 'createdAt', incoming.requested_at)
        order by incoming.requested_at desc
      ) from incoming
    ), '[]'::jsonb),
    'outgoing', coalesce((
      select jsonb_agg(
        (to_jsonb(outgoing) - 'friend_code') || jsonb_build_object('friendshipId', outgoing.friendship_id, 'createdAt', outgoing.requested_at)
        order by outgoing.requested_at desc
      ) from outgoing
    ), '[]'::jsonb),
    'notifications', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id, 'type', type, 'actorId', actor_id, 'actorName', actor_name,
        'friendshipId', friendship_id, 'read', read, 'createdAt', created_at
      ) order by created_at desc) from notes
    ), '[]'::jsonb),
    'unread', (select count(*) from public.cw_notifications where user_id = auth.uid() and read = false)
  );
$$;

create or replace function public.cw_send_friend_request(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(trim(coalesce(p_code, '')));
  v_target uuid;
  v_target_name text;
  v_target_gym text;
  v_pair text;
  v_existing public.cw_friendships;
  v_fid uuid;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  if v_code !~ '^[A-Z2-9]{6}$' then
    return jsonb_build_object('status', 'invalid');
  end if;
  select id, display_name, gym into v_target, v_target_name, v_target_gym
  from public.cw_profiles where friend_code = v_code;
  if v_target is null then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_target = v_uid then
    return jsonb_build_object('status', 'self');
  end if;

  v_pair := least(v_uid::text, v_target::text) || ':' || greatest(v_uid::text, v_target::text);
  select * into v_existing from public.cw_friendships where pair_key = v_pair for update;
  if found then
    if v_existing.status = 'accepted' then
      return jsonb_build_object('status', 'already_friends', 'name', v_target_name);
    end if;
    if v_existing.status = 'pending' and v_existing.requester = v_uid then
      return jsonb_build_object('status', 'already_sent', 'name', v_target_name);
    end if;
    if v_existing.status = 'pending' and v_existing.addressee = v_uid then
      return jsonb_build_object('status', 'incoming', 'name', v_target_name);
    end if;
    update public.cw_friendships
      set requester = v_uid, addressee = v_target, status = 'pending', created_at = now(), responded_at = null
      where id = v_existing.id
      returning id into v_fid;
  else
    insert into public.cw_friendships (requester, addressee, pair_key)
      values (v_uid, v_target, v_pair)
      returning id into v_fid;
  end if;

  insert into public.cw_notifications (user_id, actor_id, type, friendship_id)
    values (v_target, v_uid, 'friend_request', v_fid);

  return jsonb_build_object('status', 'sent', 'name', v_target_name, 'gym', v_target_gym);
end;
$$;

create or replace function public.cw_respond_friend_request(p_friendship uuid, p_accept boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_requester uuid;
  v_name text;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  select requester into v_requester
  from public.cw_friendships
  where id = p_friendship and addressee = v_uid and status = 'pending'
  for update;
  if v_requester is null then
    return jsonb_build_object('status', 'not_found');
  end if;

  update public.cw_friendships
    set status = case when p_accept then 'accepted' else 'declined' end, responded_at = now()
    where id = p_friendship;

  if p_accept then
    select display_name into v_name from public.cw_profiles where id = v_uid;
    insert into public.cw_notifications (user_id, actor_id, type, friendship_id)
      values (v_requester, v_uid, 'friend_accepted', p_friendship);
  end if;

  return jsonb_build_object('status', case when p_accept then 'accepted' else 'declined' end, 'name', v_name);
end;
$$;

create or replace function public.cw_remove_friend(p_friendship uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_fid uuid;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  delete from public.cw_friendships
  where id = p_friendship
    and status = 'accepted'
    and (requester = v_uid or addressee = v_uid)
  returning id into v_fid;
  return jsonb_build_object('status', case when v_fid is null then 'not_found' else 'removed' end);
end;
$$;

create or replace function public.cw_mark_notifications_read()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_count integer;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  update public.cw_notifications set read = true where user_id = v_uid and read = false;
  get diagnostics v_count = row_count;
  return jsonb_build_object('updated', v_count);
end;
$$;

revoke all on function public.cw_generate_code() from public, anon;
revoke all on function public.cw_safe_int(jsonb, integer) from public, anon;
revoke all on function public.cw_sync_profile(jsonb) from public, anon;
revoke all on function public.cw_get_circle() from public, anon;
revoke all on function public.cw_send_friend_request(text) from public, anon;
revoke all on function public.cw_respond_friend_request(uuid, boolean) from public, anon;
revoke all on function public.cw_remove_friend(uuid) from public, anon;
revoke all on function public.cw_mark_notifications_read() from public, anon;

grant execute on function public.cw_sync_profile(jsonb) to authenticated;
grant execute on function public.cw_get_circle() to authenticated;
grant execute on function public.cw_send_friend_request(text) to authenticated;
grant execute on function public.cw_respond_friend_request(uuid, boolean) to authenticated;
grant execute on function public.cw_remove_friend(uuid) to authenticated;
grant execute on function public.cw_mark_notifications_read() to authenticated;

-- Optional but useful: instant request notifications instead of waiting for the
-- app's 20-second refresh. The app also polls, so missing Realtime is not fatal.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'cw_notifications'
  ) then
    alter publication supabase_realtime add table public.cw_notifications;
  end if;
end $$;
