-- Off-season mode for the watchdog (automation audit 2026-12-06, item 6; owner 2026-12-11 "do off-season mode").
-- In season it still runs every fifteen minutes. From the moment the Super Bowl is graded until August 1 (season_phase() = 'off_season')
-- only the run on the hour calls Vercel: about 4,300 calls from February to July instead of about 17,000. The public heartbeat
-- (/api/health/automation) allows 75 minutes instead of 35 in the off-season, so the uptime monitor does not raise a false alarm.
do $migration$
declare
  job record;
  watchdog_command text := $job$select net.http_post(
    url := 'https://pickemjb.vercel.app/api/cron/watchdog',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret' limit 1)
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  ) where public.season_phase() = 'in_season'
     or extract(minute from (clock_timestamp() at time zone 'UTC')) < 5;$job$;
begin
  if to_regnamespace('cron') is null then
    return;
  end if;
  for job in select jobid from cron.job where jobname = 'pickem-operations-watchdog-every-fifteen-minutes' loop
    if to_regprocedure('cron.unschedule(integer)') is not null then
      perform cron.unschedule(job.jobid::integer);
    elsif to_regprocedure('cron.unschedule(bigint)') is not null then
      perform cron.unschedule(job.jobid);
    end if;
  end loop;
  if to_regprocedure('cron.schedule(text,text,text)') is not null then
    perform cron.schedule('pickem-operations-watchdog-every-fifteen-minutes', '*/15 * * * *', watchdog_command);
  end if;
end;
$migration$;
