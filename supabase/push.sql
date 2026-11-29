-- CORNERWORK Web Push subscriptions.
-- Run this after social.sql and chat.sql in the Supabase SQL Editor.

create table if not exists public.cw_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.cw_profiles(id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (endpoint)
);

create index if not exists cw_push_subscriptions_user_idx
  on public.cw_push_subscriptions (user_id, last_seen_at desc);

alter table public.cw_push_subscriptions enable row level security;

drop policy if exists "manage own push subscriptions" on public.cw_push_subscriptions;
create policy "manage own push subscriptions"
  on public.cw_push_subscriptions for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

grant select, insert, update, delete on public.cw_push_subscriptions to authenticated;
