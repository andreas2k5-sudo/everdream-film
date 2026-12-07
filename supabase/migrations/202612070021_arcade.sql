begin;
create table public.arcade_runs (
  id uuid primary key,
  member_id uuid not null references public.forum_profiles(id) on delete cascade,
  game text not null check (game in ('curfew','broom','runes')),
  period date not null, score integer not null check (score>=0),
  metric integer not null check(metric>=0), clean boolean not null,
  close_win boolean not null, tape jsonb,
  finished_at timestamptz not null default now()
);
create index arcade_board_lookup on public.arcade_runs(game,period,member_id,score);
create index arcade_member_history on public.arcade_runs(member_id,game);
alter table public.arcade_runs enable row level security;
revoke all on public.arcade_runs from public,anon,authenticated;

create function public.arcade_metrics(p_member uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
   'curfew_finishes',count(*) filter(where game='curfew'),
   'curfew_clean',count(*) filter(where game='curfew' and clean),
   'curfew_close',count(*) filter(where game='curfew' and close_win),
   'broom_finishes',count(*) filter(where game='broom'),
   'broom_clean',count(*) filter(where game='broom' and clean),
   'broom_close',count(*) filter(where game='broom' and close_win),
   'runes_finishes',count(*) filter(where game='runes' and score>0),
   'runes_streak',coalesce(max(metric) filter(where game='runes'),0),
   'runes_clean',count(*) filter(where game='runes' and clean and score>0),
   'arcade_games',count(distinct game) filter(where game<>'runes' or score>0)
 ) from public.arcade_runs where member_id=p_member;
