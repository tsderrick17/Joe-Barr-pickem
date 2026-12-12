-- The clubhouse opens itself to every player on August 1, 2027 at 3 AM Eastern (audit O2), the way the Bowl Pool opens on its day.
-- The Commissioner's switch stays as an override: clubhouse_open is now null for "follow the date" (the default), true to open it now,
-- false to hold it closed after the date. The switch has never been turned on, so the stored "off" becomes "follow the date".
alter table public.pool_settings alter column clubhouse_open drop not null;
alter table public.pool_settings alter column clubhouse_open set default null;
update public.pool_settings set clubhouse_open = null where clubhouse_open = false;
