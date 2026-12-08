-- Secrets for the catering Edge Functions are kept in Supabase Vault (not in Git).
-- Already set up in production. To set them on a new project, create these Vault secrets:
--   catering_vapid_public, catering_vapid_private, catering_vapid_subject (mailto:...),
--   catering_push_cron_secret (32+ chars), catering_inbound_secret (24+ chars)
-- Optional for confirmation emails: catering_resend_api_key, catering_email_from, catering_email_reply_to
--   select vault.create_secret('VALUE', 'NAME');
create or replace function public.catering_function_config() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(name, decrypted_secret), '{}'::jsonb)
  from vault.decrypted_secrets where name like 'catering\_%';
$$;
revoke all on function public.catering_function_config() from public, anon, authenticated;
grant execute on function public.catering_function_config() to service_role;
