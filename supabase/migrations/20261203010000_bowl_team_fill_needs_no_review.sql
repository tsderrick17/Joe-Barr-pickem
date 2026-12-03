-- Owner (2026-12-02): ESPN filling in a bowl's teams (Team TBD -> a real team) is expected, not a change to review. Around the bowl
-- announcements it would put some 46 "1:30 PM -> 1:30 PM" cards in Fix a bowl. Only a kickoff move, or a team that was already set being
-- replaced, is logged for the Commissioner now.
create or replace function public.audit_bowl_schedule_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.kickoff_at is distinct from new.kickoff_at
    or (old.away_team_id is not null and old.away_team_id is distinct from new.away_team_id)
    or (old.home_team_id is not null and old.home_team_id is distinct from new.home_team_id) then
    insert into bowl_pool_schedule_changes(game_id, old_kickoff_at, new_kickoff_at, old_away_team_id, new_away_team_id, old_home_team_id, new_home_team_id)
    values(old.id, old.kickoff_at, new.kickoff_at, old.away_team_id, new.away_team_id, old.home_team_id, new.home_team_id);
  end if;
  return new;
end; $$;

-- A fill-in already waiting for review (the Puerto Rico Bowl's teams, 2026-12-03) is one the new rule would never have logged: mark it reviewed.
update public.bowl_pool_schedule_changes
set reviewed_at = now()
where reviewed_at is null
  and reason is null
  and old_kickoff_at is not distinct from new_kickoff_at
  and (old_away_team_id is null or old_away_team_id is not distinct from new_away_team_id)
  and (old_home_team_id is null or old_home_team_id is not distinct from new_home_team_id);
