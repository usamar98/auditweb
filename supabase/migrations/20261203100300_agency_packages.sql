-- Resource allowances are separate from Stripe prices and customer entitlements.
create table public.agency_resource_limits (
  plan_id text primary key references public.plans(id), bulk_limit integer not null check (bulk_limit between 0 and 50),
  monthly_videos integer not null check (monthly_videos between 0 and 500)
);
insert into public.agency_resource_limits values ('free',0,0),('professional',0,5),('agency',50,20);
alter table public.agency_resource_limits add column daily_contact_checks integer not null default 60 check(daily_contact_checks between 0 and 5000);
update public.agency_resource_limits set daily_contact_checks=3 where plan_id='free';
alter table public.agency_resource_limits add column monthly_prechecks integer not null default 0 check(monthly_prechecks between 0 and 10000);
update public.agency_resource_limits set monthly_prechecks=250 where plan_id='agency';
create table public.pitch_screen_usage (
  workspace_id uuid not null references public.workspaces on delete cascade,period date not null,
  checks integer not null check(checks>=0),primary key(workspace_id,period)
);
alter table public.pitch_screen_usage enable row level security;
revoke all on public.pitch_screen_usage from public,anon,authenticated;
grant select,insert,update on public.pitch_screen_usage to service_role;

create table public.pitch_batches (
  id uuid primary key, workspace_id uuid not null references public.workspaces on delete cascade,
  created_at timestamptz not null default now(), ids uuid[] not null, cancelled boolean not null default false,
  unique (workspace_id,id)
);
create index pitch_batches_by_workspace on public.pitch_batches(workspace_id,created_at desc);
create table public.pitch_batch_items (
  id uuid primary key default gen_random_uuid(), workspace_id uuid not null, batch_id uuid not null,
  prospect_id uuid not null references public.prospects on delete cascade, audit_id uuid references public.website_audits on delete cascade,
  screen_status text not null default 'queued' check(screen_status in ('queued','running','done','failed','cancelled')),
  screen_score integer check(screen_score between 0 and 100),screen_evidence jsonb,screened_at timestamptz,screen_url text not null,
  screen_lease uuid,screen_until timestamptz,screen_attempts integer not null default 0,
  status text not null default 'review' check(status in ('review','queued','running','done','failed','cancelled')),
  lease uuid, lease_until timestamptz, attempts integer not null default 0, error text,
  enrichment text not null default 'idle' check(enrichment in ('idle','queued','running','done','failed')),
  enrich_lease uuid, enrich_until timestamptz, enrich_attempts int not null default 0,
  redesign_id uuid references public.redesign_projects on delete set null, proposal_id uuid references public.proposals on delete set null,
  outreach_id uuid references public.outreach_drafts on delete set null,
  foreign key(workspace_id,batch_id) references public.pitch_batches(workspace_id,id) on delete cascade,
  unique(batch_id,prospect_id)
);
create index pitch_batch_claims on public.pitch_batch_items(status,lease_until) where status in ('queued','running');
create index pitch_screen_claims on public.pitch_batch_items(screen_status,screen_until) where screen_status in ('queued','running');
create index pitch_screen_reuse on public.pitch_batch_items(workspace_id,prospect_id,screened_at desc) where screen_status='done';
create index pitch_workspace_leases on public.pitch_batch_items(workspace_id) where screen_status='running' or status='running' or enrichment='running';
alter table public.agency_resource_limits enable row level security;
alter table public.pitch_batches enable row level security;
alter table public.pitch_batch_items enable row level security;
revoke all on public.agency_resource_limits,public.pitch_batches,public.pitch_batch_items from public,anon,authenticated;
grant select on public.agency_resource_limits to service_role;
grant select,insert,update on public.pitch_batches,public.pitch_batch_items to service_role;

