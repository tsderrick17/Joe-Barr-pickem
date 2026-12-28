-- Each player's Pick'em wins this season, one row a player: the quick look that says whether anyone can be out yet (owner, 2026-12-28),
-- without reading a season of picks on every Slate.
create or replace function public.pickem_season_win_totals(target_season_id uuid)
returns table(player_id uuid, wins integer)
language sql
stable
security definer
set search_path = public
as $$
  select player.id, count(pick.id) filter (where period.id is not null)::integer
  from public.players player
  left join public.picks pick on pick.player_id = player.id and pick.result = 'win'
  left join public.scoring_periods period on period.id = pick.scoring_period_id and period.season_id = target_season_id
  where player.active
  group by player.id;
$$;
revoke all on function public.pickem_season_win_totals(uuid) from public, anon, authenticated;
grant execute on function public.pickem_season_win_totals(uuid) to service_role;
