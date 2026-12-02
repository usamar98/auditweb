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