create function public.start_pitch_batch(wid uuid,bid uuid,targets uuid[]) returns uuid language plpgsql set search_path='' as $$
declare p uuid; a public.website_audits; cap int; existing uuid[]; website text; previous public.pitch_batch_items;
begin
  perform 1 from public.workspaces where id=wid for update;
  select bulk_limit into cap from public.agency_resource_limits where plan_id=(public.active_plan(wid)).id;
  if coalesce(cap,0)=0 then raise exception 'Bulk packages require agency access'; end if;
  if cardinality(targets) not between 1 and cap or cardinality(targets) <> (select count(distinct v) from unnest(targets) v)
    then raise exception 'Invalid batch size'; end if;
  select ids into existing from public.pitch_batches where workspace_id=wid and id=bid;
  if found then
    if existing @> targets and existing <@ targets then return bid; end if;
    raise exception 'Batch id already used';
  end if;
  insert into public.pitch_batches(id,workspace_id,ids) values(bid,wid,targets);
  foreach p in array targets loop
    select url into website from public.prospects where workspace_id=wid and id=p and url ~* '^https?://';
    if not found then raise exception 'Eligible prospect not found'; end if;
    select * into a from public.website_audits where workspace_id=wid and prospect_id=p and url=website and status='completed'
      and result is not null order by updated_at desc limit 1;
    select * into previous from public.pitch_batch_items where workspace_id=wid and prospect_id=p and screen_url=website
      and screen_status='done' and screened_at>now()-interval '7 days' order by screened_at desc limit 1;
    insert into public.pitch_batch_items(workspace_id,batch_id,prospect_id,audit_id,screen_url,screen_status,screen_score,screen_evidence,screened_at)
      values(wid,bid,p,a.id,website,case when a.id is not null or previous.id is not null then 'done' else 'queued' end,
        previous.screen_score,
        coalesce(previous.screen_evidence,case when a.id is not null then jsonb_build_object('source','completed_audit','url',a.url,
          'observedAt',coalesce(a.result->>'observedAt',a.updated_at::text),'summary','Evidence from the existing completed audit.',
          'findings',(select coalesce(jsonb_agg(f.title),'[]'::jsonb) from (
            select v->>'title' as title from jsonb_array_elements(case when jsonb_typeof(a.result->'findings')='array' then a.result->'findings' else '[]'::jsonb end) v where v->>'title' is not null limit 4) f)) end),
        coalesce(previous.screened_at,a.updated_at));
  end loop;
  return bid;
end $$;

