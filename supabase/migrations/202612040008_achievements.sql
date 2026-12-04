begin;
-- Private definitions: the public RPC masks secret names and requirements until earned.
create table public.portal_achievements (
 id text primary key,name text not null,title text not null,description text not null,
 category text not null,points integer not null check(points between 0 and 100),
 metric text not null,target integer not null check(target>0),art text not null,
 secret boolean not null default false,position integer not null
);
alter table public.portal_achievements enable row level security;
revoke all on public.portal_achievements from public,anon,authenticated;
insert into public.portal_achievements values
('first-chapter','The First Chapter','Story Seeker','Create your free member profile.','beginnings',10,'profile',1,'first-chapter',false,0),
('founding-member','Founding Member','Founding Member','Join during the creator’s launch window.','beginnings',20,'founding',1,'founding-member',false,1),
('archivist','The Archivist','The Archivist','Keep five different films in your collection.','collection',20,'saved',5,'archivist',false,2),
('curator','A Personal Archive','Silver Curator','Keep ten different films in your collection.','collection',30,'saved',10,'archivist',false,3),
('first-screening','The First Screening','Film Wanderer','Mark your first film as watched in My chapter.','collection',10,'watched',1,'first-chapter',false,4),
('film-circle','Five Chapters Later','Chapter Keeper','Mark five different films as watched.','collection',25,'watched',5,'archivist',false,5),
('cinema-keeper','Keeper of the Screen','Cinema Keeper','Mark ten different films as watched.','collection',50,'watched',10,'archivist',false,6),
('first-words','First Words','Common Room Voice','Publish your first visible conversation or reply.','community',10,'posts',1,'first-words',false,7),
('conversation-starter','A New Conversation','Conversation Starter','Start your first visible forum thread.','community',15,'topics',1,'first-words',false,8),
('returning-voice','A Familiar Voice','Familiar Voice','Start visible threads on three different days.','community',30,'topic_days',3,'first-words',false,9),
('room-regular','Across the Common Room','Common Room Regular','Reply to three different threads started by other members.','community',20,'reply_threads',3,'first-words',false,10),
('bridge-builder','Bridge Builder','Bridge Builder','Reply to ten different threads started by other members.','community',50,'reply_threads',10,'first-words',false,11),
('picture-story','A Picture Tells a Story','Visual Storyteller','Share an image in a visible forum thread or reply.','community',20,'images',1,'artists-mark',false,12),
('listening-ear','A Listening Ear','Story Listener','Follow a conversation in the common room.','community',10,'follows',1,'first-words',false,13),
('room-observer','In the Loop','Common Room Observer','Follow five different conversations.','community',20,'follows',5,'first-words',false,14),
('lorekeeper','Lorekeeper','Lorekeeper','Score at least 80% in a member lore quiz.','lore',30,'quiz',80,'lorekeeper',false,15),
('community-choice','A Voice in the Story','Community Voice','Vote in a published community poll.','community',10,'votes',1,'lorekeeper',false,16),
('artists-mark','Artist’s Mark','Featured Creator','Have a fan creation selected by the creator.','community',50,'manual',1,'artists-mark',false,17),
('three-day-flame','A Little Ritual','Ember Seeker','Visit while signed in on three consecutive days.','loyalty',15,'best_streak',3,'founding-member',false,18),
('seven-day-flame','A Week in the Castle','Castle Regular','Visit while signed in on seven consecutive days.','loyalty',35,'best_streak',7,'founding-member',false,19),
('thirty-day-flame','The Unbroken Flame','Flame Keeper','Visit while signed in on thirty consecutive days.','loyalty',100,'best_streak',30,'founding-member',false,20),
('ten-visits','Back to the Story','Returning Wanderer','Visit while signed in on ten different days.','loyalty',20,'visits',10,'first-chapter',false,21),
('thirty-visits','A Place to Belong','Silver Companion','Visit while signed in on thirty different days.','loyalty',50,'visits',30,'founding-member',false,22),
('hundred-visits','Part of the Castle','Castle Guardian','Visit while signed in on one hundred different days.','loyalty',100,'visits',100,'founding-member',false,23),
('secret-1','Nothing Escapes You','Keeper of Secrets','Score 100% in a member lore quiz.','secrets',40,'quiz',100,'lorekeeper',true,24),
('secret-2','The Quiet Collector','Moonlit Curator','Save ten films and mark five as watched.','secrets',40,'secret_collection',1,'archivist',true,25),
('secret-3','Between the Lines','Silver Chronicler','Earn Lorekeeper and start a visible thread in Theories & lore.','secrets',40,'secret_lore',1,'first-words',true,26),
('secret-4','A Room of Your Own','Heart of the Common Room','Return on seven different days, share an image and follow a conversation.','secrets',50,'secret_home',1,'artists-mark',true,27),
('patron','Patron of the Story','Patron of the Story','Verified one-time support of $100 USD or more. A separate thank-you, worth no ranking points.','supporter',0,'manual',1,'patron',false,28);
alter table public.portal_badges drop constraint portal_badges_badge_check;
alter table public.portal_badges add constraint portal_badges_definition_fk foreign key(badge) references public.portal_achievements(id);
alter table public.portal_profiles add column leaderboard_public boolean not null default false;
-- A restored achievement keeps its original date, so moderation cannot farm monthly points.
create table public.portal_achievement_firsts (
 member_id uuid references public.forum_profiles(id) on delete cascade,
 badge text references public.portal_achievements(id),earned_at timestamptz not null,
 primary key(member_id,badge)
);
alter table public.portal_achievement_firsts enable row level security;
revoke all on public.portal_achievement_firsts from public,anon,authenticated;
insert into public.portal_achievement_firsts select member_id,badge,earned_at from public.portal_badges;
create function public.portal_remember_achievement() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.portal_achievement_firsts values(new.member_id,new.badge,new.earned_at) on conflict do nothing;
 select earned_at into new.earned_at from public.portal_achievement_firsts where member_id=new.member_id and badge=new.badge;
 return new;
