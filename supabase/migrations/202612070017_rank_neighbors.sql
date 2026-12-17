begin;
-- Neighbours are adjacent rows in the complete public ordering, not adjacent
-- rank numbers. Equal scores retain a shared rank, including across page edges.
create or replace function public.portal_leaderboard_page(p_period text default 'all',p_offset integer default 0) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if p_period is null or p_period not in ('all','month') then raise exception 'Choose all-time or this month.'; end if;
 if p_offset is null or p_offset<0 then raise exception 'Choose a valid leaderboard page.'; end if;
 with scores as materialized (
  select f.id,f.display_name,coalesce(p.avatar,'serpent') avatar,coalesce(p.public_profile,false) public_profile,
   public.portal_achievement_points(f.id,p_period='month') points,
   (select count(*)::int from public.portal_badges b join public.portal_achievements a on a.id=b.badge where b.member_id=f.id and a.category<>'supporter') badges
  from public.forum_profiles f left join public.portal_profiles p on p.id=f.id
  where not exists(select 1 from public.forum_members m where m.id=f.id and m.banned)
 ), ranked as materialized (
  select *,dense_rank() over(order by points desc)::int rank,
   row_number() over(order by points desc,lower(display_name),id) position from scores
 ), public_rows as materialized (
  select id,position,rank,points,jsonb_build_object('id',case when public_profile then id end,'name',display_name,'avatar',avatar,
   'points',points,'badges',badges,'rank',rank,'position',position,'self',id=auth.uid()) row from ranked
 ), own as (select * from public_rows where id=auth.uid()),
 page_rows as (select * from public_rows order by position limit 50 offset p_offset)
 select jsonb_build_object('period',p_period,'automatic',true,'total',(select count(*) from scores),'offset',p_offset,
  'has_more',(select count(*) from scores)>p_offset::bigint+50,
  'rows',coalesce((select jsonb_agg(row order by position) from page_rows),'[]'::jsonb),
  'my_rank',(select rank from own),'my_points',(select points from own),'my_position',(select position from own),
  'neighbors',coalesce((select jsonb_agg(r.row order by r.position) from public_rows r cross join own o
    where r.position between o.position-1 and o.position+1),'[]'::jsonb)) into result;
 return result;
end; $$;

-- Preserve the existing top-50 API. The personal neighbourhood can be anywhere
-- in the board; it never includes opted-out, restricted or unverified donors.
create or replace function public.donation_leaderboard(p_period text default 'all') returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if p_period is null or p_period not in ('all','month') then raise exception 'Choose all-time or this month.'; end if;
 with payments as materialized (
  select p.id,public.donation_net(p.id) amount from public.fund_payments p
  where p.environment='live' and p.status='counted' and p.currency='USD'
   and (p_period='all' or p.paid_at>=date_trunc('month',now() at time zone 'UTC') at time zone 'UTC')
 ), scores as materialized (
  select f.id,f.display_name,pr.avatar,pr.public_profile,sum(p.amount)::bigint amount,count(*)::int donations
  from public.donation_claims c join payments p on p.id=c.payment_id
  join public.forum_profiles f on f.id=c.member_id join public.portal_profiles pr on pr.id=f.id
  where c.status='approved' and p.amount>0 and pr.donation_public
   and not exists(select 1 from public.forum_members m where m.id=f.id and m.banned)
  group by f.id,pr.id
 ), ranked as materialized (
  select *,dense_rank() over(order by amount desc)::int rank,
   row_number() over(order by amount desc,lower(display_name),id) position from scores
 ), public_rows as materialized (
  select id,position,rank,amount,jsonb_build_object('id',case when public_profile then id end,'name',display_name,'avatar',avatar,
   'amountMinor',amount,'donations',donations,'rank',rank,'position',position,'self',id=auth.uid()) row from ranked
 ), own as (select * from public_rows where id=auth.uid()),
 top_rows as (select * from public_rows order by position limit 50)
 select jsonb_build_object('period',p_period,'currency','USD','total',(select count(*) from scores),
  'amountMinor',coalesce((select sum(amount) from payments),0),'listedMinor',coalesce((select sum(amount) from scores),0),
  'rows',coalesce((select jsonb_agg(row order by position) from top_rows),'[]'::jsonb),
  'my_rank',(select rank from own),'my_amount',(select amount from own),'my_position',(select position from own),
  'neighbors',coalesce((select jsonb_agg(r.row order by r.position) from public_rows r cross join own o
    where r.position between o.position-1 and o.position+1),'[]'::jsonb)) into result;
 return result;
end; $$;
revoke all on function public.portal_leaderboard_page(text,integer),public.donation_leaderboard(text) from public,anon,authenticated;
grant execute on function public.portal_leaderboard_page(text,integer),public.donation_leaderboard(text) to anon,authenticated;
notify pgrst,'reload schema';
commit;