create function public.update_pitch_batch(wid uuid,bid uuid,op text,items uuid[],max_credits integer default 0) returns integer language plpgsql set search_path='' as $$
declare item public.pitch_batch_items; wanted uuid; inactive boolean; audit_status text; changed integer:=0; starting_credits integer; remaining integer;
begin
  select cancelled into inactive from public.pitch_batches where workspace_id=wid and id=bid for update;
  if not found then raise exception 'Batch not found'; end if;
  if op='cancel' then
    if inactive then return 0; end if;
    update public.pitch_batches set cancelled=true where id=bid;
    update public.pitch_batch_items set enrichment='idle',enrich_lease=null where batch_id=bid and enrichment in ('queued','running');
    update public.pitch_batch_items set status='cancelled',lease=null,lease_until=null where batch_id=bid and status<>'done';
    update public.pitch_batch_items set screen_status='cancelled',screen_lease=null,screen_until=null where batch_id=bid and screen_status in ('queued','running','failed');
    return 1;
  end if;
  if inactive then raise exception 'Batch cancelled'; end if;
  if coalesce((select bulk_limit from public.agency_resource_limits where plan_id=(public.active_plan(wid)).id),0)=0 then
    raise exception 'Bulk packages require agency access'; end if;
  if op not in ('generate','retry','enrich') or coalesce(cardinality(items),0) not between 1 and 50 then raise exception 'Invalid batch action'; end if;
  if max_credits is null or max_credits not between 0 and 50 then raise exception 'Invalid credit estimate'; end if;
  if op in ('generate','retry') then
    -- sync_credits locks this balance until commit; unrelated audit requests cannot race this ceiling.
    select b.allowance+b.extra into starting_credits from public.sync_credits(wid) b;
  end if;
  foreach wanted in array items loop
    select * into item from public.pitch_batch_items i where i.id=wanted and i.batch_id=bid and i.workspace_id=wid for update;
    if not found then raise exception 'Batch item not found'; end if;
    select status into audit_status from public.website_audits where id=item.audit_id and workspace_id=wid;
    if op='enrich' and item.enrichment in ('idle','failed') then
      update public.pitch_batch_items set enrichment='queued',enrich_attempts=0 where id=item.id;
    elsif op='retry' and item.screen_status='failed' and item.status='review' then
      update public.pitch_batch_items set screen_status='queued',screen_attempts=0,error=null where id=item.id;
    elsif op='retry' and audit_status='failed' and item.status in ('queued','failed') then
      if not exists(select 1 from public.prospects where workspace_id=wid and id=item.prospect_id and url=item.screen_url)
        then raise exception 'Prospect website changed; start a new screening batch'; end if;
      update public.pitch_batch_items set audit_id=(public.queue_audit(wid,item.prospect_id)->>'id')::uuid,status='queued',error=null,attempts=0 where id=item.id;
    elsif op='generate' and item.status='review' then
      if item.screen_status<>'done' then raise exception 'Review a completed preliminary screen first'; end if;
      if not exists(select 1 from public.prospects where workspace_id=wid and id=item.prospect_id and url=item.screen_url)
        then raise exception 'Prospect website changed; start a new screening batch'; end if;
      if item.audit_id is null then
        select id into item.audit_id from public.website_audits where workspace_id=wid and prospect_id=item.prospect_id
          and url=item.screen_url and status='completed' and result is not null order by updated_at desc limit 1;
        if item.audit_id is null then item.audit_id:=(public.queue_audit(wid,item.prospect_id)->>'id')::uuid; end if;
      end if;
      update public.pitch_batch_items set audit_id=item.audit_id,status='queued',error=null where id=item.id;
    elsif op='retry' and item.status='failed' and audit_status='completed' then
      update public.pitch_batch_items set status='queued',attempts=0,error=null where id=item.id;
    else
      continue;
    end if;
    changed:=changed+1;
  end loop;
  if starting_credits is not null then
    select allowance+extra into remaining from public.credit_balances where workspace_id=wid;
    if starting_credits-remaining>max_credits then raise exception 'Approved audit credit estimate exceeded'; end if;
  end if;
  return changed;
end $$;

-- Admission is shared by all three worker types, including overlapping cron and after() callbacks.
create function private.pitch_worker_slot(wid uuid) returns boolean language plpgsql volatile set search_path='' as $$
declare busy int;
begin
  if not pg_try_advisory_xact_lock(hashtextextended('pitch-worker/'||wid::text,0)) then return false; end if;
  select coalesce(sum((case when screen_status='running' and screen_until>now() then 1 else 0 end)
    +(case when status='running' and lease_until>now() then 1 else 0 end)
    +(case when enrichment='running' and enrich_until>now() then 1 else 0 end)),0) into busy
    from public.pitch_batch_items where workspace_id=wid and (screen_status='running' or status='running' or enrichment='running');
  return busy<2;
end $$;
revoke all on function private.pitch_worker_slot(uuid) from public,anon,authenticated;
grant execute on function private.pitch_worker_slot(uuid) to service_role;

