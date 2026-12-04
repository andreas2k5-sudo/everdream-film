begin;
-- Opt-in names live in a private fulfilment queue, never in the public funding API.
alter table public.portal_badges drop constraint portal_badges_badge_check;
alter table public.portal_badges add constraint portal_badges_badge_check check(badge in ('first-chapter','founding-member','archivist','first-words','lorekeeper','artists-mark','patron'));
create table public.perk_requests (
 id uuid primary key,
 member_id uuid not null references auth.users(id) on delete cascade,
 reference text not null check(length(btrim(reference)) between 3 and 200),
 greeting_name text not null default '' check(length(greeting_name)<=60),
 pronunciation text not null default '' check(length(pronunciation)<=300),
 public_consent boolean not null default false,
 status text not null default 'requested' check(status in ('requested','approved','delivered','declined','eligibility_lost')),
 payment_id uuid unique references public.fund_payments(id),
 goal_id uuid references public.fund_goals(id),
 creator_note text not null default '' check(length(creator_note)<=300),
 episode_id text check(episode_id ~ '^[A-Za-z0-9_-]{11}$'),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 unique(member_id,reference),
 check(not public_consent or length(btrim(greeting_name))>=1),
 check(status not in ('approved','delivered','eligibility_lost') or payment_id is not null)
);
create table public.perk_events (
 id uuid primary key default gen_random_uuid(),request_id uuid not null references public.perk_requests(id) on delete cascade,
 actor uuid references auth.users(id) on delete set null,event text not null,created_at timestamptz not null default now()
);
alter table public.perk_requests enable row level security;
alter table public.perk_events enable row level security;
revoke all on public.perk_requests,public.perk_events from public,anon,authenticated;
grant select on public.perk_requests to authenticated;
create policy perk_private on public.perk_requests for select to authenticated using(member_id=(select auth.uid()) or public.fund_is_admin());
create policy perk_events_admin on public.perk_events for select to authenticated using(public.fund_is_admin());
grant select on public.perk_events to authenticated;
create function public.perk_eligible(p_payment uuid) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select p.environment='live' and p.status='counted' and p.currency='USD' and
 p.amount_minor+coalesce((select sum(a.amount_minor) from public.fund_adjustments a where a.payment_id=p.id and a.kind='refund'),0)>=10000
 from public.fund_payments p where p.id=p_payment),false);
$$;
create function public.perk_refresh_badge(p_member uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.perk_requests r where r.member_id=p_member and r.status in ('approved','delivered') and public.perk_eligible(r.payment_id)) then
  insert into public.portal_badges(member_id,badge) values(p_member,'patron') on conflict do nothing;
 else delete from public.portal_badges where member_id=p_member and badge='patron'; end if;
end;$$;
create function public.perk_request(p_id uuid,p_reference text,p_name text,p_note text,p_consent boolean) returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=public.portal_member(); prior public.perk_requests;
begin
 if p_id is null or p_reference is null or length(btrim(p_reference)) not between 3 and 200 or p_name is null or length(p_name)>60 or p_note is null or length(p_note)>300 or p_consent is null or (p_consent and length(btrim(p_name))<1) then raise exception 'Add a valid payment reference and your chosen greeting name.'; end if;
 perform pg_advisory_xact_lock(hashtext(u::text));
 select * into prior from public.perk_requests where member_id=u and (id=p_id or reference=btrim(p_reference)) limit 1 for update;
 if prior.id is not null then
  if prior.status<>'requested' then raise exception 'This request has already been reviewed. Contact Andy for changes.'; end if;
  update public.perk_requests set reference=btrim(p_reference),greeting_name=case when p_consent then btrim(p_name) else '' end,pronunciation=btrim(p_note),public_consent=p_consent,updated_at=now() where id=prior.id;
  return prior.id;
 end if;
 if (select count(*) from public.perk_requests where member_id=u and status='requested')>=3 or (select count(*) from public.perk_requests where member_id=u and created_at>now()-interval '1 day')>=5 then raise exception 'Please wait for Andy to review your existing requests.'; end if;
 insert into public.perk_requests(id,member_id,reference,greeting_name,pronunciation,public_consent) values(p_id,u,btrim(p_reference),case when p_consent then btrim(p_name) else '' end,btrim(p_note),p_consent);
 insert into public.perk_events(request_id,actor,event) values(p_id,u,'requested');
 return p_id;
