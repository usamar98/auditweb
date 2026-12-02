alter table public.proposals add column if not exists sales_terms jsonb;
-- Keep payloads for pending Resend idempotency keys stable across the upgrade.
alter table public.proposal_email_requests add column if not exists message_version smallint not null default 1;
alter table public.proposal_email_requests alter column message_version set default 2;
alter table public.redesign_projects add column if not exists preview_token_hash text;
create unique index if not exists redesign_public_preview on public.redesign_projects(preview_token_hash) where preview_token_hash is not null;

create table if not exists public.proposal_service_templates (
  workspace_id uuid not null references public.workspaces on delete cascade,
  template text not null,
  scope text not null default '',
  deliverables text not null default '',
  primary key(workspace_id,template)
);
alter table public.proposal_service_templates enable row level security;
revoke all on public.proposal_service_templates from public,anon,authenticated;
grant select,insert,update,delete on public.proposal_service_templates to service_role;

create table if not exists public.proposal_responses (
  proposal_id uuid not null references public.proposals on delete cascade,
  workspace_id uuid not null references public.workspaces on delete cascade,
  revision text not null,
  decision text not null check(decision in ('accepted','declined')),
  package_name text,
  agreed_terms jsonb not null,
  created_at timestamptz not null default now(),
  primary key(proposal_id,revision)
);
create index if not exists proposal_responses_by_workspace on public.proposal_responses(workspace_id, created_at desc);
alter table public.proposal_responses enable row level security;
revoke all on public.proposal_responses from public, anon, authenticated;
grant select,insert on public.proposal_responses to service_role;

-- The raw public token is never stored. The revision includes only the current
-- share and commercial content; saving identical text does not invalidate a receipt.
create or replace function public.proposal_offer_state(wid uuid,pid uuid,share_digest text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 p public.proposals; parts jsonb; terms jsonb; version text;
 receipt public.proposal_responses;
begin
 select pr.* into p from public.proposals pr join public.proposal_share_links l on l.proposal_id=pr.id
 where pr.workspace_id=wid and pr.id=pid and pr.status='published' and l.workspace_id=wid
 and l.token_hash=share_digest and l.revoked_at is null;
 if not found then raise exception 'Proposal not found'; end if;
 if p.sales_terms is null or (p.sales_terms->>'enabled')::boolean is not true or not exists(
   select 1 from public.proposal_sections s where s.proposal_id=pid and s.workspace_id=wid and s.key='pricing' and s.enabled
 ) then return null; end if;
 select coalesce(jsonb_agg(jsonb_build_object('key',s.key,'title',s.title,'body',s.body)
   order by s.position,s.key),'[]'::jsonb) into parts from public.proposal_sections s
 where s.proposal_id=pid and s.workspace_id=wid and s.enabled;
 terms:=jsonb_build_object('title',p.title,'currency',p.currency,'price',p.price,
   'timeline',case when exists(select 1 from jsonb_array_elements(parts) s where s->>'key'='timeline') then p.timeline else null end,
   'sections',parts,'packages',p.sales_terms->'packages','terms',p.sales_terms->>'terms');
 version:=md5(jsonb_build_array(share_digest,terms,p.sales_terms->>'depositUrl')::text);
 select * into receipt from public.proposal_responses r where r.proposal_id=pid and r.revision=version;
 return jsonb_build_object('revision',version,'offer',terms,'decision',receipt.decision,
   'packageName',receipt.package_name,'depositUrl',case when receipt.decision='accepted' then p.sales_terms->>'depositUrl' end);
end $$;

create or replace function public.respond_to_proposal(wid uuid,pid uuid,share_digest text,expected_revision text,response text,selection text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare state jsonb; prior public.proposal_responses;
begin
 perform pr.id from public.proposals pr where pr.id=pid and pr.workspace_id=wid for update;
 if not found then raise exception 'Proposal not found'; end if;
 state:=public.proposal_offer_state(wid,pid,share_digest);
 if state is null or expected_revision is distinct from state->>'revision' then raise exception 'Offer changed'; end if;
 if response not in ('accepted','declined') or response is null then raise exception 'Invalid response'; end if;
 if response='declined' then selection:=null;
 elsif jsonb_array_length(state->'offer'->'packages')>0 then
   if not exists(select 1 from jsonb_array_elements(state->'offer'->'packages') x where x->>'name'=selection)
     then raise exception 'Select a current package'; end if;
 elsif selection is not null then raise exception 'Select a current package'; end if;
 select * into prior from public.proposal_responses where proposal_id=pid and revision=expected_revision;
 if found then
   if prior.decision<>response or prior.package_name is distinct from selection then raise exception 'Response already recorded'; end if;
 else
   insert into public.proposal_responses(proposal_id,workspace_id,revision,decision,package_name,agreed_terms)
     values(pid,wid,expected_revision,response,selection,state->'offer');
   insert into public.proposal_events(workspace_id,proposal_id,event) values(wid,pid,response);
   insert into public.notifications(workspace_id,title,body)
     values(wid,'Proposal ' || response,state->'offer'->>'title');
 end if;
 return public.proposal_offer_state(wid,pid,share_digest);
end $$;
revoke all on function public.proposal_offer_state(uuid,uuid,text),public.respond_to_proposal(uuid,uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.proposal_offer_state(uuid,uuid,text),public.respond_to_proposal(uuid,uuid,text,text,text,text) to service_role;