create function public.claim_pitch_screen() returns jsonb language plpgsql set search_path='' as $$
declare item public.pitch_batch_items; previous public.pitch_batch_items; period_start date:=date_trunc('month',now() at time zone 'utc')::date; cap int; used int;
begin
  update public.pitch_batch_items set screen_status='failed',screen_lease=null,screen_until=null,error='Preliminary check timed out'
    where screen_status='running' and screen_attempts>=3 and screen_until<=now();
  for item in select i.* from public.pitch_batch_items i where i.status='review' and
    (i.screen_status='queued' or (i.screen_status='running' and i.screen_until<=now() and i.screen_attempts<3))
    and exists(select 1 from public.agency_resource_limits l where l.plan_id=(public.active_plan(i.workspace_id)).id and l.bulk_limit>0)
    and not exists(select 1 from public.pitch_batch_items busy where busy.workspace_id=i.workspace_id and busy.prospect_id=i.prospect_id and busy.screen_url=i.screen_url
      and busy.screen_status='running' and busy.screen_until>now())
    order by i.screen_attempts,i.id for update of i skip locked loop
    if not private.pitch_worker_slot(item.workspace_id) then continue; end if;
    if exists(select 1 from public.pitch_batch_items busy where busy.workspace_id=item.workspace_id and busy.prospect_id=item.prospect_id and busy.screen_url=item.screen_url
      and busy.screen_status='running' and busy.screen_until>now()) then continue; end if;
    -- A prior batch may have completed this same screen while this item waited.
    select * into previous from public.pitch_batch_items where workspace_id=item.workspace_id and prospect_id=item.prospect_id and screen_url=item.screen_url
      and screen_status='done' and screened_at>now()-interval '7 days' order by screened_at desc limit 1;
    if found then
      update public.pitch_batch_items set screen_status='done',screen_score=previous.screen_score,screen_evidence=previous.screen_evidence,
        screened_at=previous.screened_at,screen_lease=null,screen_until=null,error=null where id=item.id;
      continue;
    end if;
    select monthly_prechecks into cap from public.agency_resource_limits where plan_id=(public.active_plan(item.workspace_id)).id;
    if coalesce(cap,0)>0 then
      insert into public.pitch_screen_usage as u(workspace_id,period,checks) values(item.workspace_id,period_start,1)
        on conflict(workspace_id,period) do update set checks=u.checks+1 where u.checks<cap returning checks into used;
    else used:=null; end if;
    if used is null then
      update public.pitch_batch_items set screen_status='failed',screen_lease=null,screen_until=null,error='Monthly preliminary check limit reached' where id=item.id;
      continue;
    end if;
    update public.pitch_batch_items set screen_status='running',screen_lease=gen_random_uuid(),screen_until=now()+interval '2 minutes',screen_attempts=screen_attempts+1,error=null
      where id=item.id returning * into item;
    return to_jsonb(item)||jsonb_build_object('url',item.screen_url);
  end loop;
  return null;
end $$;
create function public.finish_pitch_screen(iid uuid,ticket uuid,score int,evidence jsonb,failure text)
returns boolean language plpgsql set search_path='' as $$
declare item public.pitch_batch_items;
begin
  select * into item from public.pitch_batch_items where id=iid and status='review' and screen_status='running'
    and screen_lease=ticket and screen_until>clock_timestamp() for update;
  if not found then return false; end if;
  if coalesce((select bulk_limit from public.agency_resource_limits where plan_id=(public.active_plan(item.workspace_id)).id),0)=0 then
    update public.pitch_batch_items set screen_status='queued',screen_lease=null,screen_until=null where id=iid;
    return false;
  end if;
  if failure is not null then
    update public.pitch_batch_items set screen_status=case when screen_attempts>=3 then 'failed' else 'queued' end,
      error=left(failure,260),screen_lease=null,screen_until=null where id=iid;
    return false;
  end if;
  if evidence is null or jsonb_typeof(evidence) is distinct from 'object' or octet_length(evidence::text)>16000 or score not between 0 and 100 then
    raise exception 'Invalid preliminary evidence'; end if;
  update public.pitch_batch_items set screen_status='done',screen_score=score,screen_evidence=evidence,screened_at=now(),
    screen_lease=null,screen_until=null,error=null where id=iid;
  return true;
end $$;
revoke all on function public.claim_pitch_screen(),public.finish_pitch_screen(uuid,uuid,integer,jsonb,text) from public,anon,authenticated;
grant execute on function public.claim_pitch_screen(),public.finish_pitch_screen(uuid,uuid,integer,jsonb,text) to service_role;