$$;
alter function public.portal_achievement_metrics(uuid) rename to portal_before_arcade_metrics;
create function public.portal_achievement_metrics(p_member uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select public.portal_before_arcade_metrics(p_member) || public.arcade_metrics(p_member);
$$;
revoke all on function public.arcade_metrics(uuid), public.portal_achievement_metrics(uuid) from public,anon,authenticated;

insert into public.portal_achievements(id,name,title,description,category,points,metric,target,art,secret,position) values
('curfew-first','After Hours','Night Walker','Collect both seals and reach the owlery in After Curfew.','arcade',10,'curfew_finishes',1,'arcade-curfew',false,51),
('curfew-ghost','Ghost of the Castle','Shadow Walker','Finish After Curfew without a single lantern sighting.','arcade',30,'curfew_clean',1,'arcade-curfew',false,52),
('curfew-whisker','By a Whisker','Silent Rival','Finish ahead of another member’s standing After Curfew time by less than one second.','arcade',35,'curfew_close',1,'arcade-curfew',false,53),
('broom-first','First Flight','Broom Rider','Finish a ranked Broom Trials course.','arcade',10,'broom_finishes',1,'arcade-broom',false,54),
('broom-clean','Clean Flight','Gate Keeper','Complete Broom Trials without missing a gate or hitting an obstacle.','arcade',30,'broom_clean',1,'arcade-broom',false,55),
('broom-photo','Photo Finish','Ghost Chaser','Select another member’s ghost and beat it by less than half a second.','arcade',35,'broom_close',1,'arcade-broom',false,56),
('runes-first','First Inscription','Rune Reader','Complete a ranked Rune Rush with at least one correct pattern.','arcade',10,'runes_finishes',1,'arcade-runes',false,57),
('runes-steady','Steady Hand','Rune Adept','Complete ten consecutive patterns correctly in one Rune Rush.','arcade',35,'runes_streak',10,'arcade-runes',false,58),
('runes-unbroken','Unbroken','Rune Keeper','Finish the full minute with a correct pattern and no mistakes.','arcade',30,'runes_clean',1,'arcade-runes',false,59),
('arcade-triad','The Three Trials','Keeper of the Arcade','Finish a ranked run in all three games. In Rune Rush, complete at least one pattern.','arcade',50,'arcade_games',3,'arcade-curfew',false,60);

create function public.arcade_finish(p_id uuid,p_member uuid,p_game text,p_period date,p_score integer,
 p_metric integer,p_clean boolean,p_tape jsonb,p_ghost uuid,p_start timestamptz) returns jsonb
language plpgsql security definer set search_path='' as $$
declare close_win boolean := false; previous text[]; earned text[]; existing uuid;
begin
 if not exists(select 1 from public.forum_profiles where id=p_member) or
    exists(select 1 from public.forum_members where id=p_member and banned)
 then raise exception 'An active profile is required.'; end if;
 perform pg_advisory_xact_lock(hashtextextended('arcade:'||p_member::text,0));
 select member_id into existing from public.arcade_runs where id=p_id;
 if found then
   if existing<>p_member then raise exception 'Run already claimed.'; end if;
   return jsonb_build_object('saved',true,'earned','[]'::jsonb);
 end if;
 if p_game='curfew' then
   select exists(select 1 from (select min(r.score) as best from public.arcade_runs r
     where r.game=p_game and r.period=p_period and r.member_id<>p_member and r.finished_at<=p_start
     and not exists(select 1 from public.forum_members f where f.id=r.member_id and f.banned)
     group by r.member_id) b where b.best>p_score and b.best<p_score+1000) into close_win;
 elsif p_game='broom' and p_ghost is not null then
   select exists(select 1 from public.arcade_runs r where r.id=p_ghost and r.member_id<>p_member
     and r.game=p_game and r.period=p_period and r.finished_at<=p_start and r.score>p_score and r.score<p_score+500
     and not exists(select 1 from public.forum_members f where f.id=r.member_id and f.banned)) into close_win;
 end if;
 select array(select badge from public.portal_badges where member_id=p_member) into previous;
 insert into public.arcade_runs(id,member_id,game,period,score,metric,clean,close_win,tape)
 values(p_id,p_member,p_game,p_period,p_score,p_metric,p_clean,close_win,case when p_game='broom' then p_tape end);
 perform public.portal_sync_achievements(p_member);
 select array(select a.name from public.portal_badges b join public.portal_achievements a on a.id=b.badge
  where b.member_id=p_member and a.category='arcade' and not(b.badge=any(previous)) order by a.position) into earned;
 return jsonb_build_object('saved',true,'earned',earned);
end; $$;
revoke all on function public.arcade_finish(uuid,uuid,text,date,integer,integer,boolean,jsonb,uuid,timestamptz) from public,anon,authenticated;
grant execute on function public.arcade_finish(uuid,uuid,text,date,integer,integer,boolean,jsonb,uuid,timestamptz) to service_role;

create function public.arcade_board(p_game text,p_period date,p_offset integer default 0) returns jsonb
language sql stable security definer set search_path='' as $$
 with best as (
  select distinct on (r.member_id) r.member_id,r.id,r.score,p.display_name,
   case when p_game='runes' then -r.score else r.score end as sort_score
  from public.arcade_runs r join public.forum_profiles p on p.id=r.member_id
  where r.game=p_game and r.period=p_period and not exists(select 1 from public.forum_members m where m.id=r.member_id and m.banned)
  order by r.member_id,sort_score,r.finished_at,r.id
 ), ranked as (
  select *,rank() over(order by sort_score) as rank,
   row_number() over(order by sort_score,lower(display_name),member_id) as pos from best
 ), entries as (
  select pos,member_id,sort_score,jsonb_build_object('name',display_name,'score',score,'rank',rank,
    'self',coalesce(member_id=auth.uid(),false),'ghost',case when p_game='broom' then id end) as row from ranked
 ), own as (select * from entries where member_id=auth.uid())
 select jsonb_build_object('total',(select count(*) from entries),'mine',(select row from own),
 'ahead',(select e.row from entries e,own where e.sort_score<own.sort_score order by e.pos desc limit 1),
 'rows',coalesce((select jsonb_agg(row order by pos) from (select * from entries order by pos limit 20 offset greatest(0,p_offset)) page),'[]'::jsonb));
$$;
create function public.arcade_ghost(p_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('period',r.period,'tape',r.tape,'name',p.display_name,'score',r.score)
 from public.arcade_runs r join public.forum_profiles p on p.id=r.member_id where r.id=p_id and r.game='broom'
 and not exists(select 1 from public.forum_members f where f.id=r.member_id and f.banned);
$$;
revoke all on function public.arcade_board(text,date,integer),public.arcade_ghost(uuid) from public;
grant execute on function public.arcade_board(text,date,integer),public.arcade_ghost(uuid) to anon,authenticated,service_role;
create function public.arcade_identity() returns uuid language sql stable security definer set search_path='' as $$
 select public.portal_member();
$$;
revoke all on function public.arcade_identity() from public,anon;
grant execute on function public.arcade_identity() to authenticated;
notify pgrst,'reload schema';
commit;
