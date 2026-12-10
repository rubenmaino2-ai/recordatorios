-- Reloj de avisos: cada minuto llama a /api/avisos de la app.
-- El secreto NO va en el repo: se guarda aparte en Vault con
--   select vault.create_secret('<CRON_SECRET>', 'recordatorios_cron_secret', 'Bearer de /api/avisos');
-- y es el mismo valor que CRON_SECRET en Vercel.

create extension if not exists pg_net;

select cron.schedule(
  'recordatorios-avisos',
  '* * * * *',
  $$
  select net.http_post(
    url := 'https://recordatorios.resortesnv.com.ar/api/avisos',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'recordatorios_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
  $$
);
