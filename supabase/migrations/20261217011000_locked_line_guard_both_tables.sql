-- Competition parity audit (2026-12-17), follow-up to 20261217010000: the locked-line guard compared a source_spread column that NFL lines
-- (game_lines) do not have, so any update to an NFL line failed with 'record "new" has no field "source_spread"'. The guard now reads each
-- field through jsonb, so a missing column is null on both sides. 20261217010000 carries the same corrected body for a fresh database.
create or replace function public.protect_locked_line()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  -- Read through jsonb so one function serves both tables: NFL lines have no source_spread, which then reads as null on both sides.
  if old.locked_at is not null
    and coalesce(current_setting('pickem.line_correction', true), '') <> 'on'
    and exists (
      select 1 from unnest(array['favorite_team_id', 'source_spread', 'locked_spread', 'source', 'source_captured_at', 'locked_at']) as field(name)
      where to_jsonb(new) -> field.name is distinct from to_jsonb(old) -> field.name
    ) then
    raise exception 'A locked line cannot be changed.';
  end if;
  return new;
end;
$$;
