-- Source data is shared only through the paid server API. Imports belong to their workspace.
alter table public.businesses alter column url drop not null;
alter table public.prospects alter column url drop not null;

create table if not exists public.radar_opportunities (
  id uuid primary key default gen_random_uuid(), workspace_id uuid references public.workspaces on delete cascade,
  source text not null check(source in ('uk-ft','manual')), external_id text not null, source_url text not null,
  title text not null, summary text not null default '', buyer text, website text, service text, industry text, location text, country text,
  published_at timestamptz, updated_source_at timestamptz, verified_at timestamptz, deadline timestamptz,
  budget_min numeric, budget_max numeric, budget_estimate numeric, currency text, budget_status text not null default 'unknown',
  classification text not null, status text not null, source_status text not null, evidence text not null, business_contact text,
  created_at timestamptz not null default now(),
  unique nulls not distinct(workspace_id,source,external_id),
  check ((source='manual') = (workspace_id is not null))
);
create index if not exists radar_catalog_window on public.radar_opportunities(workspace_id,created_at desc,id);
create index if not exists radar_catalog_cursor on public.radar_opportunities(workspace_id,id);
create index if not exists radar_active_window on public.radar_opportunities(workspace_id,verified_at,id) where status='open' and source_status='available';
create index if not exists radar_verify_open on public.radar_opportunities(verified_at nulls first) where source='uk-ft' and status='open';
create table if not exists public.radar_workspace_items (
  workspace_id uuid not null references public.workspaces on delete cascade, opportunity_id uuid not null references public.radar_opportunities on delete cascade,
  prospect_id uuid, saved boolean not null default true, primary key(workspace_id,opportunity_id),
  foreign key(workspace_id,prospect_id) references public.prospects(workspace_id,id) on delete set null (prospect_id)
);
create index if not exists radar_items_prospect on public.radar_workspace_items(workspace_id,prospect_id);
create table if not exists public.radar_source_state (
  source text primary key, watermark timestamptz, window_from timestamptz, window_to timestamptz, cursor_token text,
  lease uuid, lease_until timestamptz, retry_at timestamptz, last_success timestamptz, last_error text
);
insert into public.radar_source_state(source) values ('uk-ft') on conflict do nothing;
create table if not exists public.radar_searches (
  id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces on delete cascade,
  name text not null,filters jsonb not null,frequency text not null check(frequency in ('off','daily','weekly')),
  email_enabled boolean not null default false,unsubscribe_digest text not null unique,
  next_run timestamptz not null default now(), created_at timestamptz not null default now(), unique(workspace_id,name)
);
create index if not exists radar_search_schedule on public.radar_searches(next_run) where frequency<>'off';
create table if not exists public.radar_alert_events (
  search_id uuid not null references public.radar_searches on delete cascade, opportunity_id uuid not null references public.radar_opportunities on delete cascade,
  kind text not null,created_at timestamptz not null default now(),primary key(search_id,opportunity_id,kind)
);
create table if not exists public.radar_mail (
  id uuid primary key default gen_random_uuid(),search_id uuid not null references public.radar_searches on delete cascade,body text not null,
  created_at timestamptz not null default now(), sent_at timestamptz
);
create index if not exists radar_mail_pending on public.radar_mail(created_at) where sent_at is null;
do $$ declare name text; begin
  foreach name in array array['radar_opportunities','radar_workspace_items','radar_source_state','radar_searches','radar_alert_events','radar_mail'] loop
    execute format('alter table public.%I enable row level security',name);
    execute format('revoke all on public.%I from public,anon,authenticated',name);
    execute format('grant select,insert,update,delete on public.%I to service_role',name);
  end loop;
end $$;

create or replace function private.radar_check_capacity()
returns trigger language plpgsql set search_path='' as $$
begin
  if new.workspace_id is null then return new; end if;
  perform id from public.workspaces where id=new.workspace_id for update;
  if tg_table_name='radar_searches' then
    if (select count(*) from public.radar_searches where workspace_id=new.workspace_id)>=20 then raise exception 'Radar search limit reached'; end if;
  elsif not exists(select 1 from public.radar_opportunities where workspace_id=new.workspace_id and source=new.source and external_id=new.external_id) then
    if (select count(*) from public.radar_opportunities where workspace_id=new.workspace_id)>=5000 then raise exception 'Radar intake limit reached'; end if;
  end if;
  return new;
end $$;
revoke all on function private.radar_check_capacity() from public,anon,authenticated;
grant execute on function private.radar_check_capacity() to service_role;
drop trigger if exists radar_cap_intake on public.radar_opportunities;
create trigger radar_cap_intake before insert on public.radar_opportunities for each row execute function private.radar_check_capacity();
drop trigger if exists radar_cap_search on public.radar_searches;
create trigger radar_cap_search before insert on public.radar_searches for each row execute function private.radar_check_capacity();