create function public.claim_pitch_package() returns jsonb language plpgsql set search_path='' as $$
declare item public.pitch_batch_items;
begin
  update public.pitch_batch_items set status='failed',error='Generation timed out',lease=null,lease_until=null
    where status='running' and attempts>=3 and lease_until<now();
  update public.pitch_batch_items i set status='failed',error='Audit failed. Retry the selected audit.'
    where status='queued' and exists(select 1 from public.website_audits a where a.id=i.audit_id and a.workspace_id=i.workspace_id and a.status='failed');
  select i.* into item from public.pitch_batch_items i where
    (i.status='queued' or (i.status='running' and i.lease_until<now() and i.attempts<3))
    and exists(select 1 from public.website_audits a where a.id=i.audit_id and a.workspace_id=i.workspace_id and a.status='completed' and a.result is not null)
    and exists(select 1 from public.agency_resource_limits l where l.plan_id=(public.active_plan(i.workspace_id)).id and l.bulk_limit>0)
    and private.pitch_worker_slot(i.workspace_id)
    order by i.attempts,i.id limit 1 for update of i skip locked;
  if not found then return null; end if;
  update public.pitch_batch_items set status='running',lease=gen_random_uuid(),lease_until=now()+interval '2 minutes',attempts=attempts+1
    where id=item.id returning * into item;
  return to_jsonb(item);
end $$;

create function public.finish_pitch_package(iid uuid,ticket uuid,design jsonb,doc jsonb,parts jsonb,message text,failure text)
returns boolean language plpgsql set search_path='' as $$
declare item public.pitch_batch_items; rid uuid; pid uuid; oid uuid;
begin
  select * into item from public.pitch_batch_items where id=iid and lease=ticket and lease_until>clock_timestamp() and status='running' for update;
  if not found then return false; end if;
  if coalesce((select bulk_limit from public.agency_resource_limits where plan_id=(public.active_plan(item.workspace_id)).id),0)=0 then
    update public.pitch_batch_items set status='queued',lease=null,lease_until=null where id=iid;
    return false;
  end if;
  if failure is not null then
    update public.pitch_batch_items set status=case when attempts>=3 then 'failed' else 'queued' end,
      error=left(failure,260),lease=null,lease_until=null where id=iid;
    return false;
  end if;
  -- Preserve the agency's edited concept, including one created while this item waited.
  perform 1 from public.website_audits where id=item.audit_id and workspace_id=item.workspace_id for update;
  select id into rid from public.redesign_projects where workspace_id=item.workspace_id and audit_id=item.audit_id;
  if rid is null then rid:=public.save_redesign(item.workspace_id,item.audit_id,design); end if;
  -- Multiple batches can reference the same audit. Reuse an already generated package.
  select i.proposal_id,i.outreach_id into pid,oid from public.pitch_batch_items i where i.workspace_id=item.workspace_id
    and i.audit_id=item.audit_id and i.status='done' and i.proposal_id is not null and i.outreach_id is not null limit 1;
  if pid is null then
    pid:=public.save_proposal(item.workspace_id,(doc-'id') || jsonb_build_object('audit_id',item.audit_id,'redesign_id',rid),parts);
    insert into public.outreach_drafts(workspace_id,audit_id,format,tone,body)
      values(item.workspace_id,item.audit_id,'Cold email','Professional',message) returning id into oid;
  end if;
  update public.pitch_batch_items set status='done',error=null,lease=null,lease_until=null,redesign_id=rid,proposal_id=pid,outreach_id=oid where id=iid;
  return true;
end $$;
revoke execute on function public.start_pitch_batch(uuid,uuid,uuid[]),public.update_pitch_batch(uuid,uuid,text,uuid[],integer),public.claim_pitch_package(),public.finish_pitch_package(uuid,uuid,jsonb,jsonb,jsonb,text,text) from public,anon,authenticated;
grant execute on function public.start_pitch_batch(uuid,uuid,uuid[]),public.update_pitch_batch(uuid,uuid,text,uuid[],integer),public.claim_pitch_package(),public.finish_pitch_package(uuid,uuid,jsonb,jsonb,jsonb,text,text) to service_role;