end; $$;
revoke all on function public.portal_remember_achievement() from public,anon,authenticated;
create trigger portal_achievement_first_award before insert on public.portal_badges for each row execute function public.portal_remember_achievement();

create table public.portal_visits (
 member_id uuid references public.forum_profiles(id) on delete cascade,
 day date not null,created_at timestamptz not null default now(),primary key(member_id,day)
);
alter table public.portal_visits enable row level security;
revoke all on public.portal_visits from public,anon,authenticated;
create index portal_visits_day on public.portal_visits(day,member_id);
create index portal_badges_earned on public.portal_badges(member_id,earned_at);

create function public.portal_achievement_metrics(p_member uuid) returns jsonb language sql stable security definer set search_path='' as $$
 with days as (select day,day-(row_number() over(order by day))::int as grp from public.portal_visits where member_id=p_member),
 runs as(select count(*)::int as length,max(day) as last_day from days group by grp),
 stats as(select
 (select count(*) from public.portal_films where member_id=p_member and saved) saved,
 (select count(*) from public.portal_films where member_id=p_member and watched) watched,
 (select coalesce(max(best_percent),0) from public.portal_quiz_scores where member_id=p_member) quiz,
 (select count(*) from public.forum_topics where author_id=p_member and not hidden) topics,
 (select count(*) from public.forum_replies r join public.forum_topics t on t.id=r.topic_id where r.author_id=p_member and not r.hidden and not t.hidden) replies,
 (select count(distinct (created_at at time zone 'UTC')::date) from public.forum_topics where author_id=p_member and not hidden) topic_days,
 (select count(distinct r.topic_id) from public.forum_replies r join public.forum_topics t on t.id=r.topic_id where r.author_id=p_member and t.author_id<>p_member and not r.hidden and not t.hidden) reply_threads,
 (select count(*) from public.forum_images i where i.author_id=p_member and public.forum_image_visible(i.topic_id,i.reply_id)) images,
 (select count(*) from public.portal_follows f join public.forum_topics t on t.id=f.topic_id where f.member_id=p_member and not t.hidden) follows,
 (select count(*) from public.portal_votes v join public.portal_polls p on p.id=v.poll_id where v.member_id=p_member and p.published) votes,
 (select count(*) from days) visits,
 coalesce((select max(length) from runs),0) best_streak,
 coalesce((select length from runs where last_day>=(now() at time zone 'UTC')::date-1 order by last_day desc limit 1),0) streak)
 select jsonb_build_object('profile',1,'founding',case when exists(select 1 from public.forum_profiles p cross join public.portal_settings s where p.id=p_member and p.created_at<=s.founding_until) then 1 else 0 end,
 'saved',saved,'watched',watched,'quiz',quiz,'posts',topics+replies,'topics',topics,'topic_days',topic_days,'reply_threads',reply_threads,'images',images,'follows',follows,'votes',votes,'visits',visits,'best_streak',best_streak,'streak',streak,
 'secret_collection',case when saved>=10 and watched>=5 then 1 else 0 end,
 'secret_lore',case when quiz>=80 and exists(select 1 from public.forum_topics where author_id=p_member and category='theories' and not hidden) then 1 else 0 end,
 'secret_home',case when visits>=7 and images>=1 and follows>=1 then 1 else 0 end) from stats;
