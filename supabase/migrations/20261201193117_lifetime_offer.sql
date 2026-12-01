-- Preserve the historical recurring contract separately from the one-time purchase.
create table private.offer_rollout (
  singleton boolean primary key default true check (singleton),
  changed_at timestamptz not null default now()
);
insert into private.offer_rollout default values;
grant select on private.offer_rollout to service_role;
create function private.offer_at(at_time timestamptz) returns text language sql immutable set search_path='' as $$
 select case when at_time<timestamptz '2026-12-16T19:00:00Z' then 'lifetime' else 'monthly' end
$$;
revoke all on function private.offer_at(timestamptz) from public,anon,authenticated;
grant execute on function private.offer_at(timestamptz) to service_role;
revoke execute on function public.reserve_subscription_checkout(uuid,text) from service_role;
create unique index one_active_lifetime_per_workspace on public.payments(workspace_id)
 where kind='lifetime' and refunded<amount;
alter table public.subscriptions add column checkout_offer text;

create function private.has_lifetime(wid uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from public.payments where workspace_id=wid and kind='lifetime' and refunded<amount)
$$;
revoke all on function private.has_lifetime(uuid) from public,anon,authenticated;
grant execute on function private.has_lifetime(uuid) to service_role;

create or replace function public.active_plan(wid uuid) returns public.plans language sql stable set search_path='' as $$
 select p from public.plans p where p.id=case when private.has_lifetime(wid) then 'agency' else
 coalesce((select plan_id from public.subscriptions where workspace_id=wid and status in ('active','trialing') and expires_at>now()),'free') end
$$;
create function public.billing_state(wid uuid) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('lifetime',private.has_lifetime(wid),'subscriptionStatus',s.status,'hasCustomer',s.customer_id is not null,
 'lifetimePurchasedAt',(select extract(epoch from p.created_at)::bigint from public.payments p where p.workspace_id=wid and p.kind='lifetime' and p.refunded<p.amount),
 'hasSubscription',s.subscription_id is not null and s.status not in ('canceled','incomplete_expired'),
 'legacySalesEndedAt',extract(epoch from (select changed_at from private.offer_rollout))::bigint)
 from public.subscriptions s where s.workspace_id=wid
$$;

create function public.reserve_offer_checkout(wid uuid,offer text,price text) returns jsonb language plpgsql set search_path='' as $$
declare s public.subscriptions; cutoff constant timestamptz:='2026-12-16T19:00:00Z';
begin
 select * into strict s from public.subscriptions where workspace_id=wid for update;
 if offer is distinct from private.offer_at(now()) then raise exception 'This price is no longer available'; end if;
 if private.has_lifetime(wid) then raise exception 'Lifetime access is already active'; end if;
 if offer='monthly' and s.subscription_id is not null and s.status not in ('canceled','incomplete_expired') then raise exception 'Use the billing portal to change an existing subscription'; end if;
 if s.checkout_nonce is null or s.checkout_expires<=now() or
   (s.checkout_session is null and (s.checkout_offer is distinct from offer or s.checkout_price is distinct from price
     or s.checkout_expires<=now()+interval '31 minutes'
     or (offer='lifetime' and now()>=cutoff-interval '31 minutes' and s.checkout_expires-interval '61 minutes'<cutoff-interval '31 minutes'))) then
 update public.subscriptions set checkout_nonce=gen_random_uuid(),checkout_offer=offer,checkout_price=price,checkout_expires=now()+interval '61 minutes',checkout_session=null
 where workspace_id=wid returning * into strict s;
 end if;
 return jsonb_build_object('nonce',s.checkout_nonce,'price',s.checkout_price,'expires',extract(epoch from s.checkout_expires)::bigint,'session',s.checkout_session);
end $$;