create function public.claim_batch_enrichment() returns jsonb language plpgsql set search_path='' as $$
declare item public.pitch_batch_items; plan text;
begin
  update public.pitch_batch_items set enrichment='failed',enrich_lease=null where enrichment='running' and enrich_until<now() and enrich_attempts>=3;
  select i.* into item from public.pitch_batch_items i where
    (enrichment='queued' or (enrichment='running' and enrich_until<now() and enrich_attempts<3))
    and exists(select 1 from public.agency_resource_limits l where l.plan_id=(public.active_plan(i.workspace_id)).id and l.bulk_limit>0)
    and private.pitch_worker_slot(i.workspace_id)
    order by enrich_attempts,id limit 1 for update skip locked;
  if not found then return null; end if;
  update public.pitch_batch_items set enrichment='running',enrich_lease=gen_random_uuid(),enrich_until=now()+interval '2 minutes',enrich_attempts=enrich_attempts+1
    where id=item.id returning * into item;
  return to_jsonb(item)||jsonb_build_object('plan',(public.active_plan(item.workspace_id)).id);
end $$;
revoke execute on function public.claim_batch_enrichment() from public,anon,authenticated;
grant execute on function public.claim_batch_enrichment() to service_role;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('pitch-videos','pitch-videos',false,3800000,array['video/webm']);
create table public.pitch_clips (
  workspace_id uuid not null references public.workspaces on delete cascade,
  audit_id uuid primary key references public.website_audits on delete cascade,
  asset text, fingerprint text, ticket uuid, pending_hash text, expires_at timestamptz, voice_claimed boolean not null default false
);
create table public.pitch_clip_usage (
  workspace_id uuid not null references public.workspaces on delete cascade,
  period date not null, attempts int not null, primary key(workspace_id,period)
);
alter table public.pitch_clips enable row level security;
alter table public.pitch_clip_usage enable row level security;
revoke all on public.pitch_clips,public.pitch_clip_usage from public,anon,authenticated;
grant select,insert,update on public.pitch_clips,public.pitch_clip_usage to service_role;

-- This ledger deliberately survives removal of a workspace or audit: its private
-- Storage objects still need removing. A ticket names exactly one immutable file.
create table public.pitch_clip_files (
  ticket uuid primary key, workspace_id uuid not null, audit_id uuid not null,
  body_digest text check (body_digest ~ '^[0-9a-f]{64}$'),
  bytes integer check(bytes between 16 and 3800000),
  accepted_at timestamptz, cleanup_at timestamptz, cleanup_lease uuid,
  leased_until timestamptz, attempts integer not null default 0, removed_at timestamptz
);
create index pitch_clip_files_cleanup on public.pitch_clip_files(cleanup_at) where cleanup_at is not null and removed_at is null;
create index pitch_clip_files_removed on public.pitch_clip_files(removed_at) where removed_at is not null;
create index pitch_clip_files_audit on public.pitch_clip_files(workspace_id,audit_id);
alter table public.pitch_clip_files enable row level security;
revoke all on public.pitch_clip_files from public,anon,authenticated;
grant select,insert,update,delete on public.pitch_clip_files to service_role;

create function private.retire_pitch_files() returns trigger language plpgsql security definer set search_path='' as $$
begin
  update public.pitch_clip_files set cleanup_at=coalesce(cleanup_at,now()+interval '10 minutes')
    where workspace_id=old.workspace_id and audit_id=old.audit_id and removed_at is null;
  return old;
end $$;
revoke all on function private.retire_pitch_files() from public,anon,authenticated;
create trigger retire_pitch_files before delete on public.pitch_clips for each row execute function private.retire_pitch_files();

