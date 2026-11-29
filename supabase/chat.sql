-- CORNERWORK Phase 1 — private conversations and crews
-- Run after supabase/social.sql in Supabase → SQL Editor.
-- Safe to run again: tables/indexes/columns are guarded and functions are replaced.

create extension if not exists pgcrypto;

create table if not exists public.cw_conversations (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('direct', 'crew')),
  direct_key text unique,
  title text check (title is null or char_length(title) <= 60),
  created_by uuid not null references public.cw_profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((kind = 'direct' and direct_key is not null) or (kind = 'crew' and direct_key is null))
);

create table if not exists public.cw_conversation_members (
  conversation_id uuid not null references public.cw_conversations(id) on delete cascade,
  user_id uuid not null references public.cw_profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'coach', 'member')),
  status text not null default 'active' check (status in ('invited', 'active', 'left', 'declined')),
  invited_by uuid references public.cw_profiles(id) on delete set null,
  invited_at timestamptz,
  joined_at timestamptz,
  last_read_at timestamptz,
  muted boolean not null default false,
  left_at timestamptz,
  primary key (conversation_id, user_id)
);

create table if not exists public.cw_crews (
  conversation_id uuid primary key references public.cw_conversations(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  description text check (description is null or char_length(description) <= 200),
  gym text check (gym is null or char_length(gym) <= 60),
  created_at timestamptz not null default now()
);

create table if not exists public.cw_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.cw_conversations(id) on delete cascade,
  sender_id uuid not null references public.cw_profiles(id) on delete cascade,
  kind text not null default 'text' check (kind in ('text', 'workout', 'plan', 'clip', 'system')),
  body text check (body is null or char_length(body) <= 2000),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists public.cw_blocks (
  blocker uuid not null references public.cw_profiles(id) on delete cascade,
  blocked uuid not null references public.cw_profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);

create table if not exists public.cw_reports (
  id uuid primary key default gen_random_uuid(),
  reporter uuid not null references public.cw_profiles(id) on delete cascade,
  target uuid not null references public.cw_profiles(id) on delete cascade,
  reason text not null check (reason in ('harassment', 'spam', 'impersonation', 'inappropriate', 'other')),
  details text check (details is null or char_length(details) <= 1000),
  context jsonb not null default '{}'::jsonb,
  status text not null default 'open' check (status in ('open', 'reviewed', 'closed')),
  created_at timestamptz not null default now(),
  check (reporter <> target)
);

create index if not exists cw_conversation_members_user_idx
  on public.cw_conversation_members (user_id, status);
create index if not exists cw_messages_conversation_idx
  on public.cw_messages (conversation_id, created_at desc);
create index if not exists cw_messages_sender_idx
  on public.cw_messages (sender_id, created_at desc);
create index if not exists cw_reports_status_idx
  on public.cw_reports (status, created_at desc);
create index if not exists cw_blocks_blocked_idx
  on public.cw_blocks (blocked);

alter table public.cw_notifications
  add column if not exists conversation_id uuid;

alter table public.cw_notifications
  drop constraint if exists cw_notifications_type_check;
alter table public.cw_notifications
  add constraint cw_notifications_type_check
  check (type in (
    'friend_request', 'friend_accepted', 'crew_invite', 'coach_invite',
    'message', 'plan', 'nudge', 'pact'
  ));

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'cw_notifications_conversation_id_fkey'
      and conrelid = 'public.cw_notifications'::regclass
  ) then
    alter table public.cw_notifications
      add constraint cw_notifications_conversation_id_fkey
      foreign key (conversation_id) references public.cw_conversations(id) on delete cascade;
  end if;
end $$;

create index if not exists cw_notifications_conversation_idx
  on public.cw_notifications (conversation_id, user_id, created_at desc);

alter table public.cw_conversations enable row level security;
alter table public.cw_conversation_members enable row level security;
alter table public.cw_crews enable row level security;
alter table public.cw_messages enable row level security;
alter table public.cw_blocks enable row level security;
alter table public.cw_reports enable row level security;

-- ---------------------------------------------------------------------------
-- Internal helpers
-- ---------------------------------------------------------------------------

create or replace function public.cw_pair_key(a uuid, b uuid)
returns text
language sql
immutable
as $$
  select least(a::text, b::text) || ':' || greatest(a::text, b::text);
$$;

create or replace function public.cw_is_blocked(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.cw_blocks
    where (blocker = a and blocked = b) or (blocker = b and blocked = a)
  );
$$;

create or replace function public.cw_is_conversation_member(p_conversation uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.cw_conversation_members
    where conversation_id = p_conversation
      and user_id = p_user
      and status = 'active'
      and left_at is null
  );
$$;

