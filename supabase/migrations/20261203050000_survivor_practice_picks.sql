-- The Commissioner's Survivor practice ticket (owner, 2026-12-03: "dummy survivor tickets each week acting as though i was still alive...
-- i just need to test it"). One team straight up a week, each team once a season, locked at its kickoff, exactly as Survivor, but kept
-- apart from the pool: nothing here is read by Survivor, the standings, the emails or any other player. The practice player never goes out.
create table public.survivor_practice_picks (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.players(id) on delete cascade,
  scoring_period_id uuid not null references public.scoring_periods(id) on delete cascade,
  game_id uuid not null references public.games(id) on delete cascade,
  team_id uuid not null references public.teams(id),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  unique (player_id, scoring_period_id)
);
alter table public.survivor_practice_picks enable row level security;
revoke all on table public.survivor_practice_picks from public, anon, authenticated;
grant all privileges on public.survivor_practice_picks to service_role;

-- Save (or change) this week's practice team, with Survivor's own rules: a regular week, a team in one of its games, a game that has not
-- kicked off, the week's earlier practice team not yet kicked off either, and a team not already used in another week of the same season.
create or replace function public.save_survivor_practice_pick(target_player_id uuid, target_period_id uuid, target_game_id uuid, target_team_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  period_row public.scoring_periods%rowtype;
  game_row public.games%rowtype;
  current_row public.survivor_practice_picks%rowtype;
  current_game public.games%rowtype;
begin
  select * into period_row from public.scoring_periods where id = target_period_id;
  if not found or period_row.period_type <> 'regular' then raise exception 'Survivor practice is for regular-season weeks.'; end if;
  select * into game_row from public.games where id = target_game_id and scoring_period_id = target_period_id;
  if not found then raise exception 'That game is not in this week.'; end if;
  if target_team_id not in (game_row.away_team_id, game_row.home_team_id) then raise exception 'That team is not in this game.'; end if;
  if game_row.status <> 'scheduled' or game_row.kickoff_at <= clock_timestamp() then raise exception 'That game has already kicked off.'; end if;

  select * into current_row from public.survivor_practice_picks
  where player_id = target_player_id and scoring_period_id = target_period_id for update;
  if found and current_row.team_id = target_team_id and current_row.game_id = target_game_id then return; end if;
  if found then
    select * into current_game from public.games where id = current_row.game_id;
    if current_game.status <> 'scheduled' or current_game.kickoff_at <= clock_timestamp() then
      raise exception 'This week''s practice team has already kicked off.';
    end if;
  end if;

  if exists (
    select 1 from public.survivor_practice_picks p join public.scoring_periods sp on sp.id = p.scoring_period_id
    where p.player_id = target_player_id and p.team_id = target_team_id and p.scoring_period_id <> target_period_id
      and sp.season_id = period_row.season_id
  ) then raise exception 'You already used that team this season.'; end if;

  insert into public.survivor_practice_picks (player_id, scoring_period_id, game_id, team_id)
  values (target_player_id, target_period_id, target_game_id, target_team_id)
  on conflict (player_id, scoring_period_id) do update set game_id = excluded.game_id, team_id = excluded.team_id, updated_at = clock_timestamp();
end; $$;

revoke all on function public.save_survivor_practice_pick(uuid, uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.save_survivor_practice_pick(uuid, uuid, uuid, uuid) to service_role;
