-- A published link or a click is not proof that a proposal was sent.
-- Only a confirmed send or an explicit owner action starts a reminder.
alter table public.proposals add column sent_at timestamptz;
alter table public.prospects add column follow_up_proposal_id uuid references public.proposals(id) on delete set null;
create index lead_follow_up_proposal on public.prospects(follow_up_proposal_id) where follow_up_proposal_id is not null;
create index lead_latest_pitch on public.proposals(workspace_id,prospect_id,created_at desc,id);
create index lead_latest_audit on public.website_audits(workspace_id,prospect_id,created_at desc);
create index lead_latest_listing on public.discovery_saved(workspace_id,prospect_id,created_at desc);
create index lead_score on public.prospects(workspace_id,score desc nulls last);

create function private.manage_lead_reminder() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  -- A manual reschedule takes ownership of this reminder.
  if new.follow_up_at is distinct from old.follow_up_at
     and new.follow_up_proposal_id is not distinct from old.follow_up_proposal_id then
    new.follow_up_proposal_id := null;
  end if;
  if new.status in ('Won','Lost') or
     (new.follow_up_proposal_id is not null and new.status in ('Replied','Negotiation','Interested','Meeting booked')) or
     (old.follow_up_proposal_id is not null and new.follow_up_proposal_id is null and new.follow_up_at is not distinct from old.follow_up_at)
  then
    new.follow_up_at := null;
    new.follow_up_proposal_id := null;
  end if;
  if new.follow_up_at is distinct from old.follow_up_at then
    new.follow_up_notified_for := null;
  end if;
  return new;
end $$;
create trigger manage_lead_reminder before update of status,follow_up_at,follow_up_proposal_id on public.prospects
  for each row execute function private.manage_lead_reminder();

-- Ignore any reminders on deals that were closed before this migration.
create or replace function public.dispatch_research_reminders(wid uuid)
returns integer language plpgsql set search_path='' as $$
declare sent integer;
begin
  with due as (
    select p.id from public.prospects p where (wid is null or p.workspace_id=wid)
    and p.status not in ('Won','Lost') and p.follow_up_at<=now() and p.follow_up_at is distinct from p.follow_up_notified_for
    order by p.follow_up_at limit 100 for update skip locked
  ), marked as (
    update public.prospects p set follow_up_notified_for=p.follow_up_at from due where p.id=due.id
    returning p.workspace_id,p.name,p.follow_up_at
  )
  insert into public.notifications(workspace_id,title,body) select workspace_id,'Prospect follow-up due',name||' · '||to_char(follow_up_at,'YYYY-MM-DD') from marked;
  get diagnostics sent=row_count;
  return sent;
end $$;

create function public.mark_proposal_sent(wid uuid,pid uuid) returns boolean
language plpgsql security invoker set search_path='' as $$
declare lead uuid;
begin
  -- Lock the same row as respond_to_proposal. Repeated deliveries cannot
  -- postpone a reminder or recreate one after the user has dismissed it.
  update public.proposals set sent_at=now()
    where workspace_id=wid and id=pid and status='published' and sent_at is null
    returning prospect_id into lead;
  if not found then return false; end if;
  if exists(select from public.proposal_responses where workspace_id=wid and proposal_id=pid) then return true; end if;
  update public.prospects
    set status='Contacted',
        follow_up_proposal_id=case when follow_up_at is null or follow_up_proposal_id is not null then pid end,
        follow_up_at=case when follow_up_at is null or follow_up_proposal_id is not null then now()+interval '3 days' else follow_up_at end
    where workspace_id=wid and id=lead and status in
      ('Discovered','Qualified','Researched','Pitch ready','Audit completed','Proposal generated','Contacted');
  return true;
end $$;

create function private.proposal_delivered() returns trigger
language plpgsql security invoker set search_path='' as $$
declare wid uuid;
begin
  if tg_table_name='proposal_email_requests' then
    wid:=new.workspace_id;
  else
    select workspace_id into wid from public.proposals where id=new.proposal_id;
  end if;
  perform public.mark_proposal_sent(wid,new.proposal_id);
  return new;
end $$;
create trigger email_sent after update of accepted_at on public.proposal_email_requests
  for each row when (old.accepted_at is null and new.accepted_at is not null)
  execute function private.proposal_delivered();
create trigger telegram_sent after update of state on public.proposal_telegram_delivery
  for each row when (old.state is distinct from 'accepted' and new.state='accepted')
  execute function private.proposal_delivered();

