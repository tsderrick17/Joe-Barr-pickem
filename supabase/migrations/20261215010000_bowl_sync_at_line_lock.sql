-- The Bowl worker also locks each game's line on game day, and the "Bowl Pool lines are set" email waits until the day's lines are locked.
-- Before the first bowl the worker ran only every 55 minutes, so on the first game day (2026-12-15) the 8 AM lock, and the email with it,
-- waited up to an hour and the watchdog raised "a scheduled pool message is stuck" at 30 minutes. Now, whenever a bowl still to kick off
-- has reached its line-lock time without a locked line, the worker runs every five minutes until it is locked; otherwise as before.
create or replace function public.bowl_sync_interval(target_season_id uuid, evaluated_at timestamptz default clock_timestamp())
returns interval
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select case
    when season.status = 'complete' or season.first_kickoff_at is null then interval '24 hours'
    -- A line due to lock and not locked yet: every five minutes, so the line and the day's email go out on time.
    when exists (
      select 1 from public.bowl_pool_games game
      where game.season_id = season.id and game.status = 'scheduled' and game.line_lock_at <= evaluated_at
        and not exists (select 1 from public.bowl_pool_game_lines line where line.game_id = game.id and line.locked_at is not null)
    ) then interval '4 minutes 30 seconds'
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
