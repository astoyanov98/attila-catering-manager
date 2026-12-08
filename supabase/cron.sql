-- Пуска изпращането на напомнянията на всеки 5 минути.
-- Преди това: Database → Extensions → включете pg_cron и pg_net.
-- Тайната catering_push_cron_secret е във Vault (виж vault.sql). Заменете YOUR-PROJECT.

select cron.schedule('catering-reminders', '*/5 * * * *', $job$
  select net.http_post(
    url := 'https://YOUR-PROJECT.supabase.co/functions/v1/catering-reminders',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-push-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'catering_push_cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
$job$);