create or replace function public.radar_claim_source(provider text)
returns setof public.radar_source_state language sql set search_path='' as $$
  update public.radar_source_state set lease=gen_random_uuid(), lease_until=now()+interval '4 minutes',
    window_from=coalesce(window_from,watermark-interval '1 minute',now()-interval '7 days'),
    window_to=coalesce(window_to,now())
    where source=provider and (lease_until is null or lease_until<=now()) and (retry_at is null or retry_at<=now()) returning *;
$$;
create or replace function public.radar_save_item(wid uuid,oid uuid,save_it boolean,convert boolean)
returns uuid language plpgsql set search_path='' as $$
declare rec public.radar_opportunities; pid uuid; label text;
begin
  perform id from public.workspaces where id=wid for update;
  if (public.active_plan(wid)).id='free' then raise exception 'Agency plan required'; end if;
  select * into strict rec from public.radar_opportunities where id=oid and (workspace_id is null or workspace_id=wid);
  select prospect_id into pid from public.radar_workspace_items where workspace_id=wid and opportunity_id=oid;
  if convert and pid is null then
    label:=coalesce(nullif(rec.buyer,''),'Opportunity: '||rec.title);
    if rec.website is null and rec.buyer is not null then
      select p.id into pid from public.prospects p join public.radar_workspace_items i on i.workspace_id=wid and i.prospect_id=p.id
        join public.radar_opportunities o on o.id=i.opportunity_id where p.workspace_id=wid and o.source=rec.source
        and lower(o.buyer)=lower(rec.buyer) and o.country is not distinct from rec.country order by p.created_at limit 1;
    end if;
    if pid is null then
      pid:=public.add_prospect(wid,jsonb_build_object('name',label,'url',rec.website,'industry',rec.industry,'location',rec.location,'contact',rec.business_contact,'source','radar'));
    end if;
    insert into public.business_evidence(workspace_id,prospect_id,source,evidence,observed_at)
      values(wid,pid,rec.source_url,rec.evidence,coalesce(rec.verified_at,rec.created_at));
  end if;
  insert into public.radar_workspace_items(workspace_id,opportunity_id,saved,prospect_id)
    values(wid,oid,save_it,pid) on conflict(workspace_id,opportunity_id) do update set saved=excluded.saved,prospect_id=excluded.prospect_id;
  return pid;
end $$;
create or replace function public.radar_finish_digest(sid uuid, due timestamptz, matches jsonb)
returns integer language plpgsql set search_path='' as $$
declare s public.radar_searches; m jsonb; note text:=''; inserted integer; n integer:=0;
begin
  select * into s from public.radar_searches where id=sid and next_run=due and next_run<=now() and frequency<>'off' for update;
  if not found then return 0; end if;
  if (public.active_plan(s.workspace_id)).id<>'free' then
    for m in select v from jsonb_array_elements(matches) v where not exists(
      select 1 from public.radar_alert_events e where e.search_id=sid and e.opportunity_id=(v->>'id')::uuid and e.kind=v->>'kind'
    ) order by case when v->>'kind'='deadline' then 0 else 1 end limit 50 loop
      insert into public.radar_alert_events(search_id,opportunity_id,kind)
        select sid,o.id,m->>'kind' from public.radar_opportunities o where o.id=(m->>'id')::uuid and (o.workspace_id is null or o.workspace_id=s.workspace_id)
        on conflict do nothing;
      get diagnostics inserted=row_count;
      if inserted>0 then note:=note||case when n>0 then chr(10) else '' end||left(m->>'message',450); n:=n+1; end if;
    end loop;
    if n>0 then
      insert into public.notifications(workspace_id,title,body) values(s.workspace_id,'Buyer Radar · '||s.name,note);
      if s.email_enabled then insert into public.radar_mail(search_id,body) values(sid,note); end if;
    end if;
  end if;
  update public.radar_searches set next_run=now()+case when s.frequency='daily' then interval '1 day' else interval '7 days' end where id=sid;
  return n;
end $$;
revoke all on function public.radar_save_item(uuid,uuid,boolean,boolean),public.radar_claim_source(text),public.radar_finish_digest(uuid,timestamptz,jsonb) from public,anon,authenticated;
grant execute on function public.radar_save_item(uuid,uuid,boolean,boolean),public.radar_claim_source(text),public.radar_finish_digest(uuid,timestamptz,jsonb) to service_role;
