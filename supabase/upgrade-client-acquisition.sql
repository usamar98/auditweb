-- SiteToPitch client acquisition upgrade for existing projects with Discover through 20261202123849.
-- Includes proposal delivery prerequisites, which also support projects that already have delivery.
-- Run once in Supabase SQL Editor as one transaction. See ACQUISITION-RELEASE.md.
begin;
-- Migration 20261202150000_proposal_share_recovery.sql
alter table public.proposal_share_links add column if not exists owner_token_ciphertext text;

create or replace function public.set_proposal_delivery_link(wid uuid, pid uuid, token text, envelope text)
returns void language plpgsql set search_path = '' as $$
begin
  if (token is null) <> (envelope is null) then
    raise exception 'Incomplete share link';
  end if;
  perform public.share_proposal(wid, pid, token);
  update public.proposal_share_links set owner_token_ciphertext = envelope
    where workspace_id = wid and proposal_id = pid;
end
$$;
revoke all on function public.set_proposal_delivery_link(uuid,uuid,text,text) from public, anon, authenticated;
grant execute on function public.set_proposal_delivery_link(uuid,uuid,text,text) to service_role;

-- Migration 20261202150010_proposal_email.sql
create table if not exists public.proposal_email_requests (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  request_id uuid not null,
  proposal_id uuid not null references public.proposals(id) on delete cascade,
  fingerprint text not null check (length(fingerprint) = 64),
  consent_version text not null check (consent_version = 'requested-proposal-v1'),
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  primary key (workspace_id, request_id),
  unique (workspace_id, fingerprint)
);
create index if not exists proposal_email_requests_by_proposal
  on public.proposal_email_requests(proposal_id);

alter table public.proposal_email_requests enable row level security;
revoke all on public.proposal_email_requests from public, anon, authenticated, service_role;
grant select, insert, update (accepted_at) on public.proposal_email_requests to service_role;

-- Migration 20261202150020_proposal_telegram.sql
-- Each Telegram opt-in is scoped to one edition of a published proposal.
create table if not exists public.proposal_telegram_delivery (
  proposal_id uuid primary key references public.proposal_share_links(proposal_id) on delete cascade,
  share_hash text not null,
  state text not null check (state in ('pending','linked','sending','accepted','uncertain','failed','unlinked')),
  invite_hash text unique,
  expires_at timestamptz,
  chat_id bigint,
  recipient_name text,
  connected_at timestamptz,
  connected_update bigint,
  attempt_id uuid,
  attempted_at timestamptz
);
create index if not exists proposal_telegram_chat on public.proposal_telegram_delivery(chat_id) where chat_id is not null;
alter table public.proposal_telegram_delivery enable row level security;
revoke all on public.proposal_telegram_delivery from public, anon, authenticated;
grant select, insert, update on public.proposal_telegram_delivery to service_role;