create function public.reserve_pitch_video(wid uuid,aid uuid,digest text,force_render boolean)
returns jsonb language plpgsql set search_path='' as $$
declare clip public.pitch_clips; cap int; used int; month date:=date_trunc('month',now() at time zone 'utc')::date;
begin
  perform 1 from public.workspaces where id=wid for update;
  if not exists(select 1 from public.website_audits a join public.redesign_projects r on r.audit_id=a.id and r.workspace_id=wid
    where a.id=aid and a.workspace_id=wid and a.status='completed' and a.screenshot_path is not null)
    then raise exception 'Complete an audit with a screenshot and save a redesign first'; end if;
  select * into clip from public.pitch_clips where workspace_id=wid and audit_id=aid for update;
  if not force_render and clip.fingerprint=digest and clip.asset is not null then return jsonb_build_object('cached',true); end if;
  if clip.ticket is not null and clip.expires_at>now() then raise exception 'A render is already in progress'; end if;
  select monthly_videos into cap from public.agency_resource_limits where plan_id=(public.active_plan(wid)).id;
  select attempts into used from public.pitch_clip_usage where workspace_id=wid and period=month;
  if coalesce(used,0)>=coalesce(cap,0) then raise exception 'Monthly video render limit reached'; end if;
  insert into public.pitch_clip_usage values(wid,month,1) on conflict(workspace_id,period) do update set attempts=public.pitch_clip_usage.attempts+1;
  insert into public.pitch_clips(workspace_id,audit_id,ticket,pending_hash,expires_at)
    values(wid,aid,gen_random_uuid(),digest,now()+interval '5 minutes') on conflict(audit_id) do update
    set ticket=excluded.ticket,pending_hash=digest,expires_at=excluded.expires_at,voice_claimed=false returning * into clip;
  insert into public.pitch_clip_files(ticket,workspace_id,audit_id,cleanup_at)
    values(clip.ticket,wid,aid,clip.expires_at+interval '10 minutes');
  return jsonb_build_object('ticket',clip.ticket,'cached',false,'expiresAt',clip.expires_at);
end $$;

create function public.begin_pitch_upload(wid uuid,aid uuid,ticket_id uuid,digest text,length_bytes int)
returns text language plpgsql set search_path='' as $$
declare clip public.pitch_clips; f public.pitch_clip_files;
begin
  if digest is null or digest !~ '^[0-9a-f]{64}$' or length_bytes is null or length_bytes not between 16 and 3800000 then return 'invalid'; end if;
  select * into clip from public.pitch_clips where workspace_id=wid and audit_id=aid for update;
  if not found then return 'expired'; end if;
  select * into f from public.pitch_clip_files where ticket=ticket_id and workspace_id=wid and audit_id=aid for update;
  if not found then return 'expired'; end if;
  if f.body_digest is not null and (digest<>f.body_digest or length_bytes<>f.bytes) then return 'different'; end if;
  if f.accepted_at is not null then return 'saved'; end if;
  if clip.ticket is distinct from ticket_id or clip.expires_at<=clock_timestamp() or f.removed_at is not null then return 'expired'; end if;
  update public.pitch_clip_files set body_digest=digest,bytes=length_bytes where ticket=ticket_id;
  return 'upload';
end $$;

create function public.finish_pitch_video(wid uuid,aid uuid,ticket_id uuid) returns jsonb language plpgsql set search_path='' as $$
declare clip public.pitch_clips; f public.pitch_clip_files; new_path text:=wid::text||'/'||ticket_id::text||'.webm';
begin
  select * into clip from public.pitch_clips where workspace_id=wid and audit_id=aid for update;
  select * into f from public.pitch_clip_files where ticket=ticket_id and workspace_id=wid and audit_id=aid for update;
  if not found then return jsonb_build_object('saved',false); end if;
  if f.accepted_at is not null then return jsonb_build_object('saved',true); end if;
  if clip.ticket is distinct from ticket_id or clip.expires_at<=clock_timestamp() or f.removed_at is not null or f.body_digest is null then
    -- If an old upload reaches Storage after a prior cleanup pass, schedule it again.
    update public.pitch_clip_files set cleanup_at=clock_timestamp()+interval '10 minutes',removed_at=null,cleanup_lease=null,leased_until=null where ticket=ticket_id;
    return jsonb_build_object('saved',false);
  end if;
  update public.pitch_clips set asset=new_path,fingerprint=pending_hash,pending_hash=null,ticket=null,expires_at=null where workspace_id=wid and audit_id=aid;
  update public.pitch_clip_files set accepted_at=now(),cleanup_at=null,cleanup_lease=null,leased_until=null where ticket=ticket_id;
  if clip.asset is not null then
    update public.pitch_clip_files set cleanup_at=clock_timestamp()+interval '10 minutes'
      where workspace_id=wid and audit_id=aid and wid::text||'/'||ticket::text||'.webm'=clip.asset;
  end if;
  return jsonb_build_object('saved',true);
