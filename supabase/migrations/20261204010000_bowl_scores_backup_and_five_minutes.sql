-- Bowl Pool scores (owner, 2026-12-03): a second source, and as quick as the NFL's.
--
-- 1. A final ESPN calls is saved once CollegeFootballData has the same game final with the same score. espn_final_seen_at keeps when ESPN
--    first said final, so a backup that never has it lets ESPN's score stand alone after 30 minutes (the worker's BACKUP_WAIT_MINUTES), and a
--    disagreement waits for the Commissioner. A run where ESPN takes its final back clears it.
-- 2. The worker is checked every five minutes, as the NFL score worker is: every five minutes while a bowl is on or waiting for its final,
--    every fifteen on a bowl day before its kickoff, hourly in the month before the first bowl, daily otherwise. Each step is a little under its
--    nominal length so a tick that runs a moment early is not skipped (a dispatch every 15 minutes could slip to 30).

alter table public.bowl_pool_games add column if not exists espn_final_seen_at timestamptz;
comment on column public.bowl_pool_games.espn_final_seen_at is 'When ESPN first called this game final while it waited for the score backup to agree (cleared if ESPN takes it back).';

create or replace function public.bowl_sync_interval(target_season_id uuid, evaluated_at timestamptz default clock_timestamp())
returns interval
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select case
    when season.status = 'complete' or season.first_kickoff_at is null then interval '24 hours'
    when season.first_kickoff_at > evaluated_at then
      case when season.first_kickoff_at <= evaluated_at + interval '30 days' then interval '55 minutes' else interval '24 hours' end
    -- A bowl kicked off and not yet final (or not yet marked live): every five minutes, as the NFL's scores.
    when exists (
      select 1 from public.bowl_pool_games game
      where game.season_id = season.id and game.status in ('scheduled', 'live') and game.kickoff_at <= evaluated_at
    ) then interval '4 minutes 30 seconds'
    when exists (
      select 1 from public.bowl_pool_games game
      where game.season_id = season.id and game.status in ('scheduled', 'live')
    ) then interval '14 minutes 30 seconds'
    else interval '24 hours'
  end
  from public.bowl_pool_seasons season
  where season.id = target_season_id;
$$;

