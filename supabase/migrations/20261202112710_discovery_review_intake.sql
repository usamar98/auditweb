-- This public identifier permits submissions only. Reading the inbox requires a workspace session.
create table public.discovery_intake_links (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  token uuid not null unique default gen_random_uuid()
);

create table public.discovery_intake_requests (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  created_at timestamptz not null default now(),
  business_name text not null check (length(business_name) between 1 and 120),
  url text not null check (length(url) between 1 and 2048),
  email text not null check (length(email) between 3 and 254),
  consent_version text not null,
  prospect_id uuid,
  unique (workspace_id, email, url),
  foreign key (workspace_id, prospect_id) references public.prospects(workspace_id,id)
    on delete set null (prospect_id)
);
create index discovery_intake_inbox on public.discovery_intake_requests (workspace_id, created_at desc, id desc);

alter table public.discovery_intake_links enable row level security;
alter table public.discovery_intake_requests enable row level security;
revoke all on public.discovery_intake_links, public.discovery_intake_requests from public, anon, authenticated;
grant select, insert, update, delete on public.discovery_intake_links to service_role;
grant select, insert, update on public.discovery_intake_requests to service_role;

create function public.submit_discovery_review(
  link_token uuid, business_name text, site_url text, contact_email text, consent_given boolean
) returns void language plpgsql security invoker set search_path = '' as $$
declare wid uuid;
begin
  if consent_given is not true then raise exception 'Consent required'; end if;
  select l.workspace_id into strict wid from public.discovery_intake_links l where l.token = link_token for share;
  insert into public.discovery_intake_requests(workspace_id, business_name, url, email, consent_version)
  values (wid, trim(business_name), site_url, lower(trim(contact_email)), 'website-review-follow-up-v1')
  on conflict (workspace_id, email, url) do nothing;
end $$;

create function public.accept_discovery_review(wid uuid, request_id uuid)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare intake public.discovery_intake_requests; pid uuid;
begin
  select * into strict intake from public.discovery_intake_requests
    where workspace_id = wid and id = request_id for update;
  if intake.prospect_id is not null then return intake.prospect_id; end if;
  pid := public.add_prospect(wid, jsonb_build_object('name', intake.business_name, 'url', intake.url,
    'contact', intake.email, 'source', 'Website review request'));
  insert into public.business_evidence(workspace_id, prospect_id, source, evidence, observed_at)
    values (wid, pid, 'Website review request', 'A visitor requested a website review and agreed to follow-up about this site.', intake.created_at);
  update public.discovery_intake_requests set prospect_id = pid where id = intake.id;
  return pid;
end $$;

revoke all on function public.submit_discovery_review(uuid,text,text,text,boolean),
  public.accept_discovery_review(uuid,uuid) from public, anon, authenticated;
grant execute on function public.submit_discovery_review(uuid,text,text,text,boolean),
  public.accept_discovery_review(uuid,uuid) to service_role;
