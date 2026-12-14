-- International public notices use the same shared, service-only feed as UK
-- procurement. The separate workspace ownership constraint remains in place.
alter table public.radar_opportunities
  drop constraint if exists radar_opportunities_source_check,
  add constraint radar_opportunities_source_check
    check (source in ('uk-ft', 'ted', 'pncp', 'manual'));
