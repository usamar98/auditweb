-- A business can be worth pitching even when the directory lists no website.
create table public.discovery_saved (
  workspace_id uuid not null references public.workspaces on delete cascade,
  listing_id text not null,
  opportunity jsonb not null check (jsonb_typeof(opportunity) = 'object'),
  prospect_id uuid,
  created_at timestamptz not null default now(),
  primary key (workspace_id, listing_id),
  foreign key (workspace_id, prospect_id) references public.prospects(workspace_id, id) on delete cascade
);
create index discovery_saved_recent on public.discovery_saved(workspace_id, created_at desc);
create index discovery_saved_prospect on public.discovery_saved(workspace_id, prospect_id);

create table public.discovery_markets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces on delete cascade,
  industry text not null, city text not null, country text not null,
  created_at timestamptz not null default now(),
  next_check_at timestamptz not null default now(),
  last_checked_at timestamptz,
  baseline_sources text[] not null default '{}',
  last_error text,
  new_count int not null default 0,
  lease uuid
);
create unique index discovery_market_unique on public.discovery_markets(workspace_id, lower(industry), lower(city), country);
create index discovery_markets_due on public.discovery_markets(next_check_at);

create table public.discovery_market_hits (
  market_id uuid not null references public.discovery_markets on delete cascade,
  listing_id text not null,
  opportunity jsonb not null,
  first_seen_at timestamptz not null default now(),
  is_new boolean not null,
  primary key (market_id, listing_id)
);
create index discovery_market_feed on public.discovery_market_hits(market_id, first_seen_at desc) where is_new;

-- Reads and writes are served only through authenticated, workspace-scoped application actions.
alter table public.discovery_saved enable row level security;
alter table public.discovery_markets enable row level security;
alter table public.discovery_market_hits enable row level security;
revoke all on public.discovery_saved, public.discovery_markets, public.discovery_market_hits from public, anon, authenticated;
grant select,insert,update,delete on public.discovery_saved, public.discovery_markets, public.discovery_market_hits to service_role;

-- Existing manual/CSV additions and discovery saves share the same prospect allowance.
create function private.discovery_prospect_slot() returns trigger language plpgsql set search_path='' as $$
declare no_site_count int;
begin
  perform 1 from public.workspaces where id=new.workspace_id for update;
  select count(*) into no_site_count from public.discovery_saved where workspace_id=new.workspace_id and prospect_id is null;
  if no_site_count>0 and no_site_count+(select count(*) from public.prospects where workspace_id=new.workspace_id) >= (public.active_plan(new.workspace_id)).prospect_limit then
    raise exception 'Prospect limit reached';
  end if;
  return new;
end $$;
revoke all on function private.discovery_prospect_slot() from public,anon,authenticated;
grant execute on function private.discovery_prospect_slot() to service_role;
create trigger reserve_discovery_prospect_slot before insert on public.prospects for each row execute function private.discovery_prospect_slot();

create function public.save_discovery_opportunity(wid uuid, item jsonb) returns jsonb language plpgsql set search_path='' as $$
declare old public.discovery_saved; pid uuid; existing_date timestamptz;
begin
  perform 1 from public.workspaces where id=wid for update;
  select * into old from public.discovery_saved where workspace_id=wid and listing_id=item->>'id';
  pid:=old.prospect_id;
  if old.listing_id is not null then
    existing_date:=(old.opportunity->>'checkedAt')::timestamptz;
    if existing_date >= (item->>'checkedAt')::timestamptz then
      return jsonb_build_object('id',old.listing_id,'prospectId',pid);
    end if;
  end if;
  if item->>'url' is not null and (pid is null or not exists(
    select 1 from public.prospects p where p.workspace_id=wid and p.id=pid and p.url=item->>'url'
  )) then
    -- Free up a previous no-site shortlist slot before promoting the lead to a prospect.
    delete from public.discovery_saved where workspace_id=wid and listing_id=item->>'id';
    pid:=public.add_prospect(wid,jsonb_build_object('url',item->>'url','name',item->>'name','industry',item->>'industry','location',item->>'location','source',item->>'source'));
  elsif pid is null and old.listing_id is null then
    if (select count(*) from public.prospects where workspace_id=wid)+(select count(*) from public.discovery_saved where workspace_id=wid and prospect_id is null) >= (public.active_plan(wid)).prospect_limit then
      raise exception 'Prospect limit reached';
    end if;
  end if;
  insert into public.discovery_saved(workspace_id,listing_id,opportunity,prospect_id,created_at)
    values(wid,item->>'id',item,pid,coalesce(old.created_at,now()))
    on conflict(workspace_id,listing_id) do update set opportunity=excluded.opportunity,prospect_id=excluded.prospect_id;
  return jsonb_build_object('id',item->>'id','prospectId',pid);
end $$;

