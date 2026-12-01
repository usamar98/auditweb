create schema if not exists private;
create function private.touch() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

create table public.profiles(
 id uuid primary key references auth.users on delete cascade, email text, suspended boolean not null default false,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.plans(
 id text primary key, package_limit int not null check(package_limit >= 0), prospect_limit int not null check(prospect_limit >= 0),
 monitor_limit int not null check(monitor_limit >= 0), discovery_limit int not null check(discovery_limit >= 0),
 white_label boolean not null, analytics boolean not null, priority int not null default 0
);
insert into public.plans values ('free',1,3,0,0,false,false,0),('professional',20,5000,0,40,true,false,1),('agency',60,20000,50,150,true,true,2);
create table public.workspaces(
 id uuid primary key default gen_random_uuid(), owner_id uuid not null unique references public.profiles on delete cascade,
 name text not null default 'My agency', preferences jsonb not null default '{}', onboarded boolean not null default false,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.workspace_members(
 workspace_id uuid not null references public.workspaces on delete cascade, user_id uuid not null references public.profiles on delete cascade,
 role text not null default 'owner', primary key(workspace_id,user_id)
);
create index workspace_members_user on public.workspace_members(user_id);
create table public.agency_branding (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 name text,
 logo_path text,
 color text default '#059669',
 contact_email text,
 website text,
 booking_url text,
 currency text not null default 'USD',
 unique(workspace_id)
);
create index agency_branding_by_workspace on public.agency_branding(workspace_id,created_at desc);
create table public.subscriptions (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 plan_id text not null default 'free' references public.plans,
 customer_id text unique,
 subscription_id text unique,
 status text not null default 'free',
 expires_at timestamptz,
 event_time bigint default 0,
 unique(workspace_id)
);
create index subscriptions_by_workspace on public.subscriptions(workspace_id,created_at desc);
create table public.payments (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 external_id text not null unique,
 amount int not null,
 currency text not null,
 refunded int not null default 0,
 kind text not null,
 credits_granted int not null default 0,
 credits_reversed int not null default 0
);
create index payments_by_workspace on public.payments(workspace_id,created_at desc);
create table public.credit_balances (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 allowance int not null default 1,
 extra int not null default 0,
 period text not null default 'free',
 unique(workspace_id)
);
create index credit_balances_by_workspace on public.credit_balances(workspace_id,created_at desc);
create table public.credit_transactions (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 amount int not null,
 source text not null,
 reference text not null,
 unique(workspace_id,reference)
);
create index credit_transactions_by_workspace on public.credit_transactions(workspace_id,created_at desc);
create table public.businesses (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 name text not null,
 url text not null,
 industry text,
 location text,
 contact text,
 source text not null default 'import',
 unique(workspace_id,url),
 unique(workspace_id,id)
);
create index businesses_by_workspace on public.businesses(workspace_id,created_at desc);
create table public.prospects (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 business_id uuid not null,
 name text not null,
 url text not null,
 industry text,
 location text,
 contact text,
 status text not null default 'Discovered',
 tags text[] not null default '{}',
 score int,
 analyzed_at timestamptz,
 unique(workspace_id,business_id),
 unique(workspace_id,id),
 foreign key(workspace_id,business_id) references public.businesses(workspace_id,id) on delete cascade
);
create index prospects_by_workspace on public.prospects(workspace_id,created_at desc);
create table public.business_evidence (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 prospect_id uuid not null,
 source text not null,
 evidence text not null,
 observed_at timestamptz not null default now(),
 foreign key(workspace_id,prospect_id) references public.prospects(workspace_id,id) on delete cascade
);
create index business_evidence_by_workspace on public.business_evidence(workspace_id,created_at desc);
create table public.website_audits (
 id uuid primary key default gen_random_uuid(), workspace_id uuid  references public.workspaces on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 prospect_id uuid,
 url text not null,
 status text not null default 'queued',
 result jsonb,
 screenshot_path text,
 error text,
 token_hash text unique,
 kind text,
 charged_from text,
 charged_period text,
 foreign key(workspace_id,prospect_id) references public.prospects(workspace_id,id) on delete cascade
);
create index website_audits_by_workspace on public.website_audits(workspace_id,created_at desc);
create table public.audit_findings (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 audit_id uuid not null references public.website_audits on delete cascade,
 title text not null,
 category text,
 severity text,
 evidence text,
 details jsonb not null
);
create index audit_findings_by_workspace on public.audit_findings(workspace_id,created_at desc);
create table public.technology_detections (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 audit_id uuid not null references public.website_audits on delete cascade,
 name text not null,
 evidence text
);
create index technology_detections_by_workspace on public.technology_detections(workspace_id,created_at desc);
create table public.advertisement_signals (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 audit_id uuid not null references public.website_audits on delete cascade,
 status text,
 source text,
 confidence text,
 observed_at timestamptz
);
create index advertisement_signals_by_workspace on public.advertisement_signals(workspace_id,created_at desc);
create table public.opportunity_scores (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 audit_id uuid not null unique references public.website_audits on delete cascade,
 total int not null check(total between 0 and 100),
 version text not null,
 breakdown jsonb not null
);
create index opportunity_scores_by_workspace on public.opportunity_scores(workspace_id,created_at desc);
create table public.redesign_projects (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 audit_id uuid not null references public.website_audits on delete cascade,
 prospect_id uuid not null references public.prospects on delete cascade,
 title text not null,
 content jsonb not null,
 unique(workspace_id,audit_id)
);
create index redesign_projects_by_workspace on public.redesign_projects(workspace_id,created_at desc);
create table public.redesign_versions (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 project_id uuid not null references public.redesign_projects on delete cascade,
 content jsonb not null
);
create index redesign_versions_by_workspace on public.redesign_versions(workspace_id,created_at desc);
create table public.proposals (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 audit_id uuid not null references public.website_audits on delete cascade,
 prospect_id uuid not null references public.prospects on delete cascade,
 redesign_id uuid references public.redesign_projects on delete set null,
 title text not null,
 status text not null default 'draft',
 price numeric check(price>=0),
 currency text not null default 'USD',
 timeline text,
 roi jsonb
);
create index proposals_by_workspace on public.proposals(workspace_id,created_at desc);
create table public.proposal_sections (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 proposal_id uuid not null references public.proposals on delete cascade,
 position int not null,
 key text not null,
 title text not null,
 body text not null,
 enabled boolean not null default true,
 unique(proposal_id,position)
);
create index proposal_sections_by_workspace on public.proposal_sections(workspace_id,created_at desc);
create table public.proposal_share_links (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 proposal_id uuid not null unique references public.proposals on delete cascade,
 token_hash text not null unique,
 revoked_at timestamptz
);
create index proposal_share_links_by_workspace on public.proposal_share_links(workspace_id,created_at desc);
create table public.proposal_events (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 proposal_id uuid not null references public.proposals on delete cascade,
 event text not null,
 section text
);
create index proposal_events_by_workspace on public.proposal_events(workspace_id,created_at desc);
create table public.outreach_drafts (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 audit_id uuid not null references public.website_audits on delete cascade,
 format text,
 tone text,
 body text not null
);
create index outreach_drafts_by_workspace on public.outreach_drafts(workspace_id,created_at desc);
create table public.prospect_notes (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 prospect_id uuid not null references public.prospects on delete cascade,
 body text not null
);
create index prospect_notes_by_workspace on public.prospect_notes(workspace_id,created_at desc);
create table public.monitoring_targets (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 prospect_id uuid not null references public.prospects on delete cascade,
 interval_days int not null check(interval_days between 1 and 90),
 next_check_at timestamptz not null default now(),
 active boolean not null default true,
 unique(workspace_id,prospect_id)
);
create index monitoring_targets_by_workspace on public.monitoring_targets(workspace_id,created_at desc);
create table public.monitoring_events (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 prospect_id uuid not null references public.prospects on delete cascade,
 changes jsonb not null
);
create index monitoring_events_by_workspace on public.monitoring_events(workspace_id,created_at desc);
create table public.notifications (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 title text not null,
 body text,
 read_at timestamptz
);
create index notifications_by_workspace on public.notifications(workspace_id,created_at desc);
create table public.background_jobs (
 id uuid primary key default gen_random_uuid(), workspace_id uuid  references public.workspaces on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 audit_id uuid not null unique references public.website_audits on delete cascade,
 status text not null default 'queued',
 priority int not null default 0,
 attempts int not null default 0,
 lease uuid,
 lease_end timestamptz,
 available_at timestamptz not null default now(),
 error text
);
create index background_jobs_by_workspace on public.background_jobs(workspace_id,created_at desc);
create table public.api_usage (
 id uuid primary key default gen_random_uuid(), workspace_id uuid  references public.workspaces on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 provider text not null,
 operation text not null,
 units numeric not null default 1
);
create index api_usage_by_workspace on public.api_usage(workspace_id,created_at desc);
create table public.activity_logs (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 action text not null,
 details jsonb not null default '{}'
);
create index activity_logs_by_workspace on public.activity_logs(workspace_id,created_at desc);

create table public.webhook_events(id text primary key, event_type text not null, created_at timestamptz not null default now());
create table private.rate_limits(key text primary key, hits int not null, expires_at timestamptz not null);
create index jobs_ready on public.background_jobs(status,available_at,priority desc);
create index audit_cache on public.website_audits(workspace_id,prospect_id,created_at desc);
create index events_proposal on public.proposal_events(proposal_id,created_at);
create index sections_proposal on public.proposal_sections(proposal_id);
create function private.provision() returns trigger language plpgsql security definer set search_path = '' as $$
declare wid uuid;
begin
 insert into public.profiles(id,email) values(new.id,new.email);
 insert into public.workspaces(owner_id) values(new.id) returning id into wid;
 insert into public.workspace_members values (wid,new.id,'owner');
 insert into public.agency_branding(workspace_id) values(wid);
 insert into public.subscriptions(workspace_id) values(wid);
 insert into public.credit_balances(workspace_id) values(wid);
 return new;
end $$;
create trigger provision_workspace after insert on auth.users for each row execute function private.provision();
create function private.member_of(wid uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.workspace_members m join public.profiles p on p.id=m.user_id where m.workspace_id=wid and m.user_id=(select auth.uid()) and not p.suspended)
$$;
revoke all on schema private from public,anon,authenticated;
grant usage on schema private to authenticated,service_role;
revoke all on all functions in schema private from public,anon,authenticated;
grant execute on function private.member_of(uuid) to authenticated,service_role;
alter table public.workspace_members enable row level security;
create policy membership_read on public.workspace_members for select to authenticated using(private.member_of(workspace_id));
alter table public.workspaces enable row level security;
create policy workspace_read on public.workspaces for select to authenticated using(private.member_of(id));
alter table public.profiles enable row level security;
create policy profile_read on public.profiles for select to authenticated using(id=(select auth.uid()));
alter table public.plans enable row level security;
create policy plans_read on public.plans for select to authenticated using(true);
alter table public.webhook_events enable row level security;
revoke all on public.profiles, public.plans, public.workspaces, public.workspace_members, public.agency_branding, public.subscriptions, public.payments, public.credit_balances, public.credit_transactions, public.businesses, public.prospects, public.business_evidence, public.website_audits, public.audit_findings, public.technology_detections, public.advertisement_signals, public.opportunity_scores, public.redesign_projects, public.redesign_versions, public.proposals, public.proposal_sections, public.proposal_share_links, public.proposal_events, public.outreach_drafts, public.prospect_notes, public.monitoring_targets, public.monitoring_events, public.notifications, public.background_jobs, public.api_usage, public.activity_logs, public.webhook_events from anon,authenticated;
grant select on public.workspace_members,public.workspaces,public.profiles,public.plans to authenticated;
alter table public.agency_branding enable row level security;
create policy workspace_read on public.agency_branding for select to authenticated using(private.member_of(workspace_id));
grant select on public.agency_branding to authenticated;
create trigger touch before update on public.agency_branding for each row execute function private.touch();
alter table public.subscriptions enable row level security;
create trigger touch before update on public.subscriptions for each row execute function private.touch();
alter table public.payments enable row level security;
create trigger touch before update on public.payments for each row execute function private.touch();
alter table public.credit_balances enable row level security;
create policy workspace_read on public.credit_balances for select to authenticated using(private.member_of(workspace_id));
grant select on public.credit_balances to authenticated;
create trigger touch before update on public.credit_balances for each row execute function private.touch();
alter table public.credit_transactions enable row level security;
create policy workspace_read on public.credit_transactions for select to authenticated using(private.member_of(workspace_id));
grant select on public.credit_transactions to authenticated;
create trigger touch before update on public.credit_transactions for each row execute function private.touch();
alter table public.businesses enable row level security;
create policy workspace_read on public.businesses for select to authenticated using(private.member_of(workspace_id));
grant select on public.businesses to authenticated;
create trigger touch before update on public.businesses for each row execute function private.touch();
alter table public.prospects enable row level security;
create policy workspace_read on public.prospects for select to authenticated using(private.member_of(workspace_id));
grant select on public.prospects to authenticated;
create trigger touch before update on public.prospects for each row execute function private.touch();
alter table public.business_evidence enable row level security;
create policy workspace_read on public.business_evidence for select to authenticated using(private.member_of(workspace_id));
grant select on public.business_evidence to authenticated;
create trigger touch before update on public.business_evidence for each row execute function private.touch();
alter table public.website_audits enable row level security;
create policy workspace_read on public.website_audits for select to authenticated using(private.member_of(workspace_id));
grant select on public.website_audits to authenticated;
create trigger touch before update on public.website_audits for each row execute function private.touch();
alter table public.audit_findings enable row level security;
create policy workspace_read on public.audit_findings for select to authenticated using(private.member_of(workspace_id));
grant select on public.audit_findings to authenticated;
create trigger touch before update on public.audit_findings for each row execute function private.touch();
alter table public.technology_detections enable row level security;
create policy workspace_read on public.technology_detections for select to authenticated using(private.member_of(workspace_id));
grant select on public.technology_detections to authenticated;
create trigger touch before update on public.technology_detections for each row execute function private.touch();
alter table public.advertisement_signals enable row level security;
create policy workspace_read on public.advertisement_signals for select to authenticated using(private.member_of(workspace_id));
grant select on public.advertisement_signals to authenticated;
create trigger touch before update on public.advertisement_signals for each row execute function private.touch();
alter table public.opportunity_scores enable row level security;
create policy workspace_read on public.opportunity_scores for select to authenticated using(private.member_of(workspace_id));
grant select on public.opportunity_scores to authenticated;
create trigger touch before update on public.opportunity_scores for each row execute function private.touch();
alter table public.redesign_projects enable row level security;
create policy workspace_read on public.redesign_projects for select to authenticated using(private.member_of(workspace_id));
grant select on public.redesign_projects to authenticated;
create trigger touch before update on public.redesign_projects for each row execute function private.touch();
alter table public.redesign_versions enable row level security;
create policy workspace_read on public.redesign_versions for select to authenticated using(private.member_of(workspace_id));
grant select on public.redesign_versions to authenticated;
create trigger touch before update on public.redesign_versions for each row execute function private.touch();
alter table public.proposals enable row level security;
create policy workspace_read on public.proposals for select to authenticated using(private.member_of(workspace_id));
grant select on public.proposals to authenticated;
create trigger touch before update on public.proposals for each row execute function private.touch();
alter table public.proposal_sections enable row level security;
create policy workspace_read on public.proposal_sections for select to authenticated using(private.member_of(workspace_id));
grant select on public.proposal_sections to authenticated;
create trigger touch before update on public.proposal_sections for each row execute function private.touch();
alter table public.proposal_share_links enable row level security;
create trigger touch before update on public.proposal_share_links for each row execute function private.touch();
alter table public.proposal_events enable row level security;
create policy workspace_read on public.proposal_events for select to authenticated using(private.member_of(workspace_id));
grant select on public.proposal_events to authenticated;
create trigger touch before update on public.proposal_events for each row execute function private.touch();
alter table public.outreach_drafts enable row level security;
create policy workspace_read on public.outreach_drafts for select to authenticated using(private.member_of(workspace_id));
grant select on public.outreach_drafts to authenticated;
create trigger touch before update on public.outreach_drafts for each row execute function private.touch();
alter table public.prospect_notes enable row level security;
create policy workspace_read on public.prospect_notes for select to authenticated using(private.member_of(workspace_id));
grant select on public.prospect_notes to authenticated;
create trigger touch before update on public.prospect_notes for each row execute function private.touch();
alter table public.monitoring_targets enable row level security;
create policy workspace_read on public.monitoring_targets for select to authenticated using(private.member_of(workspace_id));
grant select on public.monitoring_targets to authenticated;
create trigger touch before update on public.monitoring_targets for each row execute function private.touch();
alter table public.monitoring_events enable row level security;
create policy workspace_read on public.monitoring_events for select to authenticated using(private.member_of(workspace_id));
grant select on public.monitoring_events to authenticated;
create trigger touch before update on public.monitoring_events for each row execute function private.touch();
alter table public.notifications enable row level security;
create policy workspace_read on public.notifications for select to authenticated using(private.member_of(workspace_id));
grant select on public.notifications to authenticated;
create trigger touch before update on public.notifications for each row execute function private.touch();
alter table public.background_jobs enable row level security;
create trigger touch before update on public.background_jobs for each row execute function private.touch();
alter table public.api_usage enable row level security;
create policy workspace_read on public.api_usage for select to authenticated using(private.member_of(workspace_id));
grant select on public.api_usage to authenticated;
create trigger touch before update on public.api_usage for each row execute function private.touch();
alter table public.activity_logs enable row level security;
create policy workspace_read on public.activity_logs for select to authenticated using(private.member_of(workspace_id));
grant select on public.activity_logs to authenticated;
create trigger touch before update on public.activity_logs for each row execute function private.touch();
grant all on public.profiles, public.plans, public.workspaces, public.workspace_members, public.agency_branding, public.subscriptions, public.payments, public.credit_balances, public.credit_transactions, public.businesses, public.prospects, public.business_evidence, public.website_audits, public.audit_findings, public.technology_detections, public.advertisement_signals, public.opportunity_scores, public.redesign_projects, public.redesign_versions, public.proposals, public.proposal_sections, public.proposal_share_links, public.proposal_events, public.outreach_drafts, public.prospect_notes, public.monitoring_targets, public.monitoring_events, public.notifications, public.background_jobs, public.api_usage, public.activity_logs, public.webhook_events to service_role;
grant all on private.rate_limits to service_role;
create function public.active_plan(wid uuid) returns public.plans language sql stable set search_path='' as $$
 select p from public.plans p where p.id=coalesce((select plan_id from public.subscriptions where workspace_id=wid and status in ('active','trialing') and expires_at>now()),'free')
$$;
create function public.sync_credits(wid uuid) returns public.credit_balances language plpgsql set search_path='' as $$
declare plan public.plans; balance public.credit_balances; cycle text;
begin
 select * into strict balance from public.credit_balances where workspace_id=wid for update;
 select * into plan from public.active_plan(wid);
 cycle:=case when plan.id='free' then 'free' else to_char(now() at time zone 'UTC','YYYY-MM') end;
 if balance.period<>cycle then
 update public.credit_balances set allowance=case when cycle='free' then 0 else plan.package_limit end,period=cycle where workspace_id=wid returning * into balance;
 end if;
 return balance;
end $$;
create function public.limit_request(bucket text, maximum int, seconds int) returns boolean language plpgsql set search_path='' as $$
declare n int;
begin
 insert into private.rate_limits(key,hits,expires_at) values(bucket,1,now()+make_interval(secs=>seconds))
 on conflict(key) do update set hits=case when rate_limits.expires_at<=now() then 1 else least(rate_limits.hits+1,maximum+1) end,
 expires_at=case when rate_limits.expires_at<=now() then now()+make_interval(secs=>seconds) else rate_limits.expires_at end returning hits into n;
 return n<=maximum;
end $$;
create function public.add_prospect(wid uuid,b jsonb) returns uuid language plpgsql set search_path='' as $$
declare bid uuid; pid uuid; plan public.plans;
begin
 perform id from public.workspaces where id=wid for update;
 select * into plan from public.active_plan(wid);
 select id into pid from public.prospects where workspace_id=wid and url=b->>'url';
 if pid is not null then return pid; end if;
 if (select count(*) from public.prospects where workspace_id=wid)>=plan.prospect_limit then raise exception 'Prospect limit reached'; end if;
 insert into public.businesses(workspace_id,name,url,industry,location,contact,source)
 values(wid,b->>'name',b->>'url',b->>'industry',b->>'location',b->>'contact',coalesce(b->>'source','import')) returning id into bid;
 insert into public.prospects(workspace_id,business_id,name,url,industry,location,contact)
 values(wid,bid,b->>'name',b->>'url',b->>'industry',b->>'location',b->>'contact') returning id into pid;
 insert into public.activity_logs(workspace_id,action,details) values(wid,'Prospect added',jsonb_build_object('name',b->>'name'));
 return pid;
end $$;
create function public.import_prospects(wid uuid,items jsonb) returns jsonb language plpgsql set search_path='' as $$
declare b jsonb; ids jsonb:='[]';
begin
 for b in select * from jsonb_array_elements(items) loop ids:=ids||to_jsonb(public.add_prospect(wid,b)); end loop;
 return ids;
end $$;
create function public.queue_audit(wid uuid,pid uuid, target text default null,token text default null,tool text default null,monitor boolean default false) returns jsonb language plpgsql set search_path='' as $$
declare aid uuid; jid uuid; bal public.credit_balances; pl public.plans; charge text; address text;
begin
 if wid is not null then
 select * into bal from public.sync_credits(wid);
 select * into pl from public.active_plan(wid);
 select url into strict address from public.prospects where workspace_id=wid and id=pid;
 select a.id,j.id into aid,jid from public.website_audits a join public.background_jobs j on a.id=j.audit_id where a.workspace_id=wid and a.prospect_id=pid
 and (a.status in ('queued','running') or (a.status='completed' and a.created_at>now()-interval '6 hours')) order by a.created_at desc limit 1;
 if aid is not null then return jsonb_build_object('id',aid,'jobId',jid); end if;
 if monitor then
 if pl.monitor_limit<1 then raise exception 'Monitoring requires Agency'; end if;
 elsif bal.allowance>0 then charge:='allowance'; update public.credit_balances set allowance=allowance-1 where workspace_id=wid;
 elsif bal.extra>0 then charge:='extra'; update public.credit_balances set extra=extra-1 where workspace_id=wid;
 else raise exception 'No sales package credits remain'; end if;
 else
 if token is null or target is null then raise exception 'Invalid public request'; end if;
 address:=target;
 end if;
 insert into public.website_audits(workspace_id,prospect_id,url,token_hash,kind,charged_from,charged_period) values(wid,pid,address,token,tool,charge,bal.period) returning id into aid;
 insert into public.background_jobs(workspace_id,audit_id,priority) values(wid,aid,coalesce(pl.priority,-1)) returning id into jid;
 if charge is not null then insert into public.credit_transactions(workspace_id,amount,source,reference) values(wid,-1,charge,aid::text); end if;
 return jsonb_build_object('id',aid,'jobId',jid);
end $$;
create function public.fail_audit(jid uuid, ticket uuid, reason text) returns boolean language plpgsql set search_path='' as $$
declare job public.background_jobs; a public.website_audits; balance public.credit_balances;
begin
 select * into job from public.background_jobs where id=jid and lease=ticket and status='running' for update;
 if job.id is null then return false; end if;
 select * into strict a from public.website_audits where id=job.audit_id;
 if job.attempts>=3 then
 update public.background_jobs set status='failed',lease=null,error=left(reason,300) where id=jid;
 update public.website_audits set status='failed',error=left(reason,300) where id=a.id;
 if exists(select 1 from public.monitoring_targets where prospect_id=a.prospect_id and active) then
 insert into public.notifications(workspace_id,title,body) values(a.workspace_id,'Scheduled website check failed',a.url); end if;
 if a.charged_from is not null then
 select * into balance from public.sync_credits(a.workspace_id);
 update public.credit_balances set extra=extra+case when a.charged_from='extra' then 1 else 0 end,
 allowance=allowance+case when a.charged_from='allowance' and period=a.charged_period then 1 else 0 end where workspace_id=a.workspace_id;
 insert into public.credit_transactions(workspace_id,amount,source,reference) values(a.workspace_id,1,'Failed audit refund','refund/'||a.id);
 end if;
 else
 update public.background_jobs set status='queued',lease=null,available_at=now()+make_interval(secs=>job.attempts*10),error=left(reason,300) where id=jid;
 update public.website_audits set status='queued' where id=a.id;
 end if;
 return true;
end $$;
create function public.claim_audit() returns jsonb language plpgsql set search_path='' as $$
declare job public.background_jobs; a public.website_audits; p public.prospects; prefs jsonb; stale public.background_jobs;
begin
 for stale in select * from public.background_jobs where status='running' and lease_end<now() limit 10 for update skip locked loop
 perform public.fail_audit(stale.id,stale.lease,'Analysis worker timed out');
 end loop;
 select j.* into job from public.background_jobs j where j.status='queued' and available_at<=now() order by priority desc,created_at for update skip locked limit 1;
 if job.id is null then return null; end if;
 update public.background_jobs set status='running',lease=gen_random_uuid(),lease_end=now()+interval '8 minutes',attempts=attempts+1 where id=job.id returning * into job;
 update public.website_audits set status='running' where id=job.audit_id returning * into a;
 select * into p from public.prospects where id=a.prospect_id;
 select preferences into prefs from public.workspaces where id=a.workspace_id;
 return jsonb_build_object('id',job.id,'lease',job.lease,'url',a.url,'services',coalesce(prefs->'services','[]'),'industry',p.industry,'businessName',p.name,'limited',a.workspace_id is null or ((public.active_plan(a.workspace_id)).id='free' and a.charged_from is distinct from 'extra'));
end $$;
create function public.complete_audit(jid uuid,ticket uuid,report jsonb,screenshot text default null) returns boolean language plpgsql set search_path='' as $$
declare job public.background_jobs; a public.website_audits; x jsonb; old_report jsonb; diff jsonb:='{}';
begin
 select * into job from public.background_jobs where id=jid and lease=ticket and status='running' for update;
 if job.id is null then return false; end if;
 update public.website_audits set result=report,status='completed',screenshot_path=screenshot,error=null where id=job.audit_id returning * into a;
 report:=a.result;
 update public.background_jobs set status='completed',lease=null,error=null where id=jid;
 for x in select * from jsonb_array_elements(report->'usage') loop
 insert into public.api_usage(workspace_id,provider,operation,units) values(a.workspace_id,x->>'provider',x->>'operation',(x->>'units')::numeric);
 end loop;
 if a.workspace_id is null then return true; end if;
 for x in select * from jsonb_array_elements(report->'findings') loop
 insert into public.audit_findings(workspace_id,audit_id,title,category,severity,evidence,details) values(a.workspace_id,a.id,x->>'title',x->>'category',x->>'severity',x->>'evidence',x);
 end loop;
 for x in select * from jsonb_array_elements(report->'technologies') loop
 insert into public.technology_detections(workspace_id,audit_id,name,evidence) values(a.workspace_id,a.id,x->>'name',x->>'evidence');
 end loop;
 x:=report->'advertising';
 insert into public.advertisement_signals(workspace_id,audit_id,status,source,confidence,observed_at) values(a.workspace_id,a.id,x->>'status',x->>'source',x->>'confidence',(x->>'observedAt')::timestamptz);
 insert into public.opportunity_scores(workspace_id,audit_id,total,version,breakdown) values(a.workspace_id,a.id,(report#>>'{score,total}')::int,report#>>'{score,version}',report->'score');
 update public.prospects set score=(report#>>'{score,total}')::int,analyzed_at=now(),status=case when status in ('Discovered','Qualified') then 'Audit completed' else status end where id=a.prospect_id;
 insert into public.activity_logs(workspace_id,action,details) values(a.workspace_id,'Audit completed',jsonb_build_object('url',a.url,'auditId',a.id));
 if exists(select 1 from public.monitoring_targets where prospect_id=a.prospect_id and active) then
 select result into old_report from public.website_audits where id<>a.id and prospect_id=a.prospect_id and status='completed' order by created_at desc limit 1;
 if old_report is not null then
 if old_report#>'{raw,title}' is distinct from report#>'{raw,title}' then diff:=diff||jsonb_build_object('title',report#>'{raw,title}'); end if;
 if old_report#>'{raw,description}' is distinct from report#>'{raw,description}' then diff:=diff||jsonb_build_object('description',report#>'{raw,description}'); end if;
 if old_report->'technologies' is distinct from report->'technologies' then diff:=diff||jsonb_build_object('technologies',report->'technologies'); end if;
 if old_report#>'{raw,links,booking}' is distinct from report#>'{raw,links,booking}' or old_report#>'{raw,links,phone}' is distinct from report#>'{raw,links,phone}' or old_report#>'{raw,forms,total}' is distinct from report#>'{raw,forms,total}' then
 diff:=diff||jsonb_build_object('contact',jsonb_build_object('booking',report#>'{raw,links,booking}','phone',report#>'{raw,links,phone}','forms',report#>'{raw,forms,total}')); end if;
 if abs((old_report#>>'{raw,performance,mobile,score}')::numeric-(report#>>'{raw,performance,mobile,score}')::numeric)>=15 then diff:=diff||jsonb_build_object('mobilePerformance',report#>'{raw,performance,mobile,score}'); end if;
 if exists(select 1 from jsonb_array_elements(report->'findings') f where not exists(select 1 from jsonb_array_elements(old_report->'findings') prev where prev->>'id'=f->>'id')) then diff:=diff||jsonb_build_object('newFindings',true); end if;
 if diff<>'{}' then insert into public.monitoring_events(workspace_id,prospect_id,changes) values(a.workspace_id,a.prospect_id,diff);
 insert into public.notifications(workspace_id,title,body) values(a.workspace_id,'Website changes detected',a.url); end if;
 end if;
 end if;
 return true;
end $$;
create function public.save_proposal(wid uuid, doc jsonb, parts jsonb) returns uuid language plpgsql set search_path='' as $$
declare p uuid; a public.website_audits; section jsonb; pos int:=0; rid uuid;
begin
 if doc->>'id' is null then
 select * into strict a from public.website_audits where workspace_id=wid and id=(doc->>'audit_id')::uuid and status='completed';
 rid:=(doc->>'redesign_id')::uuid;
 if rid is not null and not exists(select 1 from public.redesign_projects where id=rid and workspace_id=wid and audit_id=a.id) then raise exception 'Invalid redesign'; end if;
 insert into public.proposals(workspace_id,audit_id,prospect_id,redesign_id,title,price,timeline,currency,roi)
 values(wid,a.id,a.prospect_id,rid,doc->>'title',(doc->>'price')::numeric,doc->>'timeline',coalesce(doc->>'currency','USD'),doc->'roi') returning id into p;
 update public.prospects set status='Proposal generated' where id=a.prospect_id and status in ('Discovered','Qualified','Audit completed');
 else
 update public.proposals set title=coalesce(doc->>'title',title),price=case when doc?'price' then (doc->>'price')::numeric else price end,
 timeline=coalesce(doc->>'timeline',timeline),roi=coalesce(doc->'roi',roi) where workspace_id=wid and id=(doc->>'id')::uuid returning id into strict p;
 end if;
 if parts is not null then
 delete from public.proposal_sections where proposal_id=p;
 for section in select * from jsonb_array_elements(parts) loop
 insert into public.proposal_sections(workspace_id,proposal_id,position,key,title,body,enabled)
 values(wid,p,pos,section->>'key',section->>'title',section->>'body',coalesce((section->>'enabled')::boolean,true)); pos:=pos+1;
 end loop;
 end if;
 return p;
end $$;
create function public.share_proposal(wid uuid,pid uuid,token text) returns void language plpgsql set search_path='' as $$
begin
 perform id from public.proposals where workspace_id=wid and id=pid for update;
 if not found then raise exception 'Proposal not found'; end if;
 if token is null then update public.proposal_share_links set revoked_at=now() where proposal_id=pid;
 else insert into public.proposal_share_links(workspace_id,proposal_id,token_hash) values(wid,pid,token)
 on conflict(proposal_id) do update set revoked_at=null,token_hash=excluded.token_hash;
 end if;
 update public.proposals set status=case when token is null then 'draft' else 'published' end where id=pid;
end $$;
create function public.save_redesign(wid uuid,aid uuid,doc jsonb) returns uuid language plpgsql set search_path='' as $$
declare a public.website_audits; rid uuid;
begin
 select * into strict a from public.website_audits where workspace_id=wid and id=aid and status='completed';
 insert into public.redesign_projects(workspace_id,audit_id,prospect_id,title,content) values(wid,aid,a.prospect_id,doc->>'headline',doc)
 on conflict(workspace_id,audit_id) do update set title=excluded.title,content=excluded.content returning id into rid;
 insert into public.redesign_versions(workspace_id,project_id,content) values(wid,rid,doc);
 return rid;
end $$;
create function public.set_monitor(wid uuid,pid uuid,days int,enabled boolean) returns uuid language plpgsql set search_path='' as $$
declare pl public.plans; mid uuid;
begin
 perform id from public.workspaces where id=wid for update;
 perform id from public.prospects where id=pid and workspace_id=wid;
 if not found then raise exception 'Prospect not found'; end if;
 select * into pl from public.active_plan(wid);
 if enabled and (select count(*) from public.monitoring_targets where workspace_id=wid and prospect_id<>pid and active)>=pl.monitor_limit then raise exception 'Monitoring limit reached'; end if;
 insert into public.monitoring_targets(workspace_id,prospect_id,interval_days,active) values(wid,pid,days,enabled)
 on conflict(workspace_id,prospect_id) do update set interval_days=excluded.interval_days,active=excluded.active returning id into mid;
 return mid;
end $$;
create function public.schedule_monitors() returns int language plpgsql set search_path='' as $$
declare m public.monitoring_targets; n int:=0;
begin
 for m in select * from public.monitoring_targets where active and next_check_at<=now() order by next_check_at limit 50 for update skip locked loop
 if (public.active_plan(m.workspace_id)).monitor_limit>0 then
 perform public.queue_audit(m.workspace_id,m.prospect_id,null,null,null,true);
 update public.monitoring_targets set next_check_at=now()+make_interval(days=>m.interval_days) where id=m.id;
 n:=n+1;
 else update public.monitoring_targets set active=false where id=m.id; end if;
 end loop;
 delete from private.rate_limits where expires_at<now()-interval '1 day';
 delete from public.website_audits where workspace_id is null and created_at<now()-interval '1 day';
 return n;
end $$;
create function public.process_payment(eid text,typ text,event_at bigint,wid uuid,doc jsonb) returns boolean language plpgsql set search_path='' as $$
declare pay public.payments; reversal int; granted int; plan_before text; pl public.plans;
begin
 insert into public.webhook_events(id,event_type) values(eid,typ) on conflict do nothing;
 if not found then return false; end if;
 perform id from public.workspaces where id=wid for update;
 if not found then raise exception 'Workspace not found'; end if;
 if doc?'subscription_id' then
 select plan_id into plan_before from public.subscriptions where workspace_id=wid;
 update public.subscriptions set plan_id=doc->>'plan_id',subscription_id=doc->>'subscription_id',
 status=doc->>'status',expires_at=to_timestamp((doc->>'expires')::bigint),event_time=event_at
 where workspace_id=wid and event_time<=event_at;
 if found then
 perform public.sync_credits(wid);
 if plan_before='professional' and doc->>'plan_id'='agency' then
 update public.credit_balances set allowance=least((select package_limit from public.plans where id='agency'),allowance+(select package_limit from public.plans where id='agency')-(select package_limit from public.plans where id='professional')) where workspace_id=wid;
 elsif plan_before='agency' and doc->>'plan_id'='professional' then
 update public.credit_balances set allowance=least(allowance,(select package_limit from public.plans where id='professional')) where workspace_id=wid;
 end if;
 end if;
 end if;
 if doc?'payment' then
 granted:=coalesce((doc->>'credits')::int,0);
 insert into public.payments(workspace_id,external_id,amount,currency,kind,credits_granted) values(wid,doc->>'payment',(doc->>'amount')::int,doc->>'currency',doc->>'kind',granted) on conflict do nothing;
 if found and granted>0 then
 update public.credit_balances set extra=extra+granted where workspace_id=wid;
 insert into public.credit_transactions(workspace_id,amount,source,reference) values(wid,granted,'Credit purchase',doc->>'payment');
 end if;
 end if;
 if doc?'refund' then
 select * into strict pay from public.payments where external_id=doc->>'refund' and workspace_id=wid for update;
 reversal:=ceil(pay.credits_granted::numeric * least(pay.amount,(doc->>'amount')::int) / greatest(pay.amount,1))::int;
 if reversal>pay.credits_reversed then
 update public.credit_balances set extra=extra-(reversal-pay.credits_reversed) where workspace_id=wid;
 insert into public.credit_transactions(workspace_id,amount,source,reference) values(wid,pay.credits_reversed-reversal,'Refund',eid);
 end if;
 update public.payments set refunded=greatest(refunded,(doc->>'amount')::int),credits_reversed=greatest(credits_reversed,reversal) where id=pay.id;
 end if;
 return true;
end $$;
create function public.admin_credit(wid uuid,amount int,actor uuid,reason text,request_id uuid) returns void language plpgsql set search_path='' as $$
begin
 insert into public.credit_transactions(workspace_id,amount,source,reference) values(wid,amount,'Administrator adjustment',request_id::text) on conflict do nothing;
 if found then
 update public.credit_balances set extra=extra+amount where workspace_id=wid;
 insert into public.activity_logs(workspace_id,action,details) values(wid,'Credit adjustment',jsonb_build_object('actor',actor,'reason',reason,'amount',amount));
 end if;
end $$;
do $guard$
declare f regprocedure;
begin
 for f in select p.oid::regprocedure from pg_proc p where p.pronamespace='public'::regnamespace and p.proname=any(array['active_plan','sync_credits','limit_request','add_prospect','import_prospects','queue_audit','claim_audit','complete_audit','fail_audit','save_proposal','share_proposal','save_redesign','set_monitor','schedule_monitors','process_payment','admin_credit']) loop
 execute format('revoke all on function %s from public,anon,authenticated',f);
 execute format('grant execute on function %s to service_role',f);
 end loop;
end $guard$;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
 ('pitchaudit-media','pitchaudit-media',false,1048576,array['image/jpeg','image/png','image/webp'])
 on conflict(id) do nothing;
create function public.queue_bulk(wid uuid,ids uuid[]) returns jsonb language plpgsql set search_path='' as $$
declare pid uuid; jobs jsonb:='[]';
begin
 if (public.active_plan(wid)).id<>'agency' then raise exception 'Agency plan required'; end if;
 foreach pid in array ids loop jobs:=jobs||public.queue_audit(wid,pid); end loop;
 return jobs;
end $$;
revoke all on function public.queue_bulk(uuid,uuid[]) from public,anon,authenticated;
grant execute on function public.queue_bulk(uuid,uuid[]) to service_role;
create table private.admin_logs(
 id uuid primary key default gen_random_uuid(),actor uuid not null,action text not null,
 target text,reason text,created_at timestamptz not null default now()
);
grant insert,select on private.admin_logs to service_role;
create function public.admin_change(actor uuid,cmd text,doc jsonb) returns int language plpgsql set search_path='' as $$
declare n int; j public.background_jobs; a public.website_audits;
begin
 if cmd='suspend' then
 if actor=(doc->>'userId')::uuid then raise exception 'Cannot suspend current administrator'; end if;
 update public.profiles set suspended=(doc->>'suspended')::boolean where id=(doc->>'userId')::uuid;
 elsif cmd='retry' then
 select * into strict j from public.background_jobs where id=(doc->>'jobId')::uuid and status='failed' for update;
 select * into strict a from public.website_audits where id=j.audit_id;
 if a.workspace_id is null then
 update public.background_jobs set status='queued',attempts=0,error=null,available_at=now() where id=j.id;
 update public.website_audits set status='queued',error=null where id=a.id;
 else
 -- A terminal failure refunded its original reservation. Requeue through normal billing.
 perform public.queue_audit(a.workspace_id,a.prospect_id,null,null,null,a.charged_from is null);
 end if;
 elsif cmd='plan' then
 update public.plans set package_limit=(doc->>'package_limit')::int,prospect_limit=(doc->>'prospect_limit')::int,
 monitor_limit=(doc->>'monitor_limit')::int,discovery_limit=(doc->>'discovery_limit')::int where id=doc->>'id';
 elsif cmd='announcement' then
 insert into public.notifications(workspace_id,title,body) select id,'System announcement',doc->>'message' from public.workspaces;
 else raise exception 'Invalid administrative action'; end if;
 get diagnostics n=row_count;
 insert into private.admin_logs(actor,action,target,reason) values(actor,cmd,coalesce(doc->>'id',doc->>'userId',doc->>'jobId'),doc->>'reason');
 return n;
end $$;
revoke all on function public.admin_change(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.admin_change(uuid,text,jsonb) to service_role;
create function public.operational_metrics() returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('users',(select count(*) from public.profiles),'suspended',(select count(*) from public.profiles where suspended),
 'subscriptions',(select count(*) from public.subscriptions where status in ('active','trialing') and expires_at>now()),
 'revenue',(select coalesce(sum(amount-refunded),0) from public.payments where currency='usd'),'refunds',(select coalesce(sum(refunded),0) from public.payments where currency='usd'),
 'failedJobs',(select count(*) from public.background_jobs where status='failed'),'queuedJobs',(select count(*) from public.background_jobs where status='queued'),
 'apiOperations',(select count(*) from public.api_usage),'rateLimitedBuckets',(select count(*) from private.rate_limits where expires_at>now()),
 'creditsUsed',(select coalesce(-sum(amount),0) from public.credit_transactions where amount<0 and source in ('allowance','extra')))
$$;
revoke all on function public.operational_metrics() from public,anon,authenticated;
grant execute on function public.operational_metrics() to service_role;

