begin;
create table public.portal_catalog (id text primary key check(id ~ '^[A-Za-z0-9_-]{11}$'));
alter table public.portal_catalog enable row level security;
revoke all on public.portal_catalog from anon,authenticated;
create table public.portal_profiles (
 id uuid primary key references public.forum_profiles(id) on delete cascade,
 bio text not null default '' check(char_length(bio)<=500),
 avatar text not null default 'serpent' check(avatar in ('serpent','moon','book','star','quill','castle')),
 public_profile boolean not null default false,
 featured_badge text,
 news_read_at timestamptz not null default now()
);
create table public.portal_badges (
 member_id uuid references public.forum_profiles(id) on delete cascade,
 badge text check(badge in ('first-chapter','founding-member','archivist','first-words','lorekeeper','artists-mark')),
 earned_at timestamptz not null default now(), primary key(member_id,badge)
);
create table public.portal_films (
 member_id uuid references public.forum_profiles(id) on delete cascade,
 film_id text references public.portal_catalog(id),
 saved boolean not null default false, watched boolean not null default false,
 updated_at timestamptz not null default now(), primary key(member_id,film_id)
);
create table public.portal_follows (
 member_id uuid references public.forum_profiles(id) on delete cascade,
 topic_id uuid references public.forum_topics(id) on delete cascade,
 read_at timestamptz not null default now(), primary key(member_id,topic_id)
);
create table public.portal_settings (
 id boolean primary key default true check(id),
 founding_until timestamptz,
 socials jsonb not null default '{}'::jsonb
);
insert into public.portal_settings(id) values(true);
create table public.portal_updates (
 id uuid primary key default gen_random_uuid(),
 title text not null check(char_length(btrim(title)) between 3 and 120),
 body text not null check(char_length(btrim(body)) between 10 and 6000),
 film_id text check(film_id is null or film_id ~ '^[A-Za-z0-9_-]{11}$'),
 published boolean not null default false,
 created_at timestamptz not null default now(), published_at timestamptz
);
create table public.portal_polls (
 id uuid primary key default gen_random_uuid(),
 question text not null check(char_length(btrim(question)) between 5 and 180),
 options jsonb not null check(jsonb_typeof(options)='array' and jsonb_array_length(options) between 2 and 6),
 published boolean not null default false,
 closes_at timestamptz not null,
 created_at timestamptz not null default now()
);
create table public.portal_votes (
 member_id uuid references public.forum_profiles(id) on delete cascade,
 poll_id uuid references public.portal_polls(id) on delete cascade,
 choice integer not null check(choice between 0 and 5),
 primary key(member_id,poll_id)
);
create table public.portal_quizzes (
 id text primary key, title text not null, description text not null,
 version integer not null default 1, questions jsonb not null,
 published boolean not null default false
);
create table public.portal_quiz_scores (
 member_id uuid references public.forum_profiles(id) on delete cascade,
 quiz_id text references public.portal_quizzes(id),
 best_percent integer not null check(best_percent between 0 and 100),
 attempts integer not null default 1, attempted_at timestamptz not null default now(),
 primary key(member_id,quiz_id)
);
create table public.portal_audit (
 id bigint generated always as identity primary key,
 actor uuid references auth.users(id), action text not null, target text,
 created_at timestamptz not null default now()
);
create index portal_updates_public on public.portal_updates(published,published_at desc);
create index portal_follows_topic on public.portal_follows(topic_id);