-- Store the entitlement and payment together. Distinct completed sessions for one workspace
-- cannot produce two valid Lifetime purchases. The caller refunds a rejected captured charge.
create function public.fulfill_lifetime(wid uuid,eid text,payment_id text,paid_at bigint,returned int default 0)
returns text language plpgsql set search_path='' as $$
declare p public.payments; kind_value text; previous_plan public.plans; full_plan public.plans;
begin
 perform id from public.workspaces where id=wid for update;
 if not found then raise exception 'Workspace not found'; end if;
 if payment_id is null or length(payment_id)<1 or returned not between 0 and 19900 then raise exception 'Invalid payment details'; end if;
 insert into public.webhook_events(id,event_type) values(eid,'checkout.session.completed') on conflict do nothing;
 select * into p from public.payments where external_id=payment_id;
 if found then
   if p.workspace_id<>wid then raise exception 'Payment ownership mismatch'; end if;
   return case when p.kind='lifetime' then case when p.refunded<p.amount then 'granted' else 'refunded' end else 'rejected' end;
 end if;
 select * into previous_plan from public.active_plan(wid);
 kind_value:=case when private.offer_at(to_timestamp(paid_at))='lifetime' and not private.has_lifetime(wid) then 'lifetime' else 'rejected_lifetime' end;
 insert into public.payments(workspace_id,external_id,amount,currency,kind,refunded,created_at) values(wid,payment_id,19900,'usd',kind_value,returned,to_timestamp(paid_at));
 if kind_value<>'lifetime' then return 'rejected'; end if;
 if returned=19900 then return 'refunded'; end if;
 perform public.sync_credits(wid);
 if previous_plan.id='professional' then
   select * into full_plan from public.plans where id='agency';
   update public.credit_balances set allowance=least(full_plan.package_limit,allowance+full_plan.package_limit-previous_plan.package_limit) where workspace_id=wid;
 end if;
 return 'granted';
end $$;
revoke all on function public.billing_state(uuid),public.reserve_offer_checkout(uuid,text,text),public.fulfill_lifetime(uuid,text,text,bigint,int) from public,anon,authenticated;
grant execute on function public.billing_state(uuid),public.reserve_offer_checkout(uuid,text,text),public.fulfill_lifetime(uuid,text,text,bigint,int) to service_role;

create function private.after_lifetime_refund() returns trigger language plpgsql set search_path='' as $$
declare effective public.plans; full_plan public.plans; b public.credit_balances;
begin
 if new.kind='lifetime' and old.refunded<old.amount and new.refunded>=new.amount then
   select * into effective from public.active_plan(new.workspace_id);
   select * into b from public.credit_balances where workspace_id=new.workspace_id for update;
   perform public.sync_credits(new.workspace_id);
   if effective.id='professional' and b.period=to_char(now() at time zone 'UTC','YYYY-MM') then
     select * into full_plan from public.plans where id='agency';
     update public.credit_balances set allowance=greatest(0,allowance-full_plan.package_limit+effective.package_limit) where workspace_id=new.workspace_id;
   end if;
 end if;
 return null;
end $$;
create trigger sync_lifetime_refund after update of refunded on public.payments for each row execute function private.after_lifetime_refund();
revoke all on function private.after_lifetime_refund() from public,anon,authenticated;

-- Subscription webhooks can arrive after a Lifetime upgrade. Quota changes follow the
-- effective entitlement so a replayed recurring-plan update cannot reset Lifetime usage.
create or replace function public.process_payment(eid text,typ text,event_at bigint,wid uuid,doc jsonb) returns boolean language plpgsql set search_path='' as $$
declare pay public.payments; reversal int; granted int; plan_before text; pl public.plans;
begin
 insert into public.webhook_events(id,event_type) values(eid,typ) on conflict do nothing;
 if not found then return false; end if;
 perform id from public.workspaces where id=wid for update;
 if not found then raise exception 'Workspace not found'; end if;
 if doc?'subscription_id' then
 select (public.active_plan(wid)).id into plan_before;
 update public.subscriptions set plan_id=doc->>'plan_id',subscription_id=doc->>'subscription_id',
 status=doc->>'status',expires_at=to_timestamp((doc->>'expires')::bigint),event_time=event_at
 where workspace_id=wid and event_time<=event_at;
 if found then
   select * into pl from public.active_plan(wid);
   perform public.sync_credits(wid);
   if plan_before='professional' and pl.id='agency' then
     update public.credit_balances set allowance=least(pl.package_limit,allowance+pl.package_limit-(select package_limit from public.plans where id=plan_before)) where workspace_id=wid;
   elsif plan_before='agency' and pl.id='professional' then
     update public.credit_balances set allowance=least(allowance,pl.package_limit) where workspace_id=wid;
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
