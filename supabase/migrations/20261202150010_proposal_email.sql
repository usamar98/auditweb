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