-- All writes use narrow, validated RPCs. No browser role can write badge rows.
alter table public.portal_profiles enable row level security;
alter table public.portal_badges enable row level security;
alter table public.portal_films enable row level security;
alter table public.portal_follows enable row level security;
alter table public.portal_settings enable row level security;
alter table public.portal_updates enable row level security;
alter table public.portal_polls enable row level security;
alter table public.portal_votes enable row level security;
alter table public.portal_quizzes enable row level security;
alter table public.portal_quiz_scores enable row level security;
alter table public.portal_audit enable row level security;
revoke all on public.portal_profiles,public.portal_badges,public.portal_films,public.portal_follows,public.portal_settings,public.portal_updates,public.portal_polls,public.portal_votes,public.portal_quizzes,public.portal_quiz_scores,public.portal_audit from anon,authenticated;
grant select on public.portal_profiles,public.portal_badges,public.portal_films,public.portal_follows,public.portal_quiz_scores to authenticated;
create policy portal_profile_self on public.portal_profiles for select to authenticated using(id=(select auth.uid()));
create policy portal_badges_self on public.portal_badges for select to authenticated using(member_id=(select auth.uid()));
create policy portal_films_self on public.portal_films for select to authenticated using(member_id=(select auth.uid()));
create policy portal_follows_self on public.portal_follows for select to authenticated using(member_id=(select auth.uid()));
create policy portal_scores_self on public.portal_quiz_scores for select to authenticated using(member_id=(select auth.uid()));

create function public.portal_member() returns uuid language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if u is null then raise exception 'Sign in first.'; end if;
 if not exists(select 1 from public.forum_profiles where id=u) then raise exception 'Create your profile first.'; end if;
 if exists(select 1 from public.forum_members where id=u and banned) then raise exception 'This account is restricted.'; end if;
 return u;
end; $$;

create function public.portal_refresh_badges() returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=public.portal_member();
begin
 insert into public.portal_badges(member_id,badge) values(u,'first-chapter') on conflict do nothing;
 if exists(select 1 from public.forum_profiles p cross join public.portal_settings s where p.id=u and p.created_at<=s.founding_until) then
 insert into public.portal_badges(member_id,badge) values(u,'founding-member') on conflict do nothing; end if;
 if (select count(*) from public.portal_films where member_id=u and saved)>=5 then
 insert into public.portal_badges(member_id,badge) values(u,'archivist') on conflict do nothing; end if;
 if exists(select 1 from public.forum_topics where author_id=u and not hidden) or exists(select 1 from public.forum_replies r join public.forum_topics t on t.id=r.topic_id where r.author_id=u and not r.hidden and not t.hidden) then
 insert into public.portal_badges(member_id,badge) values(u,'first-words') on conflict do nothing;
 else delete from public.portal_badges where member_id=u and badge='first-words'; end if;
 if exists(select 1 from public.portal_quiz_scores where member_id=u and best_percent>=80) then
 insert into public.portal_badges(member_id,badge) values(u,'lorekeeper') on conflict do nothing; end if;
end; $$;

create function public.portal_save_profile(p_name text,p_bio text,p_avatar text,p_public boolean,p_badge text default null) returns void language plpgsql security definer set search_path='' as $$
begin
 perform public.forum_set_name(p_name);
 perform public.portal_refresh_badges();
 if p_badge is not null and not exists(select 1 from public.portal_badges where member_id=auth.uid() and badge=p_badge) then raise exception 'Choose a title you have earned.'; end if;
 insert into public.portal_profiles(id,bio,avatar,public_profile,featured_badge) values(auth.uid(),btrim(p_bio),p_avatar,p_public,p_badge)
 on conflict(id) do update set bio=excluded.bio,avatar=excluded.avatar,public_profile=excluded.public_profile,featured_badge=excluded.featured_badge;
end; $$;

create function public.portal_public_profile(p_member uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',p.id,'name',f.display_name,'bio',p.bio,'avatar',p.avatar,'joined',f.created_at,'featured_badge',case when exists(select 1 from public.portal_badges b where b.member_id=p.id and b.badge=p.featured_badge) then p.featured_badge end,
 'badges',coalesce((select jsonb_agg(jsonb_build_object('badge',b.badge,'earned_at',b.earned_at)) from public.portal_badges b where b.member_id=p.id),'[]'::jsonb))
 from public.portal_profiles p join public.forum_profiles f on f.id=p.id
 where p.id=p_member and p.public_profile and not exists(select 1 from public.forum_members m where m.id=p.id and m.banned);
$$;

