-- CORNERWORK notification controls
-- Run after supabase/chat.sql. Safe to run again.

create or replace function public.cw_set_conversation_muted(
  p_conversation uuid,
  p_muted boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_updated integer;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;

  update public.cw_conversation_members
    set muted = coalesce(p_muted, false)
    where conversation_id = p_conversation
      and user_id = v_uid
      and status = 'active'
      and left_at is null;

  get diagnostics v_updated = row_count;
  if v_updated = 0 then
    return jsonb_build_object('status', 'not_found');
  end if;

  return jsonb_build_object('status', 'updated', 'muted', coalesce(p_muted, false));
end;
$$;

revoke all on function public.cw_set_conversation_muted(uuid, boolean) from public;
revoke all on function public.cw_set_conversation_muted(uuid, boolean) from anon;
grant execute on function public.cw_set_conversation_muted(uuid, boolean) to authenticated;