create or replace function public.cw_can_see_conversation(p_conversation uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.cw_conversation_members
    where conversation_id = p_conversation
      and user_id = p_user
      and status in ('active', 'invited')
  );
$$;

create or replace function public.cw_can_read_message(p_conversation uuid, p_user uuid, p_created_at timestamptz)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.cw_conversation_members
    where conversation_id = p_conversation
      and user_id = p_user
      and status = 'active'
      and left_at is null
      and joined_at is not null
      and p_created_at >= joined_at
  );
$$;

create or replace function public.cw_create_direct_conversation(a uuid, b uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_key text := public.cw_pair_key(a, b);
  v_id uuid;
begin
  insert into public.cw_conversations (kind, direct_key, created_by)
  values ('direct', v_key, a)
  on conflict (direct_key) do update set updated_at = now()
  returning id into v_id;

  insert into public.cw_conversation_members
    (conversation_id, user_id, role, status, joined_at, last_read_at)
  values
    (v_id, a, 'member', 'active', now(), now()),
    (v_id, b, 'member', 'active', now(), now())
  on conflict (conversation_id, user_id) do update set
    status = 'active',
    left_at = null,
    joined_at = coalesce(cw_conversation_members.joined_at, now());

  return v_id;
end;
$$;

create or replace function public.cw_system_message(p_conversation uuid, p_sender uuid, p_body text)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.cw_messages (conversation_id, sender_id, kind, body)
  values (p_conversation, p_sender, 'system', left(p_body, 2000));
  update public.cw_conversations set updated_at = now() where id = p_conversation;
$$;

-- ---------------------------------------------------------------------------
-- Friend flow: block checks, request limits, direct-chat lifecycle
-- ---------------------------------------------------------------------------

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
  v_recent integer;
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
  if public.cw_is_blocked(v_uid, v_target) then
    return jsonb_build_object('status', 'blocked');
  end if;

  v_pair := public.cw_pair_key(v_uid, v_target);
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
  end if;

  select count(*) into v_recent
  from public.cw_friendships
  where requester = v_uid
    and status = 'pending'
    and created_at > now() - interval '1 hour';
  if v_recent >= 20 then
    raise exception 'Too many friend requests. Try again later.';
  end if;

  if v_existing.id is not null then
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
  v_conversation uuid;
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
    v_conversation := public.cw_create_direct_conversation(v_requester, v_uid);
    insert into public.cw_notifications (user_id, actor_id, type, friendship_id)
      values (v_requester, v_uid, 'friend_accepted', p_friendship);
  end if;

  return jsonb_build_object(
    'status', case when p_accept then 'accepted' else 'declined' end,
    'name', v_name,
    'conversationId', v_conversation
  );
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
  v_requester uuid;
  v_addressee uuid;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  select requester, addressee into v_requester, v_addressee
  from public.cw_friendships
  where id = p_friendship
    and status = 'accepted'
    and (requester = v_uid or addressee = v_uid)
  for update;
  if v_requester is null then
    return jsonb_build_object('status', 'not_found');
  end if;

  delete from public.cw_friendships where id = p_friendship;
  delete from public.cw_conversations
    where kind = 'direct' and direct_key = public.cw_pair_key(v_requester, v_addressee);

  return jsonb_build_object('status', 'removed');
end;
$$;

create or replace function public.cw_open_direct(p_peer uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_conversation uuid;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  if p_peer = v_uid then
    return jsonb_build_object('status', 'self');
  end if;
  if public.cw_is_blocked(v_uid, p_peer) then
    return jsonb_build_object('status', 'blocked');
  end if;
  if not exists (
    select 1 from public.cw_friendships
    where status = 'accepted' and pair_key = public.cw_pair_key(v_uid, p_peer)
  ) then
    return jsonb_build_object('status', 'not_friends');
  end if;
  v_conversation := public.cw_create_direct_conversation(v_uid, p_peer);
  return jsonb_build_object('status', 'ok', 'conversationId', v_conversation);
end;
$$;

-- ---------------------------------------------------------------------------
-- Blocks and reports
-- ---------------------------------------------------------------------------

create or replace function public.cw_block_user(p_target uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_conv record;
  v_role text;
  v_new_owner uuid;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  if p_target is null or p_target = v_uid then
    return jsonb_build_object('status', 'invalid');
  end if;

  insert into public.cw_blocks (blocker, blocked)
  values (v_uid, p_target)
  on conflict (blocker, blocked) do nothing;

  delete from public.cw_friendships
  where pair_key = public.cw_pair_key(v_uid, p_target);

  delete from public.cw_conversations
  where kind = 'direct' and direct_key = public.cw_pair_key(v_uid, p_target);

  update public.cw_conversation_members m
    set status = 'declined', left_at = now()
    where m.user_id = p_target
      and m.status = 'invited'
      and exists (
        select 1 from public.cw_conversation_members me
        where me.conversation_id = m.conversation_id
          and me.user_id = v_uid
          and me.status = 'active'
      );

  update public.cw_conversation_members m
    set status = 'declined', left_at = now()
    where m.user_id = v_uid
      and m.status = 'invited'
      and exists (
        select 1 from public.cw_conversation_members them
        where them.conversation_id = m.conversation_id
          and them.user_id = p_target
          and them.status = 'active'
      );

  for v_conv in
    select c.id
    from public.cw_conversations c
    join public.cw_conversation_members me
      on me.conversation_id = c.id and me.user_id = v_uid and me.status = 'active'
    join public.cw_conversation_members them
      on them.conversation_id = c.id and them.user_id = p_target and them.status = 'active'
    where c.kind = 'crew'
  loop
    select role into v_role
    from public.cw_conversation_members
    where conversation_id = v_conv.id and user_id = v_uid;

    update public.cw_conversation_members
      set status = 'left', left_at = now()
      where conversation_id = v_conv.id and user_id = v_uid;

    if v_role = 'owner' then
      select user_id into v_new_owner
      from public.cw_conversation_members
      where conversation_id = v_conv.id
        and status = 'active'
        and user_id <> v_uid
        and left_at is null
      order by joined_at nulls last
      limit 1;

      if v_new_owner is null then
        delete from public.cw_conversations where id = v_conv.id;
      else
        update public.cw_conversation_members
          set role = 'owner'
          where conversation_id = v_conv.id and user_id = v_new_owner;
        perform public.cw_system_message(v_conv.id, v_uid, 'A crew owner left the crew.');
      end if;
    else
      perform public.cw_system_message(v_conv.id, v_uid, 'A crew member left the crew.');
    end if;
  end loop;

  return jsonb_build_object('status', 'blocked');
end;
$$;

create or replace function public.cw_unblock_user(p_target uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  delete from public.cw_blocks where blocker = auth.uid() and blocked = p_target;
  return jsonb_build_object('status', 'unblocked');
end;
$$;

create or replace function public.cw_report_user(
  p_target uuid,
  p_reason text,
  p_details text default null,
  p_context jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_reason text := lower(trim(coalesce(p_reason, '')));
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  if p_target is null or p_target = v_uid then
    return jsonb_build_object('status', 'invalid');
  end if;
  if v_reason not in ('harassment', 'spam', 'impersonation', 'inappropriate', 'other') then
    return jsonb_build_object('status', 'invalid_reason');
  end if;
  insert into public.cw_reports (reporter, target, reason, details, context)
  values (v_uid, p_target, v_reason, left(nullif(trim(coalesce(p_details, '')), ''), 1000), coalesce(p_context, '{}'::jsonb));
  return jsonb_build_object('status', 'reported');
end;
$$;

create or replace function public.cw_rotate_friend_code()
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
  loop
    v_code := public.cw_generate_code();
    exit when not exists (select 1 from public.cw_profiles where friend_code = v_code);
  end loop;
  update public.cw_profiles set friend_code = v_code, updated_at = now() where id = v_uid;
  return jsonb_build_object('status', 'rotated', 'code', v_code);
end;
$$;

-- ---------------------------------------------------------------------------
-- Crews
-- ---------------------------------------------------------------------------

create or replace function public.cw_create_crew(
  p_name text,
  p_description text default null,
  p_gym text default null,
  p_member_ids uuid[] default '{}'::uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_name text := left(trim(coalesce(p_name, '')), 40);
  v_description text := nullif(left(trim(coalesce(p_description, '')), 200), '');
  v_gym text := nullif(left(trim(coalesce(p_gym, '')), 60), '');
  v_members uuid[];
  v_conversation uuid;
  v_member uuid;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  if char_length(v_name) < 1 then
    return jsonb_build_object('status', 'invalid_name');
  end if;

  select coalesce(array_agg(distinct x), '{}'::uuid[])
  into v_members
  from unnest(coalesce(p_member_ids, '{}'::uuid[])) as x
  where x <> v_uid;

  if cardinality(v_members) + 1 > 8 then
    return jsonb_build_object('status', 'too_many');
  end if;

  if exists (
    select 1 from unnest(v_members) as x
    where not exists (
      select 1 from public.cw_friendships f
      where f.status = 'accepted'
        and f.pair_key = public.cw_pair_key(v_uid, x)
    )
  ) then
    return jsonb_build_object('status', 'not_friends');
  end if;

  if exists (select 1 from unnest(v_members) as x where public.cw_is_blocked(v_uid, x)) then
    return jsonb_build_object('status', 'blocked');
  end if;

  insert into public.cw_conversations (kind, title, created_by)
  values ('crew', v_name, v_uid)
  returning id into v_conversation;

  insert into public.cw_crews (conversation_id, name, description, gym)
  values (v_conversation, v_name, v_description, v_gym);

  insert into public.cw_conversation_members
    (conversation_id, user_id, role, status, joined_at, last_read_at)
  values (v_conversation, v_uid, 'owner', 'active', now(), now());

  foreach v_member in array v_members loop
    insert into public.cw_conversation_members
      (conversation_id, user_id, role, status, invited_by, invited_at)
    values
      (v_conversation, v_member, 'member', 'invited', v_uid, now());

    insert into public.cw_notifications (user_id, actor_id, type, conversation_id)
    values (v_member, v_uid, 'crew_invite', v_conversation);
  end loop;

  return jsonb_build_object(
    'status', 'created',
    'conversationId', v_conversation,
    'invited', cardinality(v_members)
  );
end;
$$;

create or replace function public.cw_invite_crew_member(
  p_conversation uuid,
  p_user uuid,
  p_role text default 'member'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_role text := case when p_role = 'coach' then 'coach' else 'member' end;
  v_count integer;
  v_status text;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  if not exists (
    select 1 from public.cw_conversation_members
    where conversation_id = p_conversation and user_id = v_uid and role = 'owner' and status = 'active'
  ) then
    return jsonb_build_object('status', 'not_owner');
  end if;
  select status into v_status
  from public.cw_conversation_members
  where conversation_id = p_conversation and user_id = p_user;
  if v_status = 'active' then
    return jsonb_build_object('status', 'already_member');
  end if;
  if v_status = 'invited' then
    return jsonb_build_object('status', 'already_invited');
  end if;
  if not exists (
    select 1 from public.cw_friendships
    where status = 'accepted' and pair_key = public.cw_pair_key(v_uid, p_user)
  ) then
    return jsonb_build_object('status', 'not_friends');
  end if;
  if public.cw_is_blocked(v_uid, p_user) then
    return jsonb_build_object('status', 'blocked');
  end if;

  select count(*) into v_count
  from public.cw_conversation_members
  where conversation_id = p_conversation and status in ('active', 'invited');
  if v_count >= 8 then
    return jsonb_build_object('status', 'too_many');
  end if;

  insert into public.cw_conversation_members
    (conversation_id, user_id, role, status, invited_by, invited_at)
  values
    (p_conversation, p_user, v_role, 'invited', v_uid, now())
  on conflict (conversation_id, user_id) do update set
    role = excluded.role,
    status = 'invited',
    invited_by = excluded.invited_by,
    invited_at = now(),
    joined_at = null,
    left_at = null;

  insert into public.cw_notifications (user_id, actor_id, type, conversation_id)
  values (p_user, v_uid, case when v_role = 'coach' then 'coach_invite' else 'crew_invite' end, p_conversation);

  return jsonb_build_object('status', 'invited');
end;
$$;

create or replace function public.cw_accept_crew_invite(p_conversation uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_name text;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  if not exists (
    select 1 from public.cw_conversation_members
    where conversation_id = p_conversation and user_id = v_uid and status = 'invited'
  ) then
    return jsonb_build_object('status', 'not_found');
  end if;

  update public.cw_conversation_members
    set status = 'active', joined_at = now(), last_read_at = now(), left_at = null
    where conversation_id = p_conversation and user_id = v_uid;

  select display_name into v_name from public.cw_profiles where id = v_uid;
  perform public.cw_system_message(p_conversation, v_uid, coalesce(v_name, 'A member') || ' joined the crew.');

  return jsonb_build_object('status', 'joined');
end;
$$;

create or replace function public.cw_decline_crew_invite(p_conversation uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  update public.cw_conversation_members
    set status = 'declined', left_at = now()
    where conversation_id = p_conversation and user_id = auth.uid() and status = 'invited';
  return jsonb_build_object('status', 'declined');
end;
$$;

create or replace function public.cw_remove_crew_member(p_conversation uuid, p_user uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_name text;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  if not exists (
    select 1 from public.cw_conversation_members
    where conversation_id = p_conversation and user_id = v_uid and role = 'owner' and status = 'active'
  ) then
    return jsonb_build_object('status', 'not_owner');
  end if;
  if p_user = v_uid then
    return jsonb_build_object('status', 'owner_must_leave');
  end if;
  select display_name into v_name from public.cw_profiles where id = p_user;
  update public.cw_conversation_members
    set status = 'left', left_at = now()
    where conversation_id = p_conversation and user_id = p_user and status in ('active', 'invited');
  if found then
    perform public.cw_system_message(p_conversation, v_uid, coalesce(v_name, 'A member') || ' left the crew.');
    return jsonb_build_object('status', 'removed');
  end if;
  return jsonb_build_object('status', 'not_found');
end;
$$;

create or replace function public.cw_leave_crew(p_conversation uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_new_owner uuid;
  v_name text;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  select role into v_role
  from public.cw_conversation_members
  where conversation_id = p_conversation and user_id = v_uid and status = 'active';
  if v_role is null then
    return jsonb_build_object('status', 'not_found');
  end if;

  select display_name into v_name from public.cw_profiles where id = v_uid;

  if v_role = 'owner' then
    select user_id into v_new_owner
    from public.cw_conversation_members
    where conversation_id = p_conversation
      and status = 'active'
      and user_id <> v_uid
      and left_at is null
    order by joined_at nulls last
    limit 1;

    if v_new_owner is null then
      delete from public.cw_conversations where id = p_conversation;
      return jsonb_build_object('status', 'deleted');
    end if;

    update public.cw_conversation_members
      set role = 'owner'
      where conversation_id = p_conversation and user_id = v_new_owner;
  end if;

  update public.cw_conversation_members
    set status = 'left', left_at = now()
    where conversation_id = p_conversation and user_id = v_uid;

  perform public.cw_system_message(p_conversation, v_uid, coalesce(v_name, 'A member') || ' left the crew.');

  return jsonb_build_object('status', 'left');
end;
$$;

create or replace function public.cw_set_member_role(
  p_conversation uuid,
  p_user uuid,
  p_role text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_role text := case when p_role = 'coach' then 'coach' else 'member' end;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  if not exists (
    select 1 from public.cw_conversation_members
    where conversation_id = p_conversation and user_id = v_uid and role = 'owner' and status = 'active'
  ) then
    return jsonb_build_object('status', 'not_owner');
  end if;
  if p_user = v_uid then
    return jsonb_build_object('status', 'invalid');
  end if;
  if v_role = 'coach' and not exists (
    select 1 from public.cw_friendships
    where status = 'accepted' and pair_key = public.cw_pair_key(v_uid, p_user)
  ) then
    return jsonb_build_object('status', 'not_friends');
  end if;
  update public.cw_conversation_members
    set role = v_role
    where conversation_id = p_conversation and user_id = p_user and status = 'active';
  if found then
    return jsonb_build_object('status', 'updated', 'role', v_role);
  end if;
  return jsonb_build_object('status', 'not_found');
end;
$$;

-- ---------------------------------------------------------------------------
-- Conversation reads and messages
-- ---------------------------------------------------------------------------

create or replace function public.cw_get_conversations()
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

  select jsonb_build_object(
    'conversations', coalesce((
      select jsonb_agg(row_data order by sort_at desc)
      from (
        select
          c.updated_at as sort_at,
          jsonb_build_object(
            'id', c.id,
            'kind', c.kind,
            'title', case
              when c.kind = 'crew' then coalesce(cr.name, c.title, 'Crew')
              else coalesce((
                select p.display_name
                from public.cw_conversation_members om
                join public.cw_profiles p on p.id = om.user_id
                where om.conversation_id = c.id and om.user_id <> v_uid
                order by om.joined_at nulls last
                limit 1
              ), 'Friend')
            end,
            'peerId', case when c.kind = 'direct' then (
              select om.user_id from public.cw_conversation_members om
              where om.conversation_id = c.id and om.user_id <> v_uid
              limit 1
            ) else null end,
            'updatedAt', c.updated_at,
            'unread', (
              select count(*) from public.cw_messages msg
              where msg.conversation_id = c.id
                and msg.sender_id <> v_uid
                and msg.deleted_at is null
                and msg.created_at >= coalesce(me.last_read_at, me.joined_at, c.created_at)
                and msg.created_at >= coalesce(me.joined_at, c.created_at)
            ),
            'muted', me.muted,
            'role', me.role,
            'crew', case when c.kind = 'crew' then jsonb_build_object(
              'name', cr.name,
              'description', cr.description,
              'gym', cr.gym
            ) else null end,
            'members', coalesce((
              select jsonb_agg(jsonb_build_object(
                'id', p.id,
                'name', p.display_name,
                'avatar', p.avatar,
                'role', m.role,
                'status', m.status
              ) order by case m.role when 'owner' then 0 when 'coach' then 1 else 2 end, p.display_name)
              from public.cw_conversation_members m
              join public.cw_profiles p on p.id = m.user_id
              where m.conversation_id = c.id and m.status in ('active', 'invited')
            ), '[]'::jsonb),
            'lastMessage', (
              select jsonb_build_object(
                'id', msg.id,
                'kind', msg.kind,
                'body', case
                  when msg.deleted_at is not null then 'Message removed'
                  when msg.kind = 'text' then msg.body
                  when msg.kind = 'workout' then 'Shared a workout'
                  when msg.kind = 'plan' then 'Shared a training plan'
                  when msg.kind = 'clip' then 'Shared a clip'
                  else msg.body
                end,
                'senderName', sp.display_name,
                'createdAt', msg.created_at
              )
              from public.cw_messages msg
              left join public.cw_profiles sp on sp.id = msg.sender_id
              where msg.conversation_id = c.id
                and msg.created_at >= coalesce(me.joined_at, c.created_at)
              order by msg.created_at desc
              limit 1
            )
          ) as row_data
        from public.cw_conversations c
        join public.cw_conversation_members me
          on me.conversation_id = c.id and me.user_id = v_uid and me.status = 'active' and me.left_at is null
        left join public.cw_crews cr on cr.conversation_id = c.id
      ) conversation_rows
    ), '[]'::jsonb),
    'invites', coalesce((
      select jsonb_agg(jsonb_build_object(
        'conversationId', c.id,
        'crewName', coalesce(cr.name, 'Crew'),
        'description', cr.description,
        'gym', cr.gym,
        'role', m.role,
        'invitedBy', coalesce(p.display_name, 'Someone'),
        'createdAt', coalesce(m.invited_at, m.joined_at, c.created_at)
      ) order by coalesce(m.invited_at, c.created_at) desc)
      from public.cw_conversation_members m
      join public.cw_conversations c on c.id = m.conversation_id
      left join public.cw_crews cr on cr.conversation_id = c.id
      left join public.cw_profiles p on p.id = m.invited_by
      where m.user_id = v_uid and m.status = 'invited'
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

create or replace function public.cw_get_conversation(p_conversation uuid, p_before timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_conv public.cw_conversations;
  v_crew public.cw_crews;
  v_me public.cw_conversation_members;
  v_result jsonb;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  select * into v_me from public.cw_conversation_members
  where conversation_id = p_conversation and user_id = v_uid;
  if not found or v_me.status not in ('active', 'invited') then
    return jsonb_build_object('status', 'not_found');
  end if;
  select * into v_conv from public.cw_conversations where id = p_conversation;
  select * into v_crew from public.cw_crews where conversation_id = p_conversation;

  select jsonb_build_object(
    'status', 'ok',
    'conversation', jsonb_build_object(
      'id', v_conv.id,
      'kind', v_conv.kind,
      'title', case when v_conv.kind = 'crew' then coalesce(v_crew.name, 'Crew') else coalesce((
        select p.display_name from public.cw_conversation_members om
        join public.cw_profiles p on p.id = om.user_id
        where om.conversation_id = v_conv.id and om.user_id <> v_uid limit 1
      ), 'Friend') end,
      'peerId', case when v_conv.kind = 'direct' then (
        select om.user_id from public.cw_conversation_members om
        where om.conversation_id = v_conv.id and om.user_id <> v_uid limit 1
      ) else null end,
      'myRole', v_me.role,
      'myStatus', v_me.status,
      'muted', v_me.muted,
      'crew', case when v_conv.kind = 'crew' then jsonb_build_object(
        'name', v_crew.name, 'description', v_crew.description, 'gym', v_crew.gym
      ) else null end
    ),
    'members', case when v_me.status = 'active' then coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id,
        'name', p.display_name,
        'avatar', p.avatar,
        'role', m.role,
        'status', m.status
      ) order by case m.role when 'owner' then 0 when 'coach' then 1 else 2 end, p.display_name)
      from public.cw_conversation_members m
      join public.cw_profiles p on p.id = m.user_id
      where m.conversation_id = v_conv.id and m.status in ('active', 'invited')
    ), '[]'::jsonb) else '[]'::jsonb end,
    'invites', case when v_me.role = 'owner' then coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.display_name, 'avatar', p.avatar, 'role', m.role, 'status', m.status
      ))
      from public.cw_conversation_members m
      join public.cw_profiles p on p.id = m.user_id
      where m.conversation_id = v_conv.id and m.status = 'invited'
    ), '[]'::jsonb) else '[]'::jsonb end,
    'messages', case when v_me.status = 'active' then coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', msg.id,
        'conversationId', msg.conversation_id,
        'senderId', msg.sender_id,
        'senderName', coalesce(sp.display_name, 'Athlete'),
        'senderAvatar', sp.avatar,
        'kind', msg.kind,
        'body', msg.body,
        'payload', msg.payload,
        'createdAt', msg.created_at,
        'deletedAt', msg.deleted_at
      ) order by msg.created_at)
      from (
        select * from public.cw_messages
        where conversation_id = v_conv.id
          and (p_before is null or created_at < p_before)
          and created_at >= coalesce(v_me.joined_at, v_conv.created_at)
        order by created_at desc
        limit 50
      ) msg
      left join public.cw_profiles sp on sp.id = msg.sender_id
    ), '[]'::jsonb) else '[]'::jsonb end
  ) into v_result;

  return v_result;
end;
$$;

create or replace function public.cw_send_message(
  p_conversation uuid,
  p_body text,
  p_kind text default 'text',
  p_payload jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_body text := left(trim(coalesce(p_body, '')), 2000);
  v_kind text := coalesce(p_kind, 'text');
  v_message public.cw_messages;
  v_recent integer;
  v_member uuid;
  v_muted boolean;
  v_name text;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  if v_kind <> 'text' then
    return jsonb_build_object('status', 'unsupported_kind');
  end if;
  if char_length(v_body) < 1 then
    return jsonb_build_object('status', 'empty');
  end if;
  if not public.cw_is_conversation_member(p_conversation, v_uid) then
    return jsonb_build_object('status', 'not_found');
  end if;

  if exists (
    select 1 from public.cw_conversations c
    where c.id = p_conversation and c.kind = 'direct'
      and exists (
        select 1 from public.cw_conversation_members m
        where m.conversation_id = c.id and m.user_id <> v_uid
          and public.cw_is_blocked(v_uid, m.user_id)
      )
  ) then
    return jsonb_build_object('status', 'blocked');
  end if;

  select count(*) into v_recent
  from public.cw_messages
  where sender_id = v_uid and created_at > now() - interval '1 minute';
  if v_recent >= 30 then
    raise exception 'Slow down a moment. You can send 30 messages a minute.';
  end if;

  insert into public.cw_messages (conversation_id, sender_id, kind, body, payload)
  values (p_conversation, v_uid, 'text', v_body, coalesce(p_payload, '{}'::jsonb))
  returning * into v_message;

  update public.cw_conversations set updated_at = now() where id = p_conversation;

  select display_name into v_name from public.cw_profiles where id = v_uid;

  for v_member, v_muted in
    select user_id, muted from public.cw_conversation_members
    where conversation_id = p_conversation
      and user_id <> v_uid
      and status = 'active'
      and left_at is null
  loop
    if not v_muted and not exists (
      select 1 from public.cw_notifications
      where user_id = v_member
        and type = 'message'
        and conversation_id = p_conversation
        and read = false
        and created_at > now() - interval '10 minutes'
    ) then
      insert into public.cw_notifications (user_id, actor_id, type, conversation_id)
      values (v_member, v_uid, 'message', p_conversation);
    end if;
  end loop;

  return jsonb_build_object(
    'status', 'sent',
    'message', jsonb_build_object(
      'id', v_message.id,
      'conversationId', v_message.conversation_id,
      'senderId', v_message.sender_id,
      'senderName', coalesce(v_name, 'Athlete'),
      'kind', v_message.kind,
      'body', v_message.body,
      'payload', v_message.payload,
      'createdAt', v_message.created_at,
      'deletedAt', v_message.deleted_at
    )
  );
end;
$$;

create or replace function public.cw_mark_conversation_read(p_conversation uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  update public.cw_conversation_members
    set last_read_at = now()
    where conversation_id = p_conversation and user_id = auth.uid() and status = 'active';
  return jsonb_build_object('status', 'read');
end;
$$;

create or replace function public.cw_delete_message(p_message uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  update public.cw_messages
    set deleted_at = now(), body = null, payload = '{}'::jsonb
    where id = p_message and sender_id = auth.uid() and deleted_at is null;
  return jsonb_build_object('status', case when found then 'deleted' else 'not_found' end);
end;
$$;

-- ---------------------------------------------------------------------------
-- RLS and realtime reads
-- ---------------------------------------------------------------------------

drop policy if exists "read own conversations" on public.cw_conversations;
create policy "read own conversations"
  on public.cw_conversations for select to authenticated
  using (public.cw_can_see_conversation(id, auth.uid()));

drop policy if exists "read conversation members" on public.cw_conversation_members;
create policy "read conversation members"
  on public.cw_conversation_members for select to authenticated
  using (user_id = auth.uid() or public.cw_is_conversation_member(conversation_id, auth.uid()));

drop policy if exists "read crew details" on public.cw_crews;
create policy "read crew details"
  on public.cw_crews for select to authenticated
  using (public.cw_can_see_conversation(conversation_id, auth.uid()));

drop policy if exists "read messages in joined conversations" on public.cw_messages;
create policy "read messages in joined conversations"
  on public.cw_messages for select to authenticated
  using (public.cw_can_read_message(conversation_id, auth.uid(), created_at));

drop policy if exists "read own blocks" on public.cw_blocks;
create policy "read own blocks"
  on public.cw_blocks for select to authenticated
  using (blocker = auth.uid());

drop policy if exists "read own reports" on public.cw_reports;
create policy "read own reports"
  on public.cw_reports for select to authenticated
  using (reporter = auth.uid());

grant select on public.cw_conversations to authenticated;
grant select on public.cw_conversation_members to authenticated;
grant select on public.cw_crews to authenticated;
grant select on public.cw_messages to authenticated;
grant select on public.cw_blocks to authenticated;
grant select on public.cw_reports to authenticated;

grant execute on function public.cw_can_see_conversation(uuid, uuid) to authenticated;
grant execute on function public.cw_is_conversation_member(uuid, uuid) to authenticated;
grant execute on function public.cw_can_read_message(uuid, uuid, timestamptz) to authenticated;

-- ---------------------------------------------------------------------------
-- Permissions
-- ---------------------------------------------------------------------------

revoke all on function public.cw_pair_key(uuid, uuid) from public, anon;
revoke all on function public.cw_is_blocked(uuid, uuid) from public, anon;
revoke all on function public.cw_is_conversation_member(uuid, uuid) from public, anon;
revoke all on function public.cw_can_see_conversation(uuid, uuid) from public, anon;
revoke all on function public.cw_can_read_message(uuid, uuid, timestamptz) from public, anon;
revoke all on function public.cw_create_direct_conversation(uuid, uuid) from public, anon;
revoke all on function public.cw_system_message(uuid, uuid, text) from public, anon;

revoke all on function public.cw_send_friend_request(text) from public, anon;
revoke all on function public.cw_respond_friend_request(uuid, boolean) from public, anon;
revoke all on function public.cw_remove_friend(uuid) from public, anon;
revoke all on function public.cw_open_direct(uuid) from public, anon;
revoke all on function public.cw_block_user(uuid) from public, anon;
revoke all on function public.cw_unblock_user(uuid) from public, anon;
revoke all on function public.cw_report_user(uuid, text, text, jsonb) from public, anon;
revoke all on function public.cw_rotate_friend_code() from public, anon;
revoke all on function public.cw_create_crew(text, text, text, uuid[]) from public, anon;
revoke all on function public.cw_invite_crew_member(uuid, uuid, text) from public, anon;
revoke all on function public.cw_accept_crew_invite(uuid) from public, anon;
revoke all on function public.cw_decline_crew_invite(uuid) from public, anon;
revoke all on function public.cw_remove_crew_member(uuid, uuid) from public, anon;
revoke all on function public.cw_leave_crew(uuid) from public, anon;
revoke all on function public.cw_set_member_role(uuid, uuid, text) from public, anon;
revoke all on function public.cw_get_conversations() from public, anon;
revoke all on function public.cw_get_conversation(uuid, timestamptz) from public, anon;
revoke all on function public.cw_send_message(uuid, text, text, jsonb) from public, anon;
revoke all on function public.cw_mark_conversation_read(uuid) from public, anon;
revoke all on function public.cw_delete_message(uuid) from public, anon;

grant execute on function public.cw_send_friend_request(text) to authenticated;
grant execute on function public.cw_respond_friend_request(uuid, boolean) to authenticated;
grant execute on function public.cw_remove_friend(uuid) to authenticated;
grant execute on function public.cw_open_direct(uuid) to authenticated;
grant execute on function public.cw_block_user(uuid) to authenticated;
grant execute on function public.cw_unblock_user(uuid) to authenticated;
grant execute on function public.cw_report_user(uuid, text, text, jsonb) to authenticated;
grant execute on function public.cw_rotate_friend_code() to authenticated;
grant execute on function public.cw_create_crew(text, text, text, uuid[]) to authenticated;
grant execute on function public.cw_invite_crew_member(uuid, uuid, text) to authenticated;
grant execute on function public.cw_accept_crew_invite(uuid) to authenticated;
grant execute on function public.cw_decline_crew_invite(uuid) to authenticated;
grant execute on function public.cw_remove_crew_member(uuid, uuid) to authenticated;
grant execute on function public.cw_leave_crew(uuid) to authenticated;
grant execute on function public.cw_set_member_role(uuid, uuid, text) to authenticated;
grant execute on function public.cw_get_conversations() to authenticated;
grant execute on function public.cw_get_conversation(uuid, timestamptz) to authenticated;
grant execute on function public.cw_send_message(uuid, text, text, jsonb) to authenticated;
grant execute on function public.cw_mark_conversation_read(uuid) to authenticated;
grant execute on function public.cw_delete_message(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Backfill direct chats for friends accepted before this migration
-- ---------------------------------------------------------------------------

do $$
declare
  f record;
begin
  for f in
    select requester, addressee
    from public.cw_friendships
    where status = 'accepted'
  loop
    perform public.cw_create_direct_conversation(f.requester, f.addressee);
  end loop;
end $$;

-- Realtime message inserts. RLS still decides which rows each user can receive.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'cw_messages'
  ) then
    alter publication supabase_realtime add table public.cw_messages;
  end if;
end $$;