create function public.portal_set_film(p_film text,p_saved boolean default null,p_watched boolean default null) returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=public.portal_member();
begin
 if p_saved is null and p_watched is null then raise exception 'Choose a film action.'; end if;
 if not exists(select 1 from public.portal_catalog where id=p_film) then raise exception 'This film is not in the member catalogue yet. Please try again later.'; end if;
 perform 1 from public.forum_members where id=u for update;
 if not exists(select 1 from public.portal_films where member_id=u and film_id=p_film) and (select count(*) from public.portal_films where member_id=u)>=500 then raise exception 'Your collection has reached its 500-film limit.'; end if;
 insert into public.portal_films(member_id,film_id,saved,watched) values(u,p_film,coalesce(p_saved,false),coalesce(p_watched,false))
 on conflict(member_id,film_id) do update set saved=coalesce(p_saved,portal_films.saved),watched=coalesce(p_watched,portal_films.watched),updated_at=now();
 delete from public.portal_films where member_id=u and film_id=p_film and not saved and not watched;
 perform public.portal_refresh_badges();
end; $$;

create function public.portal_follow(p_topic uuid,p_follow boolean) returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=public.portal_member();
begin
 if not exists(select 1 from public.forum_topics where id=p_topic and not hidden) then raise exception 'Conversation unavailable.'; end if;
 if p_follow then insert into public.portal_follows(member_id,topic_id) values(u,p_topic) on conflict do nothing;
 else delete from public.portal_follows where member_id=u and topic_id=p_topic; end if;
end; $$;

-- Only generic reply notifications are returned, never author/body/spoiler content.
create function public.portal_inbox() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=public.portal_member(); result jsonb;
begin
 select coalesce(jsonb_agg(row_to_json(n) order by n.created_at desc),'[]'::jsonb) into result from (
 select 'reply'::text as kind,f.topic_id as id,'New replies in a followed conversation'::text as title,max(r.created_at) as created_at,count(*) as count
 from public.portal_follows f join public.forum_topics t on t.id=f.topic_id join public.forum_replies r on r.topic_id=t.id
 where f.member_id=u and not t.hidden and not r.hidden and r.author_id<>u and r.created_at>f.read_at group by f.topic_id
 union all
 select 'update',n.id,n.title,n.published_at,1::bigint from public.portal_updates n where n.published and n.published_at>coalesce((select news_read_at from public.portal_profiles where id=u),'epoch'::timestamptz)
 order by created_at desc limit 50
 ) n;
 return result;
end; $$;

create function public.portal_read_inbox(p_before timestamptz) returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=public.portal_member(); cutoff timestamptz:=least(p_before,now());
begin
 if cutoff is null then raise exception 'Read time required.'; end if;
 update public.portal_follows set read_at=greatest(read_at,cutoff) where member_id=u;
 insert into public.portal_profiles(id,news_read_at) values(u,cutoff) on conflict(id) do update set news_read_at=greatest(portal_profiles.news_read_at,excluded.news_read_at);
end; $$;

create function public.portal_public() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('socials',s.socials,'founding_until',s.founding_until,
 'updates',coalesce((select jsonb_agg(row_to_json(n)) from(select id,title,body,film_id,published_at from public.portal_updates where published order by published_at desc limit 20)n),'[]'::jsonb),
 'polls',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'question',p.question,'options',p.options,'closes_at',p.closes_at,'closed',p.closes_at<=now(),'my_choice',(select choice from public.portal_votes where poll_id=p.id and member_id=auth.uid()),'counts',(select jsonb_agg((select count(*) from public.portal_votes v where v.poll_id=p.id and v.choice=o.i)) from generate_series(0,jsonb_array_length(p.options)-1)o(i)))) from(select * from public.portal_polls where published order by created_at desc limit 10)p),'[]'::jsonb)) from public.portal_settings s;
