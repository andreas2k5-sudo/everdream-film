begin;
-- Donation participation is separate from public profiles and achievement rankings.
alter table public.portal_profiles add column donation_public boolean not null default false;
create table public.donation_claims (
 id uuid primary key,
 member_id uuid not null references public.forum_profiles(id) on delete cascade,
 reference text not null check(length(btrim(reference)) between 3 and 200),
 status text not null default 'requested' check(status in ('requested','approved','declined','withdrawn')),
 payment_id uuid references public.fund_payments(id),
 creator_note text not null default '' check(length(creator_note)<=300),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check(status<>'approved' or payment_id is not null)
);
create unique index donation_one_owner on public.donation_claims(payment_id) where status='approved';
create unique index donation_member_reference on public.donation_claims(member_id,reference) where status in ('requested','approved');
create index donation_claim_member on public.donation_claims(member_id,created_at desc);
create table public.donation_claim_events (
 id bigint generated always as identity primary key,
 claim_id uuid not null references public.donation_claims(id) on delete cascade,
 actor uuid references auth.users(id) on delete set null,
 event text not null, created_at timestamptz not null default now()
);
alter table public.donation_claims enable row level security;
alter table public.donation_claim_events enable row level security;
revoke all on public.donation_claims,public.donation_claim_events from public,anon,authenticated;

create function public.donation_net(p_payment uuid) returns bigint language sql stable security definer set search_path='' as $$
 select case when p.environment='live' and p.status='counted' and p.currency='USD' then
 greatest(0,p.amount_minor+coalesce((select sum(a.amount_minor) from public.fund_adjustments a where a.payment_id=p.id and a.kind='refund'),0)) else 0 end
 from public.fund_payments p where p.id=p_payment;
$$;

create function public.donation_set_public(p_public boolean) returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=public.portal_member();
begin
 if p_public is null then raise exception 'Choose a visibility setting.'; end if;
 insert into public.portal_profiles(id,donation_public) values(u,p_public) on conflict(id) do update set donation_public=excluded.donation_public;
end; $$;

create function public.donation_claim(p_id uuid,p_reference text) returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=public.portal_member(); prior public.donation_claims;
begin
 if p_id is null or p_reference is null or length(btrim(p_reference)) not between 3 and 200 then raise exception 'Enter the payment reference from your Ko-fi receipt.'; end if;
 perform pg_advisory_xact_lock(hashtextextended('donation-claim:'||u::text,0));
 select * into prior from public.donation_claims where id=p_id;
 if prior.id is not null then
  if prior.member_id=u and prior.reference=btrim(p_reference) then return prior.id; end if;
  raise exception 'Request identifier conflict.';
 end if;
 select * into prior from public.donation_claims where member_id=u and reference=btrim(p_reference) and status in ('requested','approved');
 if prior.id is not null then return prior.id; end if;
 if (select count(*) from public.donation_claims where member_id=u and status='requested')>=5
 or (select count(*) from public.donation_claims where member_id=u and created_at>now()-interval '1 day')>=10 then
  raise exception 'Please wait for the creator to review your existing requests.';
 end if;
 insert into public.donation_claims(id,member_id,reference) values(p_id,u,btrim(p_reference));
 insert into public.donation_claim_events(claim_id,actor,event) values(p_id,u,'requested');
 return p_id;
end; $$;

create function public.donation_withdraw(p_id uuid) returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=public.portal_member(); r public.donation_claims;
begin
 perform pg_advisory_xact_lock(43672601);
 select * into r from public.donation_claims where id=p_id and member_id=u for update;
 if r.id is null then raise exception 'Request unavailable.'; end if;
 if r.status='withdrawn' then return; end if;
 update public.donation_claims set status='withdrawn',updated_at=now() where id=r.id;
 insert into public.donation_claim_events(claim_id,actor,event) values(r.id,u,'withdrawn');
end; $$;

create function public.donation_review(p_id uuid,p_action text,p_transaction text,p_verified boolean,p_note text) returns void language plpgsql security definer set search_path='' as $$
declare r public.donation_claims; payment public.fund_payments;
begin
 if not public.fund_is_admin() then raise exception 'Owner access required'; end if;
 if p_action is null or p_action not in ('approved','declined') or p_note is null or length(p_note)>300 then raise exception 'Invalid review.'; end if;
 perform pg_advisory_xact_lock(43672601);
 select * into r from public.donation_claims where id=p_id for update;
 if r.id is null or r.status='withdrawn' then raise exception 'Request unavailable.'; end if;
 if p_action='approved' then
  if p_verified is distinct from true then raise exception 'Verify who made this payment in Ko-fi before approving.'; end if;
  if r.status not in ('requested','approved') then raise exception 'Only a pending request can be approved.'; end if;
  select * into payment from public.fund_payments where environment='live' and transaction_id=btrim(p_transaction);
  if coalesce(public.donation_net(payment.id),0)<=0 then raise exception 'Choose a recorded live USD donation with a positive balance.'; end if;
  if r.payment_id is not null and r.payment_id<>payment.id then raise exception 'An approved payment cannot be replaced.'; end if;
  if exists(select 1 from public.donation_claims where payment_id=payment.id and id<>r.id and status='approved')
  or exists(select 1 from public.perk_requests where payment_id=payment.id and member_id<>r.member_id and status in ('approved','delivered')) then
   raise exception 'This payment is already linked to another claim.';
  end if;
  update public.donation_claims set status='approved',payment_id=payment.id,creator_note=btrim(p_note),updated_at=now() where id=r.id;
 else
  if length(btrim(p_note))<3 then raise exception 'Add a short explanation for the member.'; end if;
  update public.donation_claims set status='declined',creator_note=btrim(p_note),updated_at=now() where id=r.id;
 end if;
 insert into public.donation_claim_events(claim_id,actor,event) values(r.id,auth.uid(),p_action);