create or replace function public.proposal_telegram_step(
  wid uuid, pid uuid, share_digest text, operation text, invite_digest text default null
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  delivery public.proposal_telegram_delivery%rowtype;
  result jsonb;
begin
  if operation not in ('status','invite','send') then raise exception 'Invalid operation'; end if;
  perform 1 from public.proposal_share_links s
    where s.workspace_id = wid and s.proposal_id = pid and s.token_hash = share_digest
      and s.revoked_at is null for update;
  if not found then raise exception 'Published proposal not found'; end if;

  select d.* into delivery from public.proposal_telegram_delivery d where d.proposal_id = pid for update;
  if operation = 'invite' and (delivery.share_hash is distinct from share_digest
      or delivery.state in ('pending','unlinked','failed')) then
    if invite_digest is null or invite_digest !~ '^[0-9a-f]{64}$' then raise exception 'Invalid invite'; end if;
    insert into public.proposal_telegram_delivery as d(proposal_id,share_hash,state,invite_hash,expires_at)
      values(pid,share_digest,'pending',invite_digest,now() + interval '30 minutes')
      on conflict (proposal_id) do update set share_hash = excluded.share_hash, state = 'pending',
        invite_hash = excluded.invite_hash, expires_at = excluded.expires_at, chat_id = null,
        recipient_name = null, connected_at = null, connected_update = null, attempt_id = null, attempted_at = null
      returning d.* into delivery;
    return jsonb_build_object('status','pending','issued',true,'expiresAt',delivery.expires_at);
  end if;
  if delivery.share_hash is distinct from share_digest
    or (delivery.state = 'pending' and delivery.expires_at <= now()) then
    return jsonb_build_object('status','unlinked');
  end if;
  if operation = 'send' and delivery.state in ('linked','failed') and delivery.chat_id is not null then
    update public.proposal_telegram_delivery set state = 'sending', attempt_id = gen_random_uuid(), attempted_at = now()
      where proposal_id = pid returning * into delivery;
    result := jsonb_build_object('attempt',delivery.attempt_id,'chatId',delivery.chat_id::text);
  else
    result := '{}'::jsonb;
  end if;
  return result || jsonb_strip_nulls(jsonb_build_object(
    'status', case when delivery.state = 'sending' and delivery.attempted_at < now() - interval '1 minute'
      then 'uncertain' else delivery.state end,
    'expiresAt',delivery.expires_at,'recipientName',delivery.recipient_name));
end $$;

create or replace function public.connect_proposal_telegram(
  invite_digest text, attendee bigint, display_name text, event_time timestamptz, event_id bigint
) returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  -- Acquire the same locks (share, then delivery) as agency actions and proposal rotation.
  perform 1 from public.proposal_share_links s join public.proposal_telegram_delivery d on d.proposal_id = s.proposal_id
    where d.invite_hash = invite_digest and s.token_hash = d.share_hash and s.revoked_at is null for update of s;
  if not found then return false; end if;
  update public.proposal_telegram_delivery d set state = 'linked', invite_hash = null, expires_at = null,
    chat_id = attendee, recipient_name = left(display_name,160), connected_at = event_time, connected_update = event_id
    where d.invite_hash = invite_digest and d.state = 'pending' and d.expires_at > now()
      and attendee > 0 and exists (select 1 from public.proposal_share_links s where s.proposal_id = d.proposal_id
        and s.token_hash = d.share_hash and s.revoked_at is null);
  return found;
end $$;

create or replace function public.disconnect_proposal_telegram(attendee bigint, event_time timestamptz, event_id bigint)
returns void language sql security invoker set search_path = '' as $$
  update public.proposal_telegram_delivery set chat_id = null, recipient_name = null,
    state = case when state in ('linked','failed') then 'unlinked' else state end
    where chat_id = attendee and (connected_at,connected_update) <= (event_time,event_id);
$$;
revoke all on function public.proposal_telegram_step(uuid,uuid,text,text,text), public.connect_proposal_telegram(text,bigint,text,timestamptz,bigint), public.disconnect_proposal_telegram(bigint,timestamptz,bigint) from public, anon, authenticated;
grant execute on function public.proposal_telegram_step(uuid,uuid,text,text,text), public.connect_proposal_telegram(text,bigint,text,timestamptz,bigint), public.disconnect_proposal_telegram(bigint,timestamptz,bigint) to service_role;

-- Migration 20261203100000_buyer_radar.sql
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

-- Migration 20261203100100_prospect_research.sql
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

-- Migration 20261203100200_studio_proposals.sql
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

-- Migration 20261203100300_agency_packages.sql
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

-- Migration 20261214101709_international_buyer_sources.sql
-- International public notices use the same shared, service-only feed as UK
-- procurement. The separate workspace ownership constraint remains in place.
alter table public.radar_opportunities
  drop constraint if exists radar_opportunities_source_check,
  add constraint radar_opportunities_source_check
    check (source in ('uk-ft', 'ted', 'pncp', 'manual'));

commit;
