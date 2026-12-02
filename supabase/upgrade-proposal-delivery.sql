-- SiteToPitch proposal delivery upgrade for an existing SiteToPitch database.
-- Run this complete file in the Supabase SQL Editor. Existing published links remain valid.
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

commit;