create function public.watch_discovery_market(wid uuid, niche text, locality text, nation text, baseline jsonb default '[]'::jsonb) returns uuid language plpgsql set search_path='' as $$
declare mid uuid; slots int; observed timestamptz;
begin
  perform 1 from public.workspaces where id=wid for update;
  slots:=least(5,(public.active_plan(wid)).discovery_limit);
  if slots=0 then raise exception 'Discovery watches require paid access'; end if;
  select id into mid from public.discovery_markets where workspace_id=wid and lower(industry)=lower(niche) and lower(city)=lower(locality) and country=nation;
  if found then return mid; end if;
  if (select count(*) from public.discovery_markets where workspace_id=wid)>=slots then raise exception 'Discovery watch limit reached'; end if;
  insert into public.discovery_markets(workspace_id,industry,city,country) values(wid,niche,locality,nation) returning id into mid;
  if jsonb_array_length(baseline) > 0 then
    -- An interactive search already paid for and verified these observations.
    insert into public.discovery_market_hits(market_id,listing_id,opportunity,is_new,first_seen_at)
      select mid,item->>'id',item,false,(item->>'checkedAt')::timestamptz from jsonb_array_elements(baseline) as source(item)
      on conflict do nothing;
    select min(first_seen_at) into observed from public.discovery_market_hits where market_id=mid;
    update public.discovery_markets set last_checked_at=observed,next_check_at=observed+interval '7 days',
      baseline_sources=array(select distinct item->>'source' from jsonb_array_elements(baseline) as source(item)) where id=mid;
  end if;
  return mid;
end $$;

create function public.claim_discovery_market() returns jsonb language plpgsql set search_path='' as $$
declare market public.discovery_markets;
begin
  select m.* into market from public.discovery_markets m
    join public.workspaces w on w.id=m.workspace_id join public.profiles p on p.id=w.owner_id
    where m.next_check_at<=now() and not p.suspended and (public.active_plan(w.id)).discovery_limit>0
    order by m.next_check_at,m.id limit 1 for update of m skip locked;
  if not found then return null; end if;
  update public.discovery_markets set lease=gen_random_uuid(),next_check_at=now()+interval '1 day' where id=market.id returning * into market;
  return jsonb_build_object('id',market.id,'wid',market.workspace_id,'ticket',market.lease,'industry',market.industry,'city',market.city,'country',market.country);
end $$;

create function public.finish_discovery_market(mid uuid,ticket uuid,items jsonb,problem text,source_name text) returns boolean language plpgsql set search_path='' as $$
declare market public.discovery_markets; item jsonb; inserted int; newcomers int:=0; baseline boolean;
begin
  select * into market from public.discovery_markets where id=mid and lease=ticket for update;
  if not found then return false; end if;
  if problem is not null then
    update public.discovery_markets set lease=null,last_error=left(problem,300),next_check_at=now()+interval '7 days' where id=mid;
    return true;
  end if;
  -- IDs belong to individual directories. The first successful scan of each
  -- directory establishes its baseline, even when that scan finds zero places.
  if source_name is null or source_name not in ('dataforseo','openstreetmap','overture') then raise exception 'Unknown discovery source'; end if;
  baseline:=not(source_name=any(market.baseline_sources));
  for item in select value from jsonb_array_elements(items) limit 50 loop
    if item->>'source' is distinct from source_name then raise exception 'Mismatched discovery source'; end if;
    insert into public.discovery_market_hits(market_id,listing_id,opportunity,is_new) values(mid,item->>'id',item,not baseline) on conflict do nothing;
    get diagnostics inserted=row_count;
    if not baseline and inserted>0 then newcomers:=newcomers+1; end if;
    if inserted=0 then update public.discovery_market_hits set opportunity=item where market_id=mid and listing_id=item->>'id'; end if;
  end loop;
  update public.discovery_markets set lease=null,last_checked_at=now(),next_check_at=now()+interval '7 days',last_error=null,new_count=newcomers,
    baseline_sources=case when baseline then array_append(baseline_sources,source_name) else baseline_sources end where id=mid;
  if newcomers>0 then
    insert into public.notifications(workspace_id,title,body) values(market.workspace_id,'New matches in your watched market',newcomers::text||' first seen in your search for '||market.industry||' in '||market.city||'. Open Discover to review the evidence.');
  end if;
  return true;
end $$;
revoke all on function public.save_discovery_opportunity(uuid,jsonb),public.watch_discovery_market(uuid,text,text,text,jsonb),public.claim_discovery_market(),public.finish_discovery_market(uuid,uuid,jsonb,text,text) from public,anon,authenticated;
grant execute on function public.save_discovery_opportunity(uuid,jsonb),public.watch_discovery_market(uuid,text,text,text,jsonb),public.claim_discovery_market(),public.finish_discovery_market(uuid,uuid,jsonb,text,text) to service_role;