end; $$;

create function public.donation_my_support() returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=public.portal_member();
begin
 return jsonb_build_object('public',coalesce((select donation_public from public.portal_profiles where id=u),false),
 'amountMinor',coalesce((select sum(public.donation_net(payment_id)) from public.donation_claims where member_id=u and status='approved'),0),
 'claims',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'reference',r.reference,'status',r.status,'note',r.creator_note,'createdAt',r.created_at,
 'amountMinor',case when r.status='approved' then public.donation_net(r.payment_id) else null end) order by r.created_at desc)
 from (select * from public.donation_claims where member_id=u order by created_at desc limit 100) r),'[]'::jsonb));
end; $$;

-- Keep ownership consistent if a Patron reward is reviewed after a donation.
create function public.donation_check_reward_owner() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status in ('approved','delivered') and new.payment_id is not null then
  perform pg_advisory_xact_lock(43672601);
  if exists(select 1 from public.donation_claims where payment_id=new.payment_id and status='approved' and member_id<>new.member_id) then
   raise exception 'This payment is already linked to another member.';
  end if;
 end if;
 return new;
end; $$;
create trigger donation_reward_owner before insert or update of status,payment_id,member_id on public.perk_requests for each row execute function public.donation_check_reward_owner();
revoke all on function public.donation_check_reward_owner() from public,anon,authenticated;

create function public.donation_admin_queue() returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not public.fund_is_admin() then raise exception 'Owner access required'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'name',f.display_name,'email',u.email,'reference',r.reference,'status',r.status,
 'transaction',p.transaction_id,'note',r.creator_note,'createdAt',r.created_at) order by (r.status='requested') desc,r.created_at desc)
 from (select * from public.donation_claims order by (status='requested') desc,created_at desc limit 200) r
 join public.forum_profiles f on f.id=r.member_id join auth.users u on u.id=r.member_id left join public.fund_payments p on p.id=r.payment_id),'[]'::jsonb);
end; $$;

create function public.donation_leaderboard(p_period text default 'all') returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if p_period is null or p_period not in ('all','month') then raise exception 'Choose all-time or this month.'; end if;
 with payments as (
  select p.id,public.donation_net(p.id) amount from public.fund_payments p
  where p.environment='live' and p.status='counted' and p.currency='USD'
  and (p_period='all' or p.paid_at>=date_trunc('month',now() at time zone 'UTC') at time zone 'UTC')
 ), scores as (
  select f.id,f.display_name,pr.avatar,pr.public_profile,sum(p.amount)::bigint amount,count(*)::int donations
  from public.donation_claims c join payments p on p.id=c.payment_id
  join public.forum_profiles f on f.id=c.member_id join public.portal_profiles pr on pr.id=f.id
  where c.status='approved' and p.amount>0 and pr.donation_public
  and not exists(select 1 from public.forum_members m where m.id=f.id and m.banned)
  group by f.id,pr.id
 ), ranked as (select *,dense_rank() over(order by amount desc)::int rank from scores),
 top_rows as(select * from ranked order by amount desc,lower(display_name),id limit 50)
 select jsonb_build_object('period',p_period,'currency','USD','total',(select count(*) from scores),
 'amountMinor',coalesce((select sum(amount) from payments),0),
 'listedMinor',coalesce((select sum(amount) from scores),0),
 'rows',coalesce((select jsonb_agg(jsonb_build_object('id',case when public_profile then id end,'name',display_name,'avatar',avatar,
 'amountMinor',amount,'donations',donations,'rank',rank,'self',id=auth.uid()) order by amount desc,lower(display_name),id) from top_rows),'[]'::jsonb),
 'my_rank',(select rank from ranked where id=auth.uid()),'my_amount',(select amount from ranked where id=auth.uid())) into result;
 return result;
end; $$;

revoke all on function public.donation_net(uuid),public.donation_set_public(boolean),public.donation_claim(uuid,text),public.donation_withdraw(uuid),public.donation_review(uuid,text,text,boolean,text),public.donation_my_support(),public.donation_admin_queue(),public.donation_leaderboard(text) from public,anon,authenticated;
grant execute on function public.donation_leaderboard(text) to anon,authenticated;
grant execute on function public.donation_set_public(boolean),public.donation_claim(uuid,text),public.donation_withdraw(uuid),public.donation_review(uuid,text,text,boolean,text),public.donation_my_support(),public.donation_admin_queue() to authenticated;
notify pgrst,'reload schema';
commit;
