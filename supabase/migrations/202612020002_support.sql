begin;
-- Only payment identifiers, timestamps and money are retained. Never donor PII.
create table public.fund_admins (user_id uuid primary key references auth.users(id) on delete cascade);
create table public.fund_goals (
 id uuid primary key default gen_random_uuid(),
 environment text not null check(environment in ('live','test')),
 title text not null check(length(btrim(title)) between 3 and 140),
 target_minor bigint not null check(target_minor between 100 and 100000000),
 currency text not null default 'USD' check(currency='USD'),
 starts_at timestamptz not null default clock_timestamp(),
 ends_at timestamptz,
 created_at timestamptz not null default now(),
 check(ends_at is null or ends_at>=starts_at)
);
create unique index fund_one_active_goal on public.fund_goals(environment) where ends_at is null;
create table public.fund_payments (
 id uuid primary key default gen_random_uuid(),
 environment text not null check(environment in ('live','test')),
 message_id text not null check(length(message_id) between 1 and 200),
 transaction_id text not null check(length(transaction_id) between 1 and 200),
 goal_id uuid references public.fund_goals(id),
 paid_at timestamptz not null,
 received_at timestamptz not null default now(),
 currency text not null check(currency ~ '^[A-Z]{3}$'),
 original_amount text not null check(original_amount ~ '^[0-9]{1,8}(\.[0-9]{1,3})?$'),
 amount_minor bigint check(amount_minor between 1 and 100000000),
 status text not null check(status in ('counted','currency_mismatch','unassigned')),
 unique(environment,message_id),unique(environment,transaction_id),
 check(status<>'counted' or (goal_id is not null and currency='USD' and amount_minor is not null))
);
create index fund_payments_goal on public.fund_payments(goal_id,status);
create table public.fund_adjustments (
 id uuid primary key, -- client-generated idempotency key
 goal_id uuid not null references public.fund_goals(id),
 payment_id uuid references public.fund_payments(id),
 kind text not null check(kind in ('manual','refund')),
 amount_minor bigint not null check(amount_minor<>0 and abs(amount_minor)<=100000000),
 reason text not null check(length(btrim(reason)) between 3 and 300),
 actor_id uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 check(kind<>'refund' or (payment_id is not null and amount_minor<0))
);
create index fund_adjustments_goal on public.fund_adjustments(goal_id);
create table public.fund_audit (
 id uuid primary key default gen_random_uuid(),goal_id uuid references public.fund_goals(id),
 actor_id uuid references auth.users(id) on delete set null,event text not null,details jsonb not null,
 created_at timestamptz not null default now()
);
alter table public.fund_admins enable row level security;
alter table public.fund_goals enable row level security;
alter table public.fund_payments enable row level security;
alter table public.fund_adjustments enable row level security;
alter table public.fund_audit enable row level security;
revoke all on public.fund_admins,public.fund_goals,public.fund_payments,public.fund_adjustments,public.fund_audit from anon,authenticated;
create function public.fund_is_admin() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.fund_admins where user_id=auth.uid());
$$;
revoke all on function public.fund_is_admin() from public;
grant execute on function public.fund_is_admin() to authenticated;
create policy fund_goals_admin on public.fund_goals for select to authenticated using(public.fund_is_admin());
create policy fund_payments_admin on public.fund_payments for select to authenticated using(public.fund_is_admin());
create policy fund_adjustments_admin on public.fund_adjustments for select to authenticated using(public.fund_is_admin());
create policy fund_audit_admin on public.fund_audit for select to authenticated using(public.fund_is_admin());
grant select on public.fund_goals,public.fund_payments,public.fund_adjustments,public.fund_audit to authenticated;
create function public.fund_total(p_goal uuid) returns bigint language sql stable security definer set search_path='' as $$
 select coalesce((select sum(amount_minor) from public.fund_payments where goal_id=p_goal and status='counted'),0)::bigint
      + coalesce((select sum(amount_minor) from public.fund_adjustments where goal_id=p_goal),0)::bigint;
$$;
revoke all on function public.fund_total(uuid) from public;
-- Called only by the server. No ledger identifiers, notes or test data leave this RPC.
create function public.fund_public_goal() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',g.id,'title',g.title,'targetMinor',g.target_minor,'raisedMinor',public.fund_total(g.id),'currency',g.currency,'updatedAt',now())
 from public.fund_goals g where g.environment='live' and g.ends_at is null;
$$;
revoke all on function public.fund_public_goal() from public;
grant execute on function public.fund_public_goal() to service_role;
create function public.fund_record_payment(p_environment text,p_message text,p_transaction text,p_paid_at timestamptz,p_currency text,p_amount text)
returns text language plpgsql security definer set search_path='' as $$
declare g uuid; cents bigint; state text; existing public.fund_payments;
begin
 perform pg_advisory_xact_lock(43672601);
 if p_environment not in ('live','test') or p_environment is null or p_message is null or p_transaction is null or p_paid_at is null or p_paid_at>now()+interval '5 minutes'
 or p_currency is null or p_currency !~ '^[A-Z]{3}$' or p_amount is null or p_amount !~ '^[0-9]{1,8}(\.[0-9]{1,3})?$' or p_amount::numeric<=0 then raise exception 'Invalid payment'; end if;
 select * into existing from public.fund_payments where environment=p_environment and (message_id=p_message or transaction_id=p_transaction) limit 1;
 if existing.id is not null then
  if existing.transaction_id<>p_transaction or existing.currency<>p_currency or existing.original_amount::numeric<>p_amount::numeric or existing.paid_at<>p_paid_at then raise exception 'Payment identifier conflict'; end if;
  return 'duplicate';
 end if;
 if p_currency='USD' then
  if p_amount !~ '^[0-9]{1,8}(\.[0-9]{1,2})?$' or p_amount::numeric>1000000 then raise exception 'Invalid USD amount'; end if;
  cents:=(p_amount::numeric*100)::bigint;
 end if;
 -- Event time, not delivery time, keeps late/retried payments with their original episode.
 select id into g from public.fund_goals where environment=p_environment and starts_at<=p_paid_at and (ends_at is null or ends_at>p_paid_at) order by starts_at desc limit 1;
 state:=case when p_currency<>'USD' then 'currency_mismatch' when g is null then 'unassigned' else 'counted' end;
 insert into public.fund_payments(environment,message_id,transaction_id,goal_id,paid_at,currency,original_amount,amount_minor,status)
 values(p_environment,p_message,p_transaction,g,p_paid_at,p_currency,p_amount,cents,state);
 return state;