end $$;
create function public.abandon_pitch_video(wid uuid,aid uuid,ticket_id uuid)
returns void language plpgsql set search_path='' as $$
begin
  update public.pitch_clips set ticket=null,pending_hash=null,expires_at=null
    where workspace_id=wid and audit_id=aid and ticket=ticket_id;
  if found then update public.pitch_clip_files set cleanup_at=clock_timestamp()+interval '10 minutes'
    where ticket=ticket_id and workspace_id=wid and audit_id=aid and accepted_at is null; end if;
end $$;

create function public.claim_pitch_video_cleanup(maximum integer)
returns table(wid uuid,vid uuid,lease uuid) language sql set search_path='' as $$
  with pruned as (
    delete from public.pitch_clip_files f using (
      select t.ticket from public.pitch_clip_files t where t.removed_at < now()-interval '30 days'
      order by t.removed_at limit 100 for update skip locked
    ) old where f.ticket=old.ticket
  ), due as (
    select f.ticket from public.pitch_clip_files f
    where f.cleanup_at<=now() and f.removed_at is null and (f.leased_until is null or f.leased_until<=now())
      and not exists(select 1 from public.pitch_clips c where c.audit_id=f.audit_id and c.workspace_id=f.workspace_id
        and (c.asset=f.workspace_id::text||'/'||f.ticket::text||'.webm' or (c.ticket=f.ticket and c.expires_at>now())))
    order by f.cleanup_at limit greatest(0,least(maximum,20)) for update of f skip locked
  )
  update public.pitch_clip_files f set cleanup_lease=gen_random_uuid(),leased_until=now()+interval '2 minutes',attempts=f.attempts+1
    from due where f.ticket=due.ticket returning f.workspace_id,f.ticket,f.cleanup_lease;
$$;
create function public.complete_pitch_video_cleanup(wid uuid,vid uuid,lease uuid,succeeded boolean)
returns boolean language sql set search_path='' as $$
  with updated as (
    update public.pitch_clip_files f set removed_at=case when succeeded then now() end,
      cleanup_at=case when not succeeded then now()+make_interval(mins=>least(360,2^least(f.attempts,8))::integer) end,
      cleanup_lease=null,leased_until=null
    where f.workspace_id=wid and f.ticket=vid and f.cleanup_lease=lease and f.removed_at is null
      and not exists(select 1 from public.pitch_clips c where c.audit_id=f.audit_id and c.workspace_id=wid and c.asset=wid::text||'/'||vid::text||'.webm')
    returning f.ticket
  ) select exists(select 1 from updated);
$$;
revoke execute on function public.reserve_pitch_video(uuid,uuid,text,boolean),public.finish_pitch_video(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.reserve_pitch_video(uuid,uuid,text,boolean),public.finish_pitch_video(uuid,uuid,uuid) to service_role;
revoke all on function public.begin_pitch_upload(uuid,uuid,uuid,text,integer),public.abandon_pitch_video(uuid,uuid,uuid),public.claim_pitch_video_cleanup(integer),public.complete_pitch_video_cleanup(uuid,uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.begin_pitch_upload(uuid,uuid,uuid,text,integer),public.abandon_pitch_video(uuid,uuid,uuid),public.claim_pitch_video_cleanup(integer),public.complete_pitch_video_cleanup(uuid,uuid,uuid,boolean) to service_role;