$$;
create function public.portal_vote(p_poll uuid,p_choice integer) returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=public.portal_member(); p public.portal_polls;
begin
 select * into p from public.portal_polls where id=p_poll for update;
 if not found or not p.published or p.closes_at<=now() then raise exception 'This poll is closed.'; end if;
 if p_choice is null or p_choice<0 or p_choice>=jsonb_array_length(p.options) then raise exception 'Choose one of the options.'; end if;
 insert into public.portal_votes(member_id,poll_id,choice) values(u,p_poll,p_choice) on conflict(member_id,poll_id) do update set choice=excluded.choice;
end; $$;

create function public.portal_quiz(p_id text) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',id,'title',title,'description',description,'version',version,'questions',(select jsonb_agg(q-'answer'-'explanation' order by ord) from jsonb_array_elements(questions) with ordinality as x(q,ord))) from public.portal_quizzes where id=p_id and published;
$$;
create function public.portal_submit_quiz(p_id text,p_version integer,p_answers jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=public.portal_member(); q public.portal_quizzes; item jsonb; a jsonb; i integer:=0; score integer:=0; percent integer; results jsonb:='[]';
begin
 perform 1 from public.forum_members where id=u for update;
 select * into q from public.portal_quizzes where id=p_id and published;
 if not found or q.version<>p_version or p_version is null then raise exception 'Please reload this quiz.'; end if;
 if exists(select 1 from public.portal_quiz_scores where member_id=u and quiz_id=p_id and attempted_at>now()-interval '10 seconds') then raise exception 'Take a moment before trying again.'; end if;
 if p_answers is null or jsonb_typeof(p_answers)<>'array' or jsonb_array_length(p_answers)<>jsonb_array_length(q.questions) then raise exception 'Answer every question.'; end if;
 for item in select value from jsonb_array_elements(q.questions) loop
  a:=p_answers->i;
  if jsonb_typeof(a)<>'number' or (a::text)!~'^[0-9]+$' or (a::text)::numeric>=jsonb_array_length(item->'options') then raise exception 'Invalid answer.'; end if;
  if a=item->'answer' then score:=score+1; end if;
  results:=results||jsonb_build_object('id',item->>'id','correct',a=item->'answer','answer',item->'answer','explanation',item->>'explanation');
  i:=i+1;
 end loop;
 percent:=round(score*100.0/i);
 insert into public.portal_quiz_scores(member_id,quiz_id,best_percent) values(u,p_id,percent) on conflict(member_id,quiz_id) do update set best_percent=greatest(portal_quiz_scores.best_percent,excluded.best_percent),attempts=portal_quiz_scores.attempts+1,attempted_at=now();
 perform public.portal_refresh_badges();
 return jsonb_build_object('score',score,'total',i,'percent',percent,'results',results,'mode','member','awarded',exists(select 1 from public.portal_badges where member_id=u and badge='lorekeeper'));
end; $$;

create function public.portal_studio() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not public.fund_is_admin() then raise exception 'Owner access required.'; end if;
 return jsonb_build_object('settings',(select row_to_json(s) from public.portal_settings s),'updates',coalesce((select jsonb_agg(row_to_json(u) order by created_at desc) from public.portal_updates u),'[]'::jsonb),'polls',coalesce((select jsonb_agg(row_to_json(p) order by created_at desc) from public.portal_polls p),'[]'::jsonb),'audit',coalesce((select jsonb_agg(row_to_json(a)) from(select * from public.portal_audit order by created_at desc limit 30)a),'[]'::jsonb));
end; $$;
create function public.portal_edit_update(p_id uuid,p_title text,p_body text,p_film text,p_publish boolean) returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid:=coalesce(p_id,gen_random_uuid());
begin
 if not public.fund_is_admin() then raise exception 'Owner access required.'; end if;
 insert into public.portal_updates(id,title,body,film_id,published,published_at) values(result,btrim(p_title),btrim(p_body),nullif(p_film,''),p_publish,case when p_publish then now() end)
 on conflict(id) do update set title=excluded.title,body=excluded.body,film_id=excluded.film_id,published=excluded.published,published_at=case when excluded.published then coalesce(portal_updates.published_at,now()) else portal_updates.published_at end;
 insert into public.portal_audit(actor,action,target) values(auth.uid(),'update saved',result::text);
 return result;
end; $$;
create function public.portal_edit_poll(p_id uuid,p_question text,p_options jsonb,p_closes timestamptz,p_publish boolean) returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid:=coalesce(p_id,gen_random_uuid()); old public.portal_polls;
begin
 if not public.fund_is_admin() then raise exception 'Owner access required.'; end if;
 if p_options is null or jsonb_typeof(p_options)<>'array' or exists(select 1 from jsonb_array_elements(p_options) o where jsonb_typeof(o)<>'string' or char_length(btrim(o#>>'{}')) not between 1 and 100) then raise exception 'Use 2 to 6 options, each up to 100 characters.'; end if;
 select * into old from public.portal_polls where id=result for update;
 if found and exists(select 1 from public.portal_votes where poll_id=result) and (old.question is distinct from btrim(p_question) or old.options is distinct from p_options) then raise exception 'A poll with votes keeps its question and options. Create a new poll instead.'; end if;
 insert into public.portal_polls(id,question,options,closes_at,published) values(result,btrim(p_question),p_options,p_closes,p_publish)
 on conflict(id) do update set question=excluded.question,options=excluded.options,closes_at=excluded.closes_at,published=excluded.published;
 insert into public.portal_audit(actor,action,target) values(auth.uid(),'poll saved',result::text);
 return result;
end; $$;
create function public.portal_edit_settings(p_until timestamptz,p_socials jsonb) returns void language plpgsql security definer set search_path='' as $$
declare k text; v text;
begin
 if not public.fund_is_admin() then raise exception 'Owner access required.'; end if;
 if p_socials is null or jsonb_typeof(p_socials)<>'object' then raise exception 'Invalid social links.'; end if;
 for k,v in select key,value from jsonb_each_text(p_socials) loop
  if k not in ('youtube','instagram','tiktok','x') then raise exception 'Unknown platform.'; end if;
  if v is not null and v<>'' and not(case k when 'youtube' then v ~ '^https://(www\.)?youtube\.com/[@A-Za-z0-9_/-]+$' when 'instagram' then v ~ '^https://(www\.)?instagram\.com/[A-Za-z0-9_./-]+$' when 'tiktok' then v ~ '^https://(www\.)?tiktok\.com/@[A-Za-z0-9_.-]+/?$' when 'x' then v ~ '^https://(www\.)?(x|twitter)\.com/[A-Za-z0-9_]+/?$' end) then raise exception 'Use a full HTTPS profile URL for the correct platform.'; end if;
 end loop;
 update public.portal_settings set founding_until=p_until,socials=p_socials;
 insert into public.portal_audit(actor,action) values(auth.uid(),'settings saved');
end; $$;
create function public.portal_feature_artist(p_member uuid,p_award boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.fund_is_admin() then raise exception 'Owner access required.'; end if;
 if p_award then insert into public.portal_badges(member_id,badge) values(p_member,'artists-mark') on conflict do nothing;
 else delete from public.portal_badges where member_id=p_member and badge='artists-mark'; end if;
 insert into public.portal_audit(actor,action,target) values(auth.uid(),case when p_award then 'artist featured' else 'artist badge revoked' end,p_member::text);
end; $$;

-- Public can only read sanitized aggregates; the answer key and votes stay private.
revoke all on function public.portal_member(),public.portal_refresh_badges(),public.portal_save_profile(text,text,text,boolean,text),public.portal_public_profile(uuid),public.portal_set_film(text,boolean,boolean),public.portal_follow(uuid,boolean),public.portal_inbox(),public.portal_read_inbox(timestamptz),public.portal_public(),public.portal_vote(uuid,integer),public.portal_quiz(text),public.portal_submit_quiz(text,integer,jsonb),public.portal_studio(),public.portal_edit_update(uuid,text,text,text,boolean),public.portal_edit_poll(uuid,text,jsonb,timestamptz,boolean),public.portal_edit_settings(timestamptz,jsonb),public.portal_feature_artist(uuid,boolean) from public;
grant execute on function public.portal_public(),public.portal_public_profile(uuid),public.portal_quiz(text) to anon,authenticated;
grant execute on function public.portal_refresh_badges(),public.portal_save_profile(text,text,text,boolean,text),public.portal_set_film(text,boolean,boolean),public.portal_follow(uuid,boolean),public.portal_inbox(),public.portal_read_inbox(timestamptz),public.portal_vote(uuid,integer),public.portal_submit_quiz(text,integer,jsonb),public.portal_studio(),public.portal_edit_update(uuid,text,text,text,boolean),public.portal_edit_poll(uuid,text,jsonb,timestamptz,boolean),public.portal_edit_settings(timestamptz,jsonb),public.portal_feature_artist(uuid,boolean) to authenticated;
-- Only a server-verified channel import can extend the achievement catalogue.
create function public.portal_sync_catalog(p_ids text[]) returns void language plpgsql security definer set search_path='' as $$
begin
 if p_ids is null or cardinality(p_ids)>1000 or exists(select 1 from unnest(p_ids) id where id is null or id !~ '^[A-Za-z0-9_-]{11}$') then raise exception 'Invalid film catalogue.'; end if;
 insert into public.portal_catalog(id) select distinct id from unnest(p_ids) id on conflict do nothing;
end; $$;
revoke all on function public.portal_sync_catalog(text[]) from public,anon,authenticated;
grant execute on function public.portal_sync_catalog(text[]) to service_role;
insert into public.portal_catalog(id) values ('mSdJRK6xrNc'),('Q6Spn3pzHLA'),('DrXwW86dpkw'),('iYahxiK1WHo'),('Zl8Gy2E1kYU'),('1tRd1PFdapE'),('5SCnsJDqJ-g'),('penD2VSqhu4'),('QAWtVNlGNSM'),('Oh2dK0Itksk'),('Das3xqItbkM'),('88WMnV9Ccd0'),('lLI_0M06KD0'),('SlP1qP4N1VU'),('pAAtScBRxko'),('0bDesk7B7CY'),('zyYV6ki34og'),('-t9sUeIYM64'),('s4I3wkg4-RM'),('M1KMY-APxq4'),('fSXgvjLsGtc'),('VP4iHbkI-Fw'),('dza5zpnVZLE'),('9qqMd5pRwW4');
-- Content seed: no members, donations, votes or achievement test data.
insert into public.portal_quizzes(id,title,description,version,questions,published) values('draconia-beginnings','Behind the name','Five questions to find your way into Draconia. No major plot spoilers.',1,'[{"id":"name","prompt":"Which family name does Draconia carry?","options":["Malfoy","Weasley","Granger","Lovegood"],"answer":0,"explanation":"Her family name is Malfoy. Expectations surrounding that name are central to her story."},{"id":"beginning","prompt":"Which film begins Malfoy Origins?","options":["Welcome to Hogwarts","She Was Taught to Hate","The Common Room","Beyond the Castle"],"answer":1,"explanation":"She Was Taught to Hate is episode one of Malfoy Origins."},{"id":"arrival","prompt":"Where does the second Malfoy Origins episode take Draconia?","options":["The Ministry","Diagon Alley","Hogwarts","A different school"],"answer":2,"explanation":"Episode two is titled Welcome to Hogwarts."},{"id":"creator","prompt":"Which channel creates the Draconia films?","options":["The Daily Prophet","Beyond Hogwarts","The Silver Archive","Castle Stories"],"answer":1,"explanation":"Draconia is a cinematic fan project by Beyond Hogwarts, created by Andy."},{"id":"theme","prompt":"Which tension sits at the heart of Draconia’s story?","options":["Fame versus fortune","A race against time","Family expectations versus her own identity","Two competing careers"],"answer":2,"explanation":"Her story explores family expectations, belonging and finding a life of her own."}]'::jsonb,true);

commit;