end;$$;
revoke all on function public.fund_record_payment(text,text,text,timestamptz,text,text) from public;
grant execute on function public.fund_record_payment(text,text,text,timestamptz,text,text) to service_role;
create function public.fund_start_goal(p_id uuid,p_environment text,p_title text,p_target bigint) returns uuid language plpgsql security definer set search_path='' as $$
declare boundary timestamptz; prior uuid;
begin
 if not public.fund_is_admin() then raise exception 'Owner access required'; end if;
 perform pg_advisory_xact_lock(43672601);
 if exists(select 1 from public.fund_goals where id=p_id) then return p_id; end if;
 if p_id is null or p_environment is null or p_environment not in ('live','test') or p_title is null or p_target is null then raise exception 'Invalid goal'; end if;
 boundary:=clock_timestamp();
 update public.fund_goals set ends_at=boundary where environment=p_environment and ends_at is null returning id into prior;
 insert into public.fund_goals(id,environment,title,target_minor,starts_at) values(p_id,p_environment,btrim(p_title),p_target,boundary);
 insert into public.fund_audit(goal_id,actor_id,event,details) values(p_id,auth.uid(),'goal_started',jsonb_build_object('previousGoal',prior,'title',btrim(p_title),'targetMinor',p_target));
 return p_id;
end;$$;
create function public.fund_edit_goal(p_id uuid,p_title text,p_target bigint) returns void language plpgsql security definer set search_path='' as $$
declare previous public.fund_goals;
begin
 if not public.fund_is_admin() then raise exception 'Owner access required'; end if;
 perform pg_advisory_xact_lock(43672601);
 select * into previous from public.fund_goals where id=p_id for update;
 if previous.id is null then raise exception 'Goal not found'; end if;
 update public.fund_goals set title=btrim(p_title),target_minor=p_target where id=p_id;
 insert into public.fund_audit(goal_id,actor_id,event,details) values(p_id,auth.uid(),'goal_edited',jsonb_build_object('oldTitle',previous.title,'oldTargetMinor',previous.target_minor,'title',btrim(p_title),'targetMinor',p_target));
end;$$;
create function public.fund_adjust(p_id uuid,p_goal uuid,p_amount bigint,p_reason text,p_payment uuid default null) returns uuid language plpgsql security definer set search_path='' as $$
declare payment public.fund_payments; refunds bigint; adjustment_kind text;
begin
 if not public.fund_is_admin() then raise exception 'Owner access required'; end if;
 perform pg_advisory_xact_lock(43672601);
 if exists(select 1 from public.fund_adjustments where id=p_id) then return p_id; end if;
 if p_id is null or p_goal is null or p_amount is null or p_amount=0 or p_reason is null or not exists(select 1 from public.fund_goals where id=p_goal) then raise exception 'Invalid correction'; end if;
 adjustment_kind:='manual';
 if p_payment is not null then
  select * into payment from public.fund_payments where id=p_payment and goal_id=p_goal and status='counted' for update;
  if payment.id is null or p_amount>=0 then raise exception 'Choose a counted payment and a negative refund amount'; end if;
  select coalesce(-sum(amount_minor),0) into refunds from public.fund_adjustments where payment_id=p_payment and kind='refund';
  if refunds-p_amount>payment.amount_minor then raise exception 'Refund exceeds remaining payment'; end if;
  adjustment_kind:='refund';
 end if;
 if public.fund_total(p_goal)+p_amount<0 then raise exception 'Correction would make the total negative'; end if;
 insert into public.fund_adjustments(id,goal_id,payment_id,kind,amount_minor,reason,actor_id) values(p_id,p_goal,p_payment,adjustment_kind,p_amount,btrim(p_reason),auth.uid());
 return p_id;
end;$$;
create function public.fund_admin_goals(p_environment text) returns table(id uuid,title text,target_minor bigint,raised_minor bigint,starts_at timestamptz,ends_at timestamptz) language plpgsql security definer set search_path='' as $$
begin
 if not public.fund_is_admin() then raise exception 'Owner access required'; end if;
 return query select g.id,g.title,g.target_minor,public.fund_total(g.id),g.starts_at,g.ends_at from public.fund_goals g where g.environment=p_environment order by g.starts_at desc;
end;$$;
revoke all on function public.fund_start_goal(uuid,text,text,bigint),public.fund_edit_goal(uuid,text,bigint),public.fund_adjust(uuid,uuid,bigint,text,uuid),public.fund_admin_goals(text) from public;
grant execute on function public.fund_start_goal(uuid,text,text,bigint),public.fund_edit_goal(uuid,text,bigint),public.fund_adjust(uuid,uuid,bigint,text,uuid),public.fund_admin_goals(text) to authenticated;
-- No sample payments. Independent empty ledgers for live and test.
insert into public.fund_goals(environment,title,target_minor) values('live','The next Draconia episode',35000),('test','TEST — the next Draconia episode',35000);
commit;
