-- Réveille le robot toutes les 5 minutes : le planificateur de GitHub saute la plupart des passages.
-- Avant : ranger la clé GitHub dans Vault sous le nom « github_robot » (ce dépôt seulement, permission Actions : lecture et écriture).
-- À exécuter une fois dans l'éditeur SQL de Supabase. Aucune clé n'est écrite ici.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule('reveil-robot', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://api.github.com/repos/yannsiaka1/veille-animation-3d/actions/workflows/robot.yml/dispatches',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || decrypted_secret,
      'Accept', 'application/vnd.github+json',
      'Content-Type', 'application/json',
      'User-Agent', 'veille-animation-3d'),
    body := '{"ref": "main"}'::jsonb)
  from vault.decrypted_secrets where name = 'github_robot'
$$);

-- L'historique des réveils n'est gardé que 7 jours.
select cron.schedule('menage-reveil', '0 4 * * *', $$ delete from cron.job_run_details where end_time < now() - interval '7 days' $$);
