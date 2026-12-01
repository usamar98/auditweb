alter table public.business_evidence add column confirmed boolean not null default false,add column confidence text not null default 'low';
create index evidence_recent on public.business_evidence(prospect_id,observed_at desc) where confirmed;

-- A row lock on the prospect serializes audit completion and agency-supplied observations.
create function private.attribute_advertising() returns trigger language plpgsql set search_path='' as $$
declare evidence public.business_evidence; f jsonb; factors jsonb:='[]'; total int; old_points int; label text;
begin
 if new.result is null or new.prospect_id is null then return new; end if;
 perform id from public.prospects where id=new.prospect_id for update;
 select * into evidence from public.business_evidence where prospect_id=new.prospect_id and workspace_id=new.workspace_id and confirmed
 and observed_at>now()-interval '30 days' order by observed_at desc limit 1;
 if evidence.id is null then return new; end if;
 for f in select * from jsonb_array_elements(new.result#>'{score,factors}') loop
 if f->>'name'='Commercial intent' then old_points:=(f->>'points')::int;
 f:=f||jsonb_build_object('points',20,'reason','Agency-confirmed public advertising evidence recorded on '||to_char(evidence.observed_at,'YYYY-MM-DD')||'.'); end if;
 factors:=factors||f;
 end loop;
 new.result:=new.result||jsonb_build_object('advertising',jsonb_build_object('status','Confirmed advertising activity','source',evidence.source,'observedAt',evidence.observed_at,'confidence',evidence.confidence,'evidence',evidence.evidence));
 if old_points is not null then
 total:=least(100,(new.result#>>'{score,total}')::int+20-old_points);
 label:=case when total>=80 then 'High priority' when total>=60 then 'Strong opportunity' when total>=40 then 'Moderate opportunity' else 'Low priority' end;
 new.result:=jsonb_set(new.result,'{score}',(new.result->'score')||jsonb_build_object('factors',factors,'total',total,'label',label));
 end if;
 return new;
end $$;
create trigger attributed_evidence before update of result on public.website_audits for each row execute function private.attribute_advertising();
create function private.sync_advertising() returns trigger language plpgsql set search_path='' as $$
begin
 if new.result is null or new.prospect_id is null or new.result#>>'{advertising,status}'<>'Confirmed advertising activity' then return null;end if;
 update public.opportunity_scores set total=(new.result#>>'{score,total}')::int,breakdown=new.result->'score' where audit_id=new.id;
 update public.advertisement_signals set status=new.result#>>'{advertising,status}',source=new.result#>>'{advertising,source}',observed_at=(new.result#>>'{advertising,observedAt}')::timestamptz,confidence=new.result#>>'{advertising,confidence}' where audit_id=new.id;
 update public.prospects set score=(new.result#>>'{score,total}')::int where id=new.prospect_id;
 return null;
end $$;
create trigger sync_advertising after update of result on public.website_audits for each row execute function private.sync_advertising();
create function public.record_ad_evidence(wid uuid,pid uuid,link text,note text,verified boolean) returns uuid language plpgsql set search_path='' as $$
declare eid uuid; aid uuid;
begin
 select id into aid from public.website_audits where workspace_id=wid and prospect_id=pid and status='completed' order by created_at desc limit 1 for update;
 perform id from public.prospects where workspace_id=wid and id=pid for update;
 if not found then raise exception 'Prospect not found'; end if;
 insert into public.business_evidence(workspace_id,prospect_id,source,evidence,confirmed,confidence) values(wid,pid,link,note,verified,case when verified then 'medium' else 'low' end) returning id into eid;
 if verified and aid is not null then update public.website_audits set result=result where id=aid; end if;
 return eid;
end $$;
revoke all on function public.record_ad_evidence(uuid,uuid,text,text,boolean) from public,anon,authenticated;
grant execute on function public.record_ad_evidence(uuid,uuid,text,text,boolean) to service_role;
revoke all on function private.attribute_advertising(), private.sync_advertising() from public,anon,authenticated;
