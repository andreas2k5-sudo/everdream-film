begin;
-- Every non-restricted member profile participates. Profile details remain private.
create function public.portal_leaderboard_page(p_period text default 'all',p_offset integer default 0) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if p_period is null or p_period not in ('all','month') then raise exception 'Choose all-time or this month.'; end if;
 if p_offset is null or p_offset<0 then raise exception 'Choose a valid leaderboard page.'; end if;
 with scores as (
  select f.id,f.display_name,coalesce(p.avatar,'serpent') avatar,coalesce(p.public_profile,false) public_profile,
   public.portal_achievement_points(f.id,p_period='month') points,
   (select count(*)::int from public.portal_badges b join public.portal_achievements a on a.id=b.badge where b.member_id=f.id and a.category<>'supporter') badges
  from public.forum_profiles f left join public.portal_profiles p on p.id=f.id
  where not exists(select 1 from public.forum_members m where m.id=f.id and m.banned)
 ), ranked as (select *,dense_rank() over(order by points desc)::int rank from scores),
 page_rows as (select * from ranked order by points desc,lower(display_name),id limit 50 offset p_offset)
 select jsonb_build_object('period',p_period,'automatic',true,'total',(select count(*) from scores),'offset',p_offset,
 'has_more',(select count(*) from scores)>p_offset::bigint+50,
 'rows',coalesce((select jsonb_agg(jsonb_build_object('id',case when public_profile then id end,'name',display_name,'avatar',avatar,'points',points,'badges',badges,'rank',rank,'self',id=auth.uid()) order by points desc,lower(display_name),id) from page_rows),'[]'::jsonb),
 'my_rank',(select rank from ranked where id=auth.uid()),'my_points',(select points from ranked where id=auth.uid())) into result;
 return result;
end; $$;

-- Keep the existing achievement page and cached clients working.
create or replace function public.portal_leaderboard(p_period text default 'all') returns jsonb language sql stable security definer set search_path='' as $$
 select public.portal_leaderboard_page(p_period,0);
$$;
create or replace function public.portal_set_leaderboard(p_public boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 raise exception 'Achievement rankings now include every member automatically. Reload this page to see the updated leaderboard.';
end; $$;
revoke all on function public.portal_leaderboard_page(text,integer) from public,anon,authenticated;
grant execute on function public.portal_leaderboard_page(text,integer) to anon,authenticated;
notify pgrst,'reload schema';
commit;