end;$$;
create function public.perk_withdraw_greeting(p_request uuid) returns void language plpgsql security definer set search_path='' as $$
declare r public.perk_requests;
begin
 select * into r from public.perk_requests where id=p_request and member_id=auth.uid() for update;
 if r.id is null then raise exception 'Request unavailable.'; end if;
 if r.status='delivered' then raise exception 'This greeting is already in a released episode. Contact Andy for changes.'; end if;
 update public.perk_requests set public_consent=false,greeting_name='',pronunciation='',updated_at=now() where id=r.id;
 insert into public.perk_events(request_id,actor,event) values(r.id,auth.uid(),'greeting consent withdrawn; badge eligibility unchanged');
end;$$;
create function public.perk_review(p_request uuid,p_action text,p_transaction text,p_verified boolean,p_video text,p_note text) returns void language plpgsql security definer set search_path='' as $$
declare r public.perk_requests; payment public.fund_payments;
begin
 if not public.fund_is_admin() then raise exception 'Owner access required'; end if;
 if p_action is null or p_action not in ('approved','delivered','declined') or p_note is null or length(p_note)>300 then raise exception 'Invalid review'; end if;
 -- Same lock as payment/refund/goal RPCs: approval cannot race a refund.
 perform pg_advisory_xact_lock(43672601);
 select * into r from public.perk_requests where id=p_request for update;
 if r.id is null then raise exception 'Request unavailable'; end if;
 if p_action='approved' then
  if p_verified is distinct from true then raise exception 'Verify payment ownership before approving.'; end if;
  if r.status not in ('requested','approved') then raise exception 'This request cannot be approved.'; end if;
  select * into payment from public.fund_payments where environment='live' and transaction_id=btrim(p_transaction);
  if not public.perk_eligible(payment.id) then raise exception 'A verified, unrefunded one-time USD payment of at least $100 is required.'; end if;
  if r.payment_id is not null and r.payment_id<>payment.id then raise exception 'An approved payment cannot be replaced.'; end if;
  if exists(select 1 from public.perk_requests where payment_id=payment.id and id<>r.id) then raise exception 'This payment already has a reward request.'; end if;
  update public.perk_requests set status='approved',payment_id=payment.id,goal_id=payment.goal_id,creator_note=btrim(p_note),updated_at=now() where id=r.id;
 elsif p_action='delivered' then
  if r.status not in ('approved','delivered') or not r.public_consent or not public.perk_eligible(r.payment_id) then raise exception 'An approved, eligible greeting with public consent is required.'; end if;
  if p_video is null or p_video !~ '^[A-Za-z0-9_-]{11}$' then raise exception 'Enter the YouTube episode ID.'; end if;
  update public.perk_requests set status='delivered',episode_id=p_video,creator_note=btrim(p_note),updated_at=now() where id=r.id;
 else
  if r.status='delivered' then raise exception 'A delivered greeting cannot be declined.'; end if;
  if length(btrim(p_note))<3 then raise exception 'Explain the decision to the member.'; end if;
  update public.perk_requests set status='declined',creator_note=btrim(p_note),updated_at=now() where id=r.id;
 end if;
 perform public.perk_refresh_badge(r.member_id);
 insert into public.perk_events(request_id,actor,event) values(r.id,auth.uid(),p_action);
end;$$;
create function public.perk_after_refund() returns trigger language plpgsql security definer set search_path='' as $$
declare r public.perk_requests;
begin
 if new.kind='refund' and not public.perk_eligible(new.payment_id) then
  for r in update public.perk_requests set status='eligibility_lost',updated_at=now(),creator_note='This payment no longer meets the $100 reward threshold after a refund.' where payment_id=new.payment_id and status in ('approved','delivered') returning * loop
   perform public.perk_refresh_badge(r.member_id);
   insert into public.perk_events(request_id,actor,event) values(r.id,auth.uid(),'eligibility lost after refund');
  end loop;
 end if;
 return new;
end;$$;
create trigger perk_refund_sync after insert on public.fund_adjustments for each row execute function public.perk_after_refund();
revoke all on function public.perk_eligible(uuid),public.perk_refresh_badge(uuid),public.perk_after_refund(),public.perk_request(uuid,text,text,text,boolean),public.perk_withdraw_greeting(uuid),public.perk_review(uuid,text,text,boolean,text,text) from public,anon,authenticated;
grant execute on function public.perk_request(uuid,text,text,text,boolean),public.perk_withdraw_greeting(uuid),public.perk_review(uuid,text,text,boolean,text,text) to authenticated;
commit;