$$;

create function public.portal_sync_achievements(p_member uuid) returns void language plpgsql security definer set search_path='' as $$
declare metrics jsonb;
begin
 if not exists(select 1 from public.forum_profiles where id=p_member) then return; end if;
 perform pg_advisory_xact_lock(hashtextextended('achievements:'||p_member::text,0));
 metrics:=public.portal_achievement_metrics(p_member);
 insert into public.portal_badges(member_id,badge)
 select p_member,a.id from public.portal_achievements a where a.metric<>'manual' and coalesce((metrics->>a.metric)::integer,0)>=a.target on conflict do nothing;
 -- Moderated contributions stop counting; earning them again cannot farm points.
 delete from public.portal_badges b using public.portal_achievements a where b.member_id=p_member and b.badge=a.id
 and a.metric in ('posts','topics','topic_days','reply_threads','images','secret_lore','secret_home') and coalesce((metrics->>a.metric)::integer,0)<a.target;
end; $$;
create or replace function public.portal_refresh_badges() returns void language plpgsql security definer set search_path='' as $$
begin perform public.portal_sync_achievements(public.portal_member()); end; $$;

create function public.portal_check_in() returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=public.portal_member(); today date:=(now() at time zone 'UTC')::date; added integer;
begin
 perform pg_advisory_xact_lock(hashtextextended('achievements:'||u::text,0));
 insert into public.portal_visits(member_id,day) values(u,today) on conflict do nothing;
 get diagnostics added=row_count;
 perform public.portal_sync_achievements(u);
 return jsonb_build_object('day',today,'awarded',added=1,'points',case when added=1 then 5 else 0 end);
end; $$;

create function public.portal_achievement_catalog(p_member uuid default null) returns jsonb language sql stable security definer set search_path='' as $$
 with allowed as(select case when p_member is null then auth.uid() when p_member=auth.uid() or exists(select 1 from public.portal_profiles p where p.id=p_member and p.public_profile and not exists(select 1 from public.forum_members m where m.id=p.id and m.banned)) then p_member end as member)
 select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'name',case when a.secret and b.badge is null then 'Hidden achievement' else a.name end,
 'title',case when a.secret and b.badge is null then 'A secret still waiting' else a.title end,
 'description',case when a.secret and b.badge is null then 'Explore, take part, and let the story surprise you. Its name and requirements appear when you earn it.' else a.description end,
 'category',a.category,'points',a.points,'target',case when a.secret and b.badge is null then 1 else a.target end,
 'art',case when a.secret and b.badge is null then 'secret' else a.art end,'secret',a.secret,'earned_at',b.earned_at) order by a.position),'[]'::jsonb)
 from public.portal_achievements a cross join allowed x left join public.portal_badges b on b.badge=a.id and b.member_id=x.member;
$$;

create function public.portal_achievement_points(p_member uuid,p_month boolean default false) returns integer language sql stable security definer set search_path='' as $$
 select (coalesce((select sum(a.points) from public.portal_badges b join public.portal_achievements a on a.id=b.badge where b.member_id=p_member and (not p_month or b.earned_at>=date_trunc('month',now() at time zone 'UTC') at time zone 'UTC')),0)
 +5*(select count(*) from public.portal_visits where member_id=p_member and (not p_month or day>=date_trunc('month',now() at time zone 'UTC')::date)))::integer;
