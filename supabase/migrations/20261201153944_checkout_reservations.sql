alter table public.subscriptions add column checkout_nonce uuid,add column checkout_price text,add column checkout_expires timestamptz,add column checkout_session text;
create function public.reserve_subscription_checkout(wid uuid,price text) returns jsonb language plpgsql set search_path='' as $$
declare s public.subscriptions;
begin
 select * into strict s from public.subscriptions where workspace_id=wid for update;
 if s.subscription_id is not null and s.status not in ('canceled','incomplete_expired') then raise exception 'Use the billing portal to change an existing subscription'; end if;
 if s.checkout_nonce is null or s.checkout_expires<=now() then
 update public.subscriptions set checkout_nonce=gen_random_uuid(),checkout_price=price,checkout_expires=now()+interval '61 minutes',checkout_session=null where workspace_id=wid returning * into s;
 end if;
 return jsonb_build_object('nonce',s.checkout_nonce,'price',s.checkout_price,'expires',extract(epoch from s.checkout_expires)::bigint,'session',s.checkout_session);
end $$;
revoke all on function public.reserve_subscription_checkout(uuid,text) from public,anon,authenticated;
grant execute on function public.reserve_subscription_checkout(uuid,text) to service_role;
-- Browser reads of the detailed engagement ledger use the same entitlement as the API.
create function private.analytics_allowed(wid uuid) returns boolean language sql stable security definer set search_path='' as $$
 select private.member_of(wid) and coalesce((public.active_plan(wid)).analytics,false)
$$;
revoke all on function private.analytics_allowed(uuid) from public,anon;
grant execute on function private.analytics_allowed(uuid) to authenticated;
drop policy workspace_read on public.proposal_events;
create policy workspace_read on public.proposal_events for select to authenticated using(private.analytics_allowed(workspace_id));