revoke all on function public.bowl_sync_interval(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.bowl_sync_interval(uuid, timestamptz) to service_role;

create or replace function public.dispatch_bowl_sync_if_due()
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, net, vault
as $$
declare
  season_year_value integer := extract(year from (clock_timestamp() at time zone 'America/New_York'))::integer;
  season_month integer := extract(month from (clock_timestamp() at time zone 'America/New_York'))::integer;
  season_row public.bowl_pool_seasons%rowtype;
  min_interval interval;
  shared_secret text;
  request_id bigint;
  evaluated_at timestamptz := clock_timestamp();
begin
  if season_month < 8 then season_year_value := season_year_value - 1; end if;
  if not pg_try_advisory_xact_lock(7026, 928) then return false; end if;

  insert into public.bowl_pool_seasons (season_year, player_visible_at)
  values (season_year_value, make_timestamptz(season_year_value, 12, 7, 8, 0, 0, 'UTC'))
  on conflict (season_year) do nothing;

  if not public.bowl_window_open(evaluated_at) then return false; end if;

  select * into season_row from public.bowl_pool_seasons
  where season_year = season_year_value for update;

  min_interval := public.bowl_sync_interval(season_row.id, evaluated_at);

  if season_row.last_sync_dispatched_at is not null
    and season_row.last_sync_dispatched_at > evaluated_at - min_interval then
    return false;
  end if;

  select decrypted_secret into shared_secret
  from vault.decrypted_secrets where name = 'cron_secret' limit 1;
  if coalesce(shared_secret, '') = '' then raise exception 'The automation secret is missing.'; end if;
  request_id := net.http_post(
    url := 'https://pickemjb.vercel.app/api/cron/sync-bowl-scores',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || shared_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
  if request_id is null then return false; end if;
  update public.bowl_pool_seasons set last_sync_dispatched_at = evaluated_at where id = season_row.id;
  return true;
end;
$$;

revoke all on function public.dispatch_bowl_sync_if_due() from public, anon, authenticated;
grant execute on function public.dispatch_bowl_sync_if_due() to service_role;

-- Production exposes pg_cron helper functions; isolated rehearsal databases do not.
do $migration$
declare
  job record;
begin
  for job in select jobid from cron.job where jobname in (
    'refresh-bowl-pool-every-fifteen-minutes',
    'refresh-bowl-pool-every-five-minutes'
  ) loop
    if to_regprocedure('cron.unschedule(integer)') is not null then
      perform cron.unschedule(job.jobid::integer);
    elsif to_regprocedure('cron.unschedule(bigint)') is not null then
      perform cron.unschedule(job.jobid);
    end if;
  end loop;

  if to_regprocedure('cron.schedule(text,text,text)') is not null then
    perform cron.schedule('refresh-bowl-pool-every-five-minutes', '*/5 * * * *', 'select public.dispatch_bowl_sync_if_due();');
  elsif to_regprocedure('cron.schedule(text,text)') is not null then
    perform cron.schedule('*/5 * * * *', 'select public.dispatch_bowl_sync_if_due();');
  end if;
end
$migration$;

-- Preflight expects the five-minute Bowl Pool gate.
create or replace function public.automation_preflight()
returns table(check_id text, label text, passed boolean, detail text)
language sql security definer set search_path = public, cron, vault, pg_catalog as $$
  with required_jobs(job_name, job_label, expected_schedule, expected_marker, helper_name) as (
    values
      ('lock-official-lines-every-minute', 'Official line lock: gated every minute', '* * * * *', 'dispatch_line_lock_if_due', 'dispatch_line_lock_if_due'),
      ('refresh-nfl-schedule-and-spreads-prelock-early', 'Pre-lock spread refresh (daylight-safe)', '0 11 * 1,2,8,9,10,11,12 *', '/api/admin/import-games', null::text),
      ('refresh-nfl-schedule-and-spreads-prelock-standard', 'Pre-lock spread refresh (standard-safe)', '0 12 * 1,2,8,9,10,11,12 *', '/api/admin/import-games', null::text),
      ('refresh-final-nfl-scores-every-five-minutes', 'Final score worker: gated every five minutes', '*/5 * * * *', 'dispatch_score_sync_if_due', 'dispatch_score_sync_if_due'),
      ('refresh-bowl-pool-every-five-minutes', 'Bowl Pool adaptive dispatch gate (5-minute ceiling)', '*/5 * * * *', 'dispatch_bowl_sync_if_due', 'dispatch_bowl_sync_if_due'),
      ('send-pickem-browser-reminders-every-five-minutes', 'Reminder delivery: gated every five minutes', '*/5 * * * *', 'dispatch_reminders_if_due', 'dispatch_reminders_if_due'),
      ('reconcile-pickem-email-schedule-every-thirty-minutes', 'Email schedule reconciliation every thirty minutes', '5,35 * * * *', '/api/cron/maintain-reminders', null::text),
      ('bootstrap-full-nfl-season-daily', 'Automatic preseason schedule bootstrap', '15 12 * 8,9 *', '/api/cron/bootstrap-season', null::text),
      ('pickem-operations-watchdog-every-fifteen-minutes', 'Operations watchdog every fifteen minutes', '*/15 * * * *', '/api/cron/watchdog', null::text)
  ), inspected as (
    select required_jobs.*,
      exists (
        select 1 from cron.job
        where jobname = required_jobs.job_name and active
          and schedule = required_jobs.expected_schedule
          and command like '%' || required_jobs.expected_marker || '%'
          and (
            (required_jobs.helper_name is null and command like '%Authorization%' and command like '%cron_secret%')
            or exists (
              select 1 from pg_catalog.pg_proc helper
              where helper.pronamespace = 'public'::regnamespace
                and helper.proname = required_jobs.helper_name
                and pg_catalog.pg_get_functiondef(helper.oid) like '%net.http_post%'
                and pg_catalog.pg_get_functiondef(helper.oid) like '%decrypted_secrets%'
            )
          )
      ) as is_correct
    from required_jobs
  )
  select 'cron-' || job_name, job_label, is_correct,
    case when is_correct then 'Active with the expected cadence, gate, endpoint, and Vault authorization.'
      else 'Missing, inactive, or different from the required cadence, gate, endpoint, or authorization.' end
  from inspected
  union all
  select 'cron-secret', 'Supabase Vault automation secret',
    exists(select 1 from vault.decrypted_secrets where name = 'cron_secret' and decrypted_secret <> ''),
    case when exists(select 1 from vault.decrypted_secrets where name = 'cron_secret' and decrypted_secret <> '')
      then 'Supabase has a non-empty cron_secret for scheduled requests.'
      else 'The vault secret cron_secret is missing or empty.' end;
$$;

revoke all on function public.automation_preflight() from public, anon, authenticated;
grant execute on function public.automation_preflight() to service_role;
