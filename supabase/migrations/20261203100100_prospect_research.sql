create table if not exists public.prospect_contacts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces on delete cascade,
  prospect_id uuid not null,
  kind text not null check(kind in ('email','phone','contact_page','social','decision_maker')),
  value text not null, digest text not null, source_url text not null,
  observed_at timestamptz not null, verification text not null,
  foreign key(workspace_id,prospect_id) references public.prospects(workspace_id,id) on delete cascade,
  unique(workspace_id,prospect_id,kind,digest)
);
create table if not exists public.research_suppressions (
  workspace_id uuid not null references public.workspaces on delete cascade,
  digest text not null, created_at timestamptz not null default now(), primary key(workspace_id,digest)
);
create table if not exists public.competitor_reports (
  id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces on delete cascade,
  prospect_id uuid not null, fingerprint text not null, report jsonb not null, created_at timestamptz not null default now(),
  unique(workspace_id,prospect_id,fingerprint),
  foreign key(workspace_id,prospect_id) references public.prospects(workspace_id,id) on delete cascade
);
create index if not exists competitor_reports_by_prospect on public.competitor_reports(workspace_id,prospect_id,created_at desc);
alter table public.prospects add column if not exists follow_up_at timestamptz;
alter table public.prospects add column if not exists last_contact_check timestamptz;
alter table public.prospect_contacts enable row level security;
alter table public.research_suppressions enable row level security;
alter table public.competitor_reports enable row level security;
revoke all on public.prospect_contacts,public.research_suppressions,public.competitor_reports from public,anon,authenticated;
grant select,insert,update,delete on public.prospect_contacts,public.research_suppressions,public.competitor_reports to service_role;

create or replace function public.record_research_contacts(wid uuid,pid uuid,items jsonb,checked_at timestamptz)
returns integer language plpgsql set search_path='' as $$
declare item jsonb; saved integer:=0;
begin
  perform id from public.workspaces where id=wid for update;
  if not exists(select from public.prospects where workspace_id=wid and id=pid) then raise exception 'Prospect not found'; end if;
  if jsonb_typeof(items)<>'array' or jsonb_array_length(items)>24 then raise exception 'Invalid contact batch'; end if;
  for item in select * from jsonb_array_elements(items) loop
    if not exists(select from public.research_suppressions where workspace_id=wid and digest=item->>'digest') then
      insert into public.prospect_contacts(workspace_id,prospect_id,kind,value,digest,source_url,observed_at,verification)
        values(wid,pid,item->>'kind',item->>'value',item->>'digest',item->>'source_url',coalesce(checked_at,now()),item->>'verification')
        on conflict(workspace_id,prospect_id,kind,digest) do update set source_url=excluded.source_url,observed_at=excluded.observed_at,verification=excluded.verification;
      saved:=saved+1;
    end if;
  end loop;
  if checked_at is not null then update public.prospects set last_contact_check=checked_at where workspace_id=wid and id=pid; end if;
  return saved;
end $$;

create or replace function public.remove_research_contact(wid uuid,pid uuid,cid uuid,suppress boolean)
returns void language plpgsql set search_path='' as $$
declare d text;
begin
  perform id from public.workspaces where id=wid for update;
  select digest into d from public.prospect_contacts where workspace_id=wid and prospect_id=pid and id=cid;
  if d is null then raise exception 'Contact not found'; end if;
  if suppress then
    insert into public.research_suppressions(workspace_id,digest) values(wid,d) on conflict do nothing;
    delete from public.prospect_contacts where workspace_id=wid and digest=d;
  else delete from public.prospect_contacts where workspace_id=wid and prospect_id=pid and id=cid;
  end if;
end $$;

create or replace function public.set_research_website(wid uuid,pid uuid,address text)
returns void language plpgsql set search_path='' as $$
declare bid uuid;
begin
  perform id from public.workspaces where id=wid for update;
  select business_id into bid from public.prospects where workspace_id=wid and id=pid and nullif(url,'') is null;
  if bid is null then raise exception 'Prospect needs an empty website field'; end if;
  update public.businesses set url=address where workspace_id=wid and id=bid;
  update public.prospects set url=address where workspace_id=wid and id=pid;