create function private.lead_responded() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  -- Keep manually scheduled meetings and reminders for other proposals.
  update public.prospects p set status='Replied'
    from public.proposals q
    where q.id=new.proposal_id and q.workspace_id=new.workspace_id
      and p.workspace_id=q.workspace_id and p.id=q.prospect_id
      and p.status in ('Discovered','Qualified','Researched','Pitch ready','Audit completed','Proposal generated','Contacted')
      and (p.follow_up_proposal_id=q.id or (p.follow_up_proposal_id is null and not exists (
        select from public.proposals newer where newer.workspace_id=p.workspace_id and newer.prospect_id=p.id
          and newer.id<>q.id and newer.sent_at>coalesce(q.sent_at,q.created_at)
      )));
  return new;
end $$;
create trigger lead_responded after insert on public.proposal_responses
  for each row execute function private.lead_responded();
revoke all on function private.manage_lead_reminder(),private.proposal_delivered(),private.lead_responded(),public.mark_proposal_sent(uuid,uuid)
  from public,anon,authenticated;
grant execute on function public.mark_proposal_sent(uuid,uuid) to service_role;

-- Read the latest related records for each lead independently of the other
-- workspace pages. No client role can query this view or the totals directly.
create view public.lead_pipeline with (security_invoker=true) as
select p.id,p.workspace_id,p.name,p.industry,p.location,p.url,p.tags,p.status,p.score,p.analyzed_at,
       p.created_at,p.follow_up_at,p.last_contact_check,
       coalesce(p.follow_up_at<=now(),false) and p.status not in ('Won','Lost') as due,
       p.status not in ('Won','Lost') and p.url is not null and q.id is null and k.id is null and coalesce(a.status,'') not in ('queued','running') as ready,
       concat_ws(' ',p.name,p.industry,p.location,p.url,array_to_string(p.tags,' ')) as search_text,
       q.id as proposal_id,q.status as proposal_status,q.sent_at,e.event as engagement,k.id as pending_id,
       a.id as audit_id,a.status as audit_status,
       (select ds.opportunity->>'priority' from public.discovery_saved ds where ds.workspace_id=p.workspace_id and ds.prospect_id=p.id
         order by ds.created_at desc limit 1) as listing_priority,
       (select count(*) from public.prospect_contacts c where c.workspace_id=p.workspace_id and c.prospect_id=p.id) as contacts
from public.prospects p
left join lateral (select id,status,sent_at from public.proposals
  where workspace_id=p.workspace_id and prospect_id=p.id order by created_at desc,id limit 1) q on true
left join lateral (select event from public.proposal_events
  where workspace_id=p.workspace_id and proposal_id=q.id and event in ('accepted','declined','contact','meeting','viewed','opened')
  order by (event in ('accepted','declined')) desc, created_at desc limit 1) e on true
left join lateral (select id from public.quick_pitches
  where workspace_id=p.workspace_id and prospect_id=p.id and proposal_id is null
  order by created_at desc limit 1) k on true
left join lateral (select id,status from public.website_audits
  where workspace_id=p.workspace_id and prospect_id=p.id and url=p.url
  order by created_at desc limit 1) a on true;

-- One amount per won lead. Prefer the accepted terms, including the chosen
-- package price. A published quote is only an estimate, never a payment.
create function public.won_deal_totals(wid uuid) returns table(currency text, deals bigint, amount numeric, priced bigint)
language sql stable security invoker set search_path='' as $$
  with amounts as (
    select case when r.agreed_terms is not null then r.agreed_terms->>'currency' else q.currency end as unit,
      case when r.package_name is not null then
        (select (x->>'price')::numeric from jsonb_array_elements(r.agreed_terms->'packages') x where x->>'name'=r.package_name limit 1)
        when r.agreed_terms is not null then (r.agreed_terms->>'price')::numeric else q.price end as value
    from public.prospects p
    left join lateral (select t.agreed_terms,t.package_name from public.proposal_responses t
      join public.proposals s on s.id=t.proposal_id and s.workspace_id=t.workspace_id
      where t.workspace_id=wid and s.prospect_id=p.id and t.decision='accepted'
      order by t.created_at desc limit 1) r on true
    left join lateral (select s.currency,s.price from public.proposals s
      where s.workspace_id=wid and s.prospect_id=p.id and s.status='published'
      order by s.created_at desc,s.id limit 1) q on true
    where p.workspace_id=wid and p.status='Won'
  )
  select unit,count(*),coalesce(sum(value),0),count(value) from amounts group by unit order by unit
$$;
revoke all on public.lead_pipeline from public,anon,authenticated;
revoke all on function public.won_deal_totals(uuid) from public,anon,authenticated;
grant select on public.lead_pipeline to service_role;
grant execute on function public.won_deal_totals(uuid) to service_role;
