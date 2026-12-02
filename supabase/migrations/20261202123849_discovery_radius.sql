-- Existing searches had provider-dependent coverage. Keep their seen listings
-- and re-establish the first baseline for each source at the new default.
alter table public.discovery_markets
  add column radius_km integer not null default 15
  constraint discovery_market_radius_allowed check (radius_km in (5, 10, 15, 25, 50));

create unique index discovery_market_radius_unique
  on public.discovery_markets(workspace_id, lower(industry), lower(city), country, radius_km);
drop index public.discovery_market_unique;

update public.discovery_markets
set baseline_sources = '{}', new_count = 0, last_checked_at = null,
    next_check_at = case when lease is null then next_check_at else now() end,
    lease = null;

create function public.watch_discovery_market(
  wid uuid, niche text, locality text, nation text, distance_km integer, baseline jsonb
) returns uuid language plpgsql set search_path = '' as $$
declare
  mid uuid;
  slots integer;
  observed timestamptz;
begin
  if distance_km is null or distance_km not in (5, 10, 15, 25, 50) then
    raise exception 'Invalid discovery radius';
  end if;
  perform 1 from public.workspaces where id = wid for update;
  slots := least(5, (public.active_plan(wid)).discovery_limit);
  if slots = 0 then raise exception 'Discovery watches require paid access'; end if;
  select id into mid from public.discovery_markets
    where workspace_id = wid and lower(industry) = lower(niche) and lower(city) = lower(locality)
      and country = nation and radius_km = distance_km;
  if found then return mid; end if;
  if (select count(*) from public.discovery_markets where workspace_id = wid) >= slots then
    raise exception 'Discovery watch limit reached';
  end if;
  insert into public.discovery_markets(workspace_id, industry, city, country, radius_km)
    values(wid, niche, locality, nation, distance_km) returning id into mid;
  if jsonb_array_length(baseline) > 0 and not exists (
    select from jsonb_array_elements(baseline) as source(item)
    where (item->'market'->'radiusKm') is distinct from to_jsonb(distance_km)
      or lower(item->'market'->>'industry') is distinct from lower(niche)
      or lower(item->'market'->>'city') is distinct from lower(locality)
      or (item->'market'->>'country') is distinct from nation
  ) then
    insert into public.discovery_market_hits(market_id, listing_id, opportunity, is_new, first_seen_at)
      select mid, item->>'id', item, false, (item->>'checkedAt')::timestamptz
      from jsonb_array_elements(baseline) as source(item) on conflict do nothing;
    select min(first_seen_at) into observed from public.discovery_market_hits where market_id = mid;
    update public.discovery_markets set last_checked_at = observed, next_check_at = observed + interval '7 days',
      baseline_sources = array(select distinct item->>'source' from jsonb_array_elements(baseline) as source(item))
      where id = mid;
  end if;
  return mid;
end $$;

-- Requests from clients deployed before the radius picker use the default.
create or replace function public.watch_discovery_market(
  wid uuid, niche text, locality text, nation text, baseline jsonb default '[]'::jsonb
) returns uuid language sql set search_path = '' as $$
  select public.watch_discovery_market(wid, niche, locality, nation, 15, baseline);
$$;

-- A worker must understand the radius before it can take the lease. During a
-- rolling deployment, the previous scheduler already skips unavailable RPCs.
alter function public.claim_discovery_market() rename to claim_discovery_market_radius;
create or replace function public.claim_discovery_market_radius() returns jsonb
  language plpgsql set search_path = '' as $$
declare market public.discovery_markets;
begin
  select m.* into market from public.discovery_markets m
    join public.workspaces w on w.id = m.workspace_id join public.profiles p on p.id = w.owner_id
    where m.next_check_at <= now() and not p.suspended and (public.active_plan(w.id)).discovery_limit > 0
    order by m.next_check_at, m.id limit 1 for update of m skip locked;
  if not found then return null; end if;
  update public.discovery_markets set lease = gen_random_uuid(), next_check_at = now() + interval '1 day'
    where id = market.id returning * into market;
  return jsonb_build_object('id', market.id, 'wid', market.workspace_id, 'ticket', market.lease,
    'industry', market.industry, 'city', market.city, 'country', market.country, 'radiusKm', market.radius_km);
end $$;

revoke all on function public.watch_discovery_market(uuid,text,text,text,integer,jsonb)
  from public, anon, authenticated;
grant execute on function public.watch_discovery_market(uuid,text,text,text,integer,jsonb)
  to service_role;
