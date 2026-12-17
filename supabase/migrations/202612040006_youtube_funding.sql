begin;
-- One cumulative, owner-reported allocation per episode. Updating replaces the
-- previous amount; it is never treated as another payment or a live YouTube feed.
create table public.fund_youtube_totals (
 goal_id uuid primary key references public.fund_goals(id),
 amount_minor bigint not null check(amount_minor between 0 and 100000000),
 currency text not null default 'USD' check(currency='USD'),
 estimated boolean not null default true,
 source_note text not null check(length(btrim(source_note)) between 3 and 300),
 reported_on date not null,
 version integer not null check(version>0),
 updated_at timestamptz not null default now()
);
alter table public.fund_youtube_totals enable row level security;
revoke all on public.fund_youtube_totals from public,anon,authenticated;
grant select on public.fund_youtube_totals to authenticated;
create policy fund_youtube_owner on public.fund_youtube_totals for select to authenticated using(public.fund_is_admin());

create or replace function public.fund_total(p_goal uuid) returns bigint language sql stable security definer set search_path='' as $$
 select coalesce((select sum(amount_minor) from public.fund_payments where goal_id=p_goal and status='counted'),0)::bigint
      + coalesce((select sum(amount_minor) from public.fund_adjustments where goal_id=p_goal),0)::bigint
      + coalesce((select amount_minor from public.fund_youtube_totals where goal_id=p_goal),0)::bigint;
$$;

create function public.fund_save_youtube_total(p_request uuid,p_goal uuid,p_amount bigint,p_currency text,p_estimated boolean,p_source_note text,p_reported_on date,p_expected_version integer)
returns integer language plpgsql security definer set search_path='' as $$
declare previous public.fund_youtube_totals; prior_request public.fund_audit; payload jsonb; next_version integer;
begin
 if not public.fund_is_admin() then raise exception 'Owner access required'; end if;
 perform pg_advisory_xact_lock(43672601);
 if p_request is null or p_goal is null or p_amount is null or p_amount<0 or p_amount>100000000
 or p_currency is distinct from 'USD' or p_estimated is null or p_source_note is null or length(btrim(p_source_note)) not between 3 and 300
 or p_reported_on is null or p_reported_on>current_date or p_expected_version is null or p_expected_version<0
 or not exists(select 1 from public.fund_goals where id=p_goal) then raise exception 'Invalid YouTube total; enter the USD allocation and its source'; end if;
 payload:=jsonb_build_object('amountMinor',p_amount,'currency',p_currency,'estimated',p_estimated,'sourceNote',btrim(p_source_note),'reportedOn',p_reported_on,'expectedVersion',p_expected_version);
 select * into prior_request from public.fund_audit where id=p_request;
 if prior_request.id is not null then
  if prior_request.event<>'youtube_total_updated' or prior_request.goal_id<>p_goal or prior_request.details->'input'<>payload then raise exception 'Request identifier conflict'; end if;
  return (prior_request.details->>'version')::integer;
 end if;
 select * into previous from public.fund_youtube_totals where goal_id=p_goal for update;
 if coalesce(previous.version,0)<>p_expected_version then raise exception 'This total changed. Refresh the ledger before saving again.'; end if;
 if public.fund_total(p_goal)-coalesce(previous.amount_minor,0)+p_amount<0 then raise exception 'Correction would make the total negative'; end if;
 next_version:=coalesce(previous.version,0)+1;
 insert into public.fund_youtube_totals(goal_id,amount_minor,estimated,source_note,reported_on,version)
 values(p_goal,p_amount,p_estimated,btrim(p_source_note),p_reported_on,next_version)
 on conflict(goal_id) do update set amount_minor=excluded.amount_minor,estimated=excluded.estimated,source_note=excluded.source_note,reported_on=excluded.reported_on,version=excluded.version,updated_at=now();
 insert into public.fund_audit(id,goal_id,actor_id,event,details)
 values(p_request,p_goal,auth.uid(),'youtube_total_updated',jsonb_build_object('input',payload,'previousAmountMinor',coalesce(previous.amount_minor,0),'amountMinor',p_amount,'version',next_version));
 return next_version;
end;$$;
revoke all on function public.fund_save_youtube_total(uuid,uuid,bigint,text,boolean,text,date,integer) from public;
grant execute on function public.fund_save_youtube_total(uuid,uuid,bigint,text,boolean,text,date,integer) to authenticated;

-- Public output contains aggregates only, with no source notes or donor data.
create or replace function public.fund_public_goal() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',g.id,'title',g.title,'targetMinor',g.target_minor,'raisedMinor',public.fund_total(g.id),'currency',g.currency,'updatedAt',now(),
 'sources',jsonb_build_object(
  'kofiMinor',coalesce((select sum(amount_minor) from public.fund_payments where goal_id=g.id and status='counted'),0),
  'adjustmentMinor',coalesce((select sum(amount_minor) from public.fund_adjustments where goal_id=g.id),0),
  'youtubeMinor',coalesce(y.amount_minor,0),'youtubeEstimated',coalesce(y.estimated,false),'youtubeReportedOn',y.reported_on))
 from public.fund_goals g left join public.fund_youtube_totals y on y.goal_id=g.id where g.environment='live' and g.ends_at is null;
$$;
commit;