end $$;

create or replace function public.attach_competitor_report(wid uuid,pid uuid,report_id uuid,proposal uuid,content text)
returns void language plpgsql set search_path='' as $$
declare pos int;
begin
  perform id from public.proposals where workspace_id=wid and prospect_id=pid and id=proposal and status='draft' for update;
  if not found then raise exception 'Draft proposal not found'; end if;
  if not exists(select from public.competitor_reports where workspace_id=wid and prospect_id=pid and id=report_id) then raise exception 'Comparison not found'; end if;
  select position into pos from public.proposal_sections where proposal_id=proposal and workspace_id=wid and key='competitors' limit 1;
  if pos is null then
    select coalesce(max(position),-1)+1 into pos from public.proposal_sections where proposal_id=proposal;
    insert into public.proposal_sections(workspace_id,proposal_id,position,key,title,body,enabled)
      values(wid,proposal,pos,'competitors','Competitor gap analysis',content,true);
  else update public.proposal_sections set body=content,enabled=true where workspace_id=wid and proposal_id=proposal and position=pos;
  end if;
end $$;
revoke all on function public.record_research_contacts(uuid,uuid,jsonb,timestamptz),public.remove_research_contact(uuid,uuid,uuid,boolean),public.set_research_website(uuid,uuid,text),public.attach_competitor_report(uuid,uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.record_research_contacts(uuid,uuid,jsonb,timestamptz),public.remove_research_contact(uuid,uuid,uuid,boolean),public.set_research_website(uuid,uuid,text),public.attach_competitor_report(uuid,uuid,uuid,uuid,text) to service_role;

create or replace function public.add_research_tag(wid uuid,prospect_ids uuid[],tag text)
returns void language plpgsql set search_path='' as $$
begin
  if coalesce(cardinality(prospect_ids),0) not between 1 and 100 or char_length(tag) not between 1 and 80 then raise exception 'Invalid selection'; end if;
  if (select count(*) from public.prospects where workspace_id=wid and id=any(prospect_ids))<>cardinality(prospect_ids) then raise exception 'Prospect not found'; end if;
  if exists(select from public.prospects where workspace_id=wid and id=any(prospect_ids) and not tag=any(tags) and cardinality(tags)>=40) then raise exception 'Tag limit reached'; end if;
  update public.prospects set tags=array_append(tags,tag) where workspace_id=wid and id=any(prospect_ids) and not tag=any(tags);
end $$;
revoke all on function public.add_research_tag(uuid,uuid[],text) from public,anon,authenticated;
grant execute on function public.add_research_tag(uuid,uuid[],text) to service_role;

create or replace function public.suppress_research_digest(wid uuid,d text)
returns void language plpgsql set search_path='' as $$
begin
  if d is null or d !~ '^[a-f0-9]{64}$' then raise exception 'Invalid digest'; end if;
  perform id from public.workspaces where id=wid for update;
  if not found then raise exception 'Workspace not found'; end if;
  insert into public.research_suppressions(workspace_id,digest) values(wid,d) on conflict do nothing;
  delete from public.prospect_contacts where workspace_id=wid and digest=d;
end $$;
revoke all on function public.suppress_research_digest(uuid,text) from public,anon,authenticated;
grant execute on function public.suppress_research_digest(uuid,text) to service_role;

alter table public.prospects add column if not exists follow_up_notified_for timestamptz;
create index if not exists prospects_followups_due on public.prospects(follow_up_at) where follow_up_at is not null and follow_up_at is distinct from follow_up_notified_for;
create or replace function public.dispatch_research_reminders(wid uuid)
returns integer language plpgsql set search_path='' as $$
declare sent integer;
begin
  with due as (
    select p.id from public.prospects p where (wid is null or p.workspace_id=wid)
    and p.follow_up_at<=now() and p.follow_up_at is distinct from p.follow_up_notified_for
    order by p.follow_up_at limit 100 for update skip locked
  ), marked as (
    update public.prospects p set follow_up_notified_for=p.follow_up_at from due where p.id=due.id
    returning p.workspace_id,p.name,p.follow_up_at
  )
  insert into public.notifications(workspace_id,title,body) select workspace_id,'Prospect follow-up due',name||' · '||to_char(follow_up_at,'YYYY-MM-DD') from marked;
  get diagnostics sent=row_count;
  return sent;
end $$;
revoke all on function public.dispatch_research_reminders(uuid) from public,anon,authenticated;
grant execute on function public.dispatch_research_reminders(uuid) to service_role;

create or replace function public.research_saved_business(wid uuid,listing text)
returns uuid language plpgsql set search_path='' as $$
declare item jsonb; saved_at timestamptz; pid uuid;
begin
  perform id from public.workspaces where id=wid for update;
  select s.opportunity,s.created_at,s.prospect_id into item,saved_at,pid from public.discovery_saved s
    where s.workspace_id=wid and s.listing_id=listing for update;
  if item is null then raise exception 'Saved business not found'; end if;
  if pid is not null then return pid; end if;
  -- The listing already consumed a prospect slot. Replace its reservation atomically.
  delete from public.discovery_saved where workspace_id=wid and listing_id=listing;
  pid:=public.add_prospect(wid,jsonb_build_object('name',item->>'name','url',item->>'url','industry',item->>'industry','location',item->>'location','source',item->>'source'));
  insert into public.discovery_saved(workspace_id,listing_id,opportunity,prospect_id,created_at) values(wid,listing,item,pid,saved_at);
  return pid;
end $$;
revoke all on function public.research_saved_business(uuid,text) from public,anon,authenticated;
grant execute on function public.research_saved_business(uuid,text) to service_role;

create or replace function public.save_researched_opportunity(wid uuid,item jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare existing_pid uuid; current_site text; observed timestamptz;
begin
  perform id from public.workspaces where id=wid for update;
  select p.id,p.url,(s.opportunity->>'checkedAt')::timestamptz into existing_pid,current_site,observed
    from public.discovery_saved s join public.prospects p on p.workspace_id=s.workspace_id and p.id=s.prospect_id
    where s.workspace_id=wid and s.listing_id=item->>'id' for update of s,p;
  if existing_pid is not null and current_site is null and item->>'url' is not null and (item->>'checkedAt')::timestamptz>observed then
    perform public.set_research_website(wid,existing_pid,item->>'url');
  end if;
  return public.save_discovery_opportunity(wid,item);
end $$;
revoke all on function public.save_researched_opportunity(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.save_researched_opportunity(uuid,jsonb) to service_role;

-- Continue recognizing the original score factor in previously saved audits.
create or replace function private.attribute_advertising() returns trigger language plpgsql set search_path='' as $$
declare evidence record; f jsonb; factors jsonb:='[]'; total int; old_points int; label text;
begin
 if new.result is null or new.prospect_id is null then return new; end if;
 perform id from public.prospects where id=new.prospect_id for update;
 select * into evidence from public.business_evidence where prospect_id=new.prospect_id and workspace_id=new.workspace_id and confirmed
   and observed_at>now()-interval '30 days' and observed_at<=now() order by observed_at desc limit 1;
 if not found then return new; end if;
 for f in select * from jsonb_array_elements(new.result#>'{score,factors}') loop
   if f->>'name' in ('Commercial intent','Dated advertising activity') then
     old_points:=(f->>'points')::int;
     f:=f||jsonb_build_object('points',20,'reason','Agency-confirmed public advertising evidence recorded on '||to_char(evidence.observed_at,'YYYY-MM-DD')||'.');
   end if;
   factors:=factors||f;
 end loop;
 new.result:=new.result||jsonb_build_object('advertising',jsonb_build_object('status','Confirmed advertising activity','source',evidence.source,'observedAt',evidence.observed_at,'confidence',evidence.confidence,'evidence',evidence.evidence));
 if old_points is not null then
   total:=least(100,(new.result#>>'{score,total}')::int+20-old_points);
   label:=case when total>=80 then 'High priority' when total>=60 then 'Strong opportunity' when total>=40 then 'Moderate opportunity' else 'Low priority' end;
   new.result:=jsonb_set(new.result,'{score}',(new.result->'score')||jsonb_build_object('total',total,'label',label,'factors',factors));
 end if;
 return new;
end $$;
revoke all on function private.attribute_advertising() from public,anon,authenticated;
