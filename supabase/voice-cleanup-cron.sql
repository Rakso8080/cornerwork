-- Daily private voice-note cleanup. Requires:
--   1. supabase/voice-notes.sql applied
--   2. the voice-cleanup edge function deployed
--   3. vault secret cw_voice_cleanup_secret set to the function's webhook secret
-- The secret is read from Vault at runtime, never stored in this file.

do $$
begin
  perform cron.unschedule('cw-voice-cleanup');
exception when others then
  null;
end $$;

select cron.schedule(
  'cw-voice-cleanup',
  '25 3 * * *',
  $$
  select net.http_post(
    url := 'https://mmydloumogiswqznrngh.supabase.co/functions/v1/voice-cleanup',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-webhook-secret', (
        select decrypted_secret from vault.decrypted_secrets
        where name = 'cw_voice_cleanup_secret'
      )
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
  $$
);
