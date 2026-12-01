alter table public.proposals add constraint proposals_workspace_id_id_key unique(workspace_id,id);
create table public.engagement_email_delivery (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  proposal_id uuid not null,
  event text not null check (event in ('meeting','contact')),
  day date not null default (now() at time zone 'UTC')::date,
  created_at timestamptz not null default now(),
  delivered_at timestamptz,
  unique (workspace_id,proposal_id,event,day),
  foreign key(workspace_id,proposal_id) references public.proposals(workspace_id,id) on delete cascade
);
create index engagement_delivery_pending on public.engagement_email_delivery(created_at) where delivered_at is null;
alter table public.engagement_email_delivery enable row level security;
revoke all on public.engagement_email_delivery from public,anon,authenticated;
grant select,insert,update,delete on public.engagement_email_delivery to service_role;
