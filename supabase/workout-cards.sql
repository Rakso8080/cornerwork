-- CORNERWORK shared workout and plan cards
-- Run after supabase/chat.sql. Replaces the sender to allow the two card kinds.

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
  if v_kind not in ('text', 'workout', 'plan') then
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
  values (p_conversation, v_uid, v_kind, v_body, coalesce(p_payload, '{}'::jsonb))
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

revoke all on function public.cw_send_message(uuid, text, text, jsonb) from public, anon;
grant execute on function public.cw_send_message(uuid, text, text, jsonb) to authenticated;