$$;
create function public.portal_achievement_summary() returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=public.portal_member(); metrics jsonb; progress jsonb; today date:=(now() at time zone 'UTC')::date;
begin
 perform public.portal_sync_achievements(u);metrics:=public.portal_achievement_metrics(u);
 select jsonb_object_agg(a.id,case when b.badge is not null then a.target when a.secret then 0 else least(a.target,coalesce((metrics->>a.metric)::integer,0)) end) into progress from public.portal_achievements a left join public.portal_badges b on b.member_id=u and b.badge=a.id;
 return jsonb_build_object('points',public.portal_achievement_points(u),'month_points',public.portal_achievement_points(u,true),'progress',progress,
 'streak',metrics->'streak','best_streak',metrics->'best_streak','visits',metrics->'visits','checked_in',exists(select 1 from public.portal_visits where member_id=u and day=today),
 'next_day',(today+1)::timestamp at time zone 'UTC','leaderboard_public',coalesce((select leaderboard_public from public.portal_profiles where id=u),false),
 'recent_days',(select jsonb_agg(jsonb_build_object('day',d::date,'visited',exists(select 1 from public.portal_visits v where v.member_id=u and v.day=d::date)) order by d) from generate_series(today-6,today,interval '1 day') d));
end; $$;
create function public.portal_leaderboard(p_period text default 'all') returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if p_period not in ('all','month') or p_period is null then raise exception 'Choose all-time or this month.'; end if;
 with scores as (select p.id,f.display_name,p.avatar,p.public_profile,public.portal_achievement_points(p.id,p_period='month') points,
 (select count(*)::int from public.portal_badges b join public.portal_achievements a on a.id=b.badge where b.member_id=p.id and a.category<>'supporter') badges
 from public.portal_profiles p join public.forum_profiles f on f.id=p.id where p.leaderboard_public and not exists(select 1 from public.forum_members m where m.id=p.id and m.banned)),
 ranked as(select *,dense_rank() over(order by points desc)::int rank from scores),
 top_rows as(select * from ranked order by points desc,lower(display_name),id limit 50)
 select jsonb_build_object('period',p_period,'total',(select count(*) from scores),'rows',coalesce((select jsonb_agg(jsonb_build_object('id',case when public_profile then id end,'name',display_name,'avatar',avatar,'points',points,'badges',badges,'rank',rank,'self',id=auth.uid()) order by points desc,lower(display_name),id) from top_rows),'[]'::jsonb),
 'my_rank',(select rank from ranked where id=auth.uid()),'my_points',(select points from ranked where id=auth.uid())) into result;
 return result;
end; $$;
create function public.portal_set_leaderboard(p_public boolean) returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=public.portal_member();
begin
 if p_public is null then raise exception 'Choose a visibility setting.'; end if;
 insert into public.portal_profiles(id,leaderboard_public) values(u,p_public) on conflict(id) do update set leaderboard_public=excluded.leaderboard_public;
end; $$;

-- Keep moderated or deleted contributions out of rankings, even while the member is offline.
create function public.portal_achievement_moderation() returns trigger language plpgsql security definer set search_path='' as $$
declare u uuid; affected uuid[];
begin
 if tg_op='UPDATE' and old.hidden is not distinct from new.hidden then return new; end if;
 if tg_table_name='forum_topics' then
  select array_agg(distinct author_id) into affected from public.forum_replies where topic_id=old.id;
  foreach u in array coalesce(affected,'{}'::uuid[]) loop perform public.portal_sync_achievements(u); end loop;
 end if;
 perform public.portal_sync_achievements(old.author_id);
 return null;
end; $$;
create trigger portal_topic_achievement_moderation after update of hidden or delete on public.forum_topics for each row execute function public.portal_achievement_moderation();
create trigger portal_reply_achievement_moderation after update of hidden or delete on public.forum_replies for each row execute function public.portal_achievement_moderation();

revoke all on function public.portal_achievement_metrics(uuid),public.portal_sync_achievements(uuid),public.portal_achievement_points(uuid,boolean),public.portal_achievement_moderation() from public,anon,authenticated;
revoke all on function public.portal_check_in(),public.portal_achievement_catalog(uuid),public.portal_achievement_summary(),public.portal_leaderboard(text),public.portal_set_leaderboard(boolean) from public,anon,authenticated;
grant execute on function public.portal_achievement_catalog(uuid),public.portal_leaderboard(text) to anon,authenticated;
grant execute on function public.portal_check_in(),public.portal_achievement_summary(),public.portal_set_leaderboard(boolean) to authenticated;
commit;
