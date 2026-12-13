-- Website-less prospects have no URL to deduplicate by after removal from the shortlist.
alter table public.prospects add column discovery_listing_id text;
create unique index prospects_by_listing on public.prospects(workspace_id,discovery_listing_id)
  where discovery_listing_id is not null;

-- Keep lead evidence separate from removable, workspace-suppressed contact data.
create function public.save_discovery_lead(wid uuid,item jsonb,contacts jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare saved jsonb; pid uuid; contact jsonb;
begin
  perform 1 from public.workspaces where id=wid for update;
  if not exists (select from public.discovery_saved where workspace_id=wid and listing_id=item->>'id') then
    select id into pid from public.prospects where workspace_id=wid and discovery_listing_id=item->>'id'
      and (url is null or item->>'url' is null or url=item->>'url');
    if pid is not null then
      if item->>'url' is not null and exists(select from public.prospects where id=pid and url is null) then
        perform public.set_research_website(wid,pid,item->>'url');
      end if;
      insert into public.discovery_saved(workspace_id,listing_id,opportunity,prospect_id)
        values(wid,item->>'id',item-'contacts',pid);
    end if;
  end if;
  saved := public.save_researched_opportunity(wid, item - 'contacts');
  pid := (saved->>'prospectId')::uuid;
  if pid is null then
    pid := public.research_saved_business(wid,item->>'id');
    update public.prospects set discovery_listing_id=item->>'id' where id=pid and workspace_id=wid;
  end if;
  if jsonb_typeof(contacts) is distinct from 'array' or jsonb_array_length(contacts)>10 then
    raise exception 'Invalid discovery contacts';
  end if;
  -- A stale search cannot attach its contacts to a newer listing.
  if exists (select from public.discovery_saved where workspace_id=wid and prospect_id=pid
      and listing_id=item->>'id' and opportunity->>'checkedAt'=item->>'checkedAt'
      and opportunity->>'url' is not distinct from item->>'url') then
    for contact in select * from jsonb_array_elements(contacts) loop
      if not exists(select from public.research_suppressions where workspace_id=wid and digest=contact->>'digest') then
        insert into public.prospect_contacts(workspace_id,prospect_id,kind,value,digest,source_url,observed_at,verification)
          values(wid,pid,contact->>'kind',contact->>'value',contact->>'digest',contact->>'source_url',
            (contact->>'observed_at')::timestamptz,contact->>'verification')
          on conflict(workspace_id,prospect_id,kind,digest) do update
            set observed_at=excluded.observed_at, source_url=excluded.source_url, verification=excluded.verification
            where excluded.observed_at>public.prospect_contacts.observed_at;
      end if;
    end loop;
  end if;
  return saved || jsonb_build_object('prospectId',pid);
end $$;

-- A new-site proposal has no audit. Its private message stays linked to the proposal.
alter table public.proposals alter column audit_id drop not null;
alter table public.proposals add constraint standalone_proposal_no_redesign check (audit_id is not null or redesign_id is null);
alter table public.outreach_drafts alter column audit_id drop not null;
alter table public.outreach_drafts add column proposal_id uuid references public.proposals on delete cascade;
alter table public.outreach_drafts add constraint outreach_requires_parent check (audit_id is not null or proposal_id is not null);
create index outreach_by_proposal on public.outreach_drafts(workspace_id,proposal_id) where proposal_id is not null;

create table public.quick_pitches (
  workspace_id uuid not null references public.workspaces on delete cascade,
  id uuid not null, prospect_id uuid not null,
  audit_id uuid references public.website_audits on delete cascade,
  options jsonb not null, created_at timestamptz not null default now(),
  proposal_id uuid references public.proposals on delete cascade,
  primary key (workspace_id,id),
  foreign key (workspace_id,prospect_id) references public.prospects(workspace_id,id) on delete cascade
);
create index quick_pitch_prospect on public.quick_pitches(workspace_id,prospect_id,created_at desc);
create index quick_pitch_pending on public.quick_pitches(audit_id,created_at) where proposal_id is null;
alter table public.quick_pitches enable row level security;
revoke all on public.quick_pitches from public,anon,authenticated;
grant select,insert,update on public.quick_pitches to service_role;

-- Serialize retries with the credit ledger and never exceed the confirmed estimate.
create function public.start_quick_pitch(wid uuid,request_id uuid,pid uuid,website text,settings jsonb,max_credits integer)
returns jsonb language plpgsql set search_path='' as $$
declare request public.quick_pitches; site text; aid uuid;
begin
  perform 1 from public.workspaces where id=wid for update;
  select * into request from public.quick_pitches where workspace_id=wid and id=request_id;
  if found then
    if request.prospect_id<>pid or request.options<>settings then raise exception 'Pitch request changed'; end if;
    return to_jsonb(request);
  end if;
  select url into strict site from public.prospects where workspace_id=wid and id=pid for update;
  if site is distinct from website then raise exception 'Prospect website changed'; end if;
  if site is not null then
    select id into aid from public.website_audits where workspace_id=wid and prospect_id=pid and url=site
      and (status in ('queued','running') or (status='completed' and result is not null))
      order by created_at desc limit 1;
    if aid is null then
      if max_credits is distinct from 1 then raise exception 'Audit approval required'; end if;
      aid := (public.queue_audit(wid,pid)->>'id')::uuid;
      if not exists(select from public.website_audits where workspace_id=wid and id=aid and prospect_id=pid and url=site)
        then raise exception 'Prospect website changed'; end if;
    end if;
  end if;
  insert into public.quick_pitches(workspace_id,id,prospect_id,audit_id,options)
    values(wid,request_id,pid,aid,settings) returning * into request;
  return to_jsonb(request);
end $$;

create function public.save_new_site_proposal(wid uuid,pid uuid,doc jsonb,parts jsonb)
returns uuid language plpgsql set search_path='' as $$
declare offer uuid;
begin
  perform 1 from public.prospects where workspace_id=wid and id=pid;
  if not found then raise exception 'Prospect not found'; end if;
  insert into public.proposals(workspace_id,prospect_id,title,price,timeline,currency,roi)
    values(wid,pid,doc->>'title',(doc->>'price')::numeric,doc->>'timeline',coalesce(doc->>'currency','USD'),doc->'roi')
    returning id into offer;
  return public.save_proposal(wid,jsonb_build_object('id',offer),parts);
end $$;

-- The worker, immediate response and scheduled recovery may all finish the same request.
create function public.finish_quick_pitch(wid uuid,request_id uuid,design jsonb,doc jsonb,parts jsonb,message text)
returns uuid language plpgsql set search_path='' as $$
declare request public.quick_pitches; offer uuid; rid uuid;
begin
  select * into strict request from public.quick_pitches where workspace_id=wid and id=request_id for update;
  if request.proposal_id is not null then return request.proposal_id; end if;
  if request.audit_id is null then
    offer := public.save_new_site_proposal(wid,request.prospect_id,doc,parts);
  else
    perform 1 from public.website_audits where workspace_id=wid and id=request.audit_id
      and prospect_id=request.prospect_id and status='completed' and result is not null for update;
    if not found then raise exception 'Audit not ready'; end if;
    select id into rid from public.redesign_projects where workspace_id=wid and audit_id=request.audit_id;
    if rid is null then rid := public.save_redesign(wid,request.audit_id,design); end if;
    offer := public.save_proposal(wid,(doc-'id') || jsonb_build_object('audit_id',request.audit_id,'redesign_id',rid),parts);
  end if;
  insert into public.outreach_drafts(workspace_id,audit_id,proposal_id,format,tone,body)
    values(wid,request.audit_id,offer,'Cold email','Professional',message);
  update public.prospects set status='Pitch ready' where workspace_id=wid and id=request.prospect_id
    and status in ('Discovered','Qualified','Researched','Audit completed','Proposal generated');
  update public.quick_pitches set proposal_id=offer where workspace_id=wid and id=request_id;
  return offer;
end $$;

revoke all on function public.save_discovery_lead(uuid,jsonb,jsonb),public.start_quick_pitch(uuid,uuid,uuid,text,jsonb,integer),
  public.save_new_site_proposal(uuid,uuid,jsonb,jsonb),public.finish_quick_pitch(uuid,uuid,jsonb,jsonb,jsonb,text) from public,anon,authenticated;
grant execute on function public.save_discovery_lead(uuid,jsonb,jsonb),public.start_quick_pitch(uuid,uuid,uuid,text,jsonb,integer),
  public.save_new_site_proposal(uuid,uuid,jsonb,jsonb),public.finish_quick_pitch(uuid,uuid,jsonb,jsonb,jsonb,text) to service_role;
