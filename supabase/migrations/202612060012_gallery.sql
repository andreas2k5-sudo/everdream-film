begin;

create table public.gallery_editions (
 day integer primary key check(day between 1 and 100),
 publication_date date not null unique,
 title text not null check(length(btrim(title)) between 1 and 140),
 caption text not null check(length(btrim(caption)) between 10 and 1200),
 alt text not null check(length(btrim(alt)) between 1 and 500),
 path text not null unique check(path='assets/chronicle/day-'||lpad(day::text,3,'0')||'.webp'),
 hidden boolean not null default false
);
create table public.gallery_entries (
 -- For member pictures this is the forum topic ID; its attached image cascades on topic deletion.
 topic_id uuid primary key default gen_random_uuid(),
 official_day integer unique references public.gallery_editions(day) on delete cascade,
 image_id uuid unique references public.forum_images(id) on delete cascade,
 week date not null default date_trunc('week', now() at time zone 'UTC')::date,
 check (extract(isodow from week) = 1),
 check ((image_id is null) <> (official_day is null))
);
create index gallery_entries_week on public.gallery_entries(week,topic_id);
create table public.gallery_likes (
 id bigint generated always as identity primary key,
 topic_id uuid not null references public.gallery_entries(topic_id) on delete cascade,
 -- A closed entry keeps its votes even if a voter closes their account.
 member_id uuid references auth.users(id) on delete set null,
 unique(topic_id,member_id)
);
create table public.gallery_saves (
 member_id uuid not null references auth.users(id) on delete cascade,
 topic_id uuid not null references public.gallery_entries(topic_id) on delete cascade,
 created_at timestamptz not null default now(),
 primary key(member_id,topic_id)
);
create table public.gallery_edition_reports (
 id uuid primary key default gen_random_uuid(),
 topic_id uuid not null references public.gallery_entries(topic_id) on delete cascade,
 member_id uuid not null references auth.users(id) on delete cascade,
 reason text not null check (length(btrim(reason)) between 5 and 1000),
 created_at timestamptz not null default now(), resolved boolean not null default false
);
alter table public.gallery_editions enable row level security;
alter table public.gallery_edition_reports enable row level security;
alter table public.gallery_entries enable row level security;
alter table public.gallery_likes enable row level security;
alter table public.gallery_saves enable row level security;
revoke all on public.gallery_editions,public.gallery_edition_reports,public.gallery_entries,public.gallery_likes,public.gallery_saves from public,anon,authenticated;

create view public.gallery_visible_entries as
select entries.*, (select count(*) from public.gallery_likes l where l.topic_id=entries.id) as likes
from (
 select g.topic_id as id,g.week,t.created_at,t.author_id,p.display_name as name,t.body as caption,
       i.object_path as path,i.alt_text as alt,i.width,i.height,null::integer as official_day,null::text as title
 from public.gallery_entries g
 join public.forum_topics t on t.id=g.topic_id
 join public.forum_profiles p on p.id=t.author_id
 join public.forum_images i on i.id=g.image_id and i.topic_id=t.id
 where not t.hidden and not exists(select 1 from public.forum_members m where m.id=t.author_id and m.banned)
 union all
 select g.topic_id,g.week,(d.publication_date::timestamp at time zone 'UTC'),
        (select user_id from public.fund_admins order by user_id limit 1),'Beyond Hogwarts',d.caption,
        d.path,d.alt,1024,1024,d.day,d.title
 from public.gallery_editions d join public.gallery_entries g on g.official_day=d.day
 where not d.hidden and d.publication_date <= (now() at time zone 'Europe/Stockholm')::date
) entries;
revoke all on public.gallery_visible_entries from public,anon,authenticated;

create function public.gallery_publish_plate(p_day integer,p_date date,p_path text,p_title text,p_caption text,p_alt text)
returns integer language plpgsql security definer set search_path='' as $$
begin
 if p_date is null or p_date>(now() at time zone 'Europe/Stockholm')::date then return 0; end if;
 insert into public.gallery_editions(day,publication_date,title,caption,alt,path)
 values(p_day,p_date,p_title,p_caption,p_alt,p_path) on conflict(day) do nothing;
 if not found then return 0; end if;
 insert into public.gallery_entries(official_day,week) values(p_day,date_trunc('week',p_date::timestamp)::date);
 if exists(select 1 from public.fund_admins) then
  perform public.portal_sync_achievements((select user_id from public.fund_admins order by user_id limit 1));
 end if;
 return 1;
end; $$;

create function public.gallery_publish_plates(p_editions jsonb) returns integer
language plpgsql security definer set search_path='' as $$
declare plate record; added integer:=0;
begin
 if p_editions is null or jsonb_typeof(p_editions)<>'array' then raise exception 'An edition list is required.'; end if;
 if jsonb_array_length(p_editions)>100 then raise exception 'Too many editions.'; end if;
 for plate in select x.* from jsonb_to_recordset(p_editions) as x(day integer,date date,title text,caption text,alt text,image text)
  where x.date<=(now() at time zone 'Europe/Stockholm')::date and not exists(select 1 from public.gallery_editions d where d.day=x.day)
  order by x.day loop
  added:=added+public.gallery_publish_plate(plate.day,plate.date,plate.image,plate.title,plate.caption,plate.alt);
 end loop;
 return added;
end; $$;

create function public.gallery_publish(p_image uuid,p_caption text,p_alt text default '') returns uuid
language plpgsql security definer set search_path='' as $$
declare member uuid:=public.portal_member(); topic uuid; caption text:=btrim(p_caption);
begin
 if caption is null or char_length(caption) not between 10 and 1200 then
  raise exception 'Write a caption between 10 and 1,200 characters.';
 end if;
 if char_length(coalesce(p_alt,''))>160 then raise exception 'Keep the image description within 160 characters.'; end if;
 perform 1 from public.forum_images where id=p_image and author_id=member for update;
 if not found then raise exception 'Choose your uploaded image first.'; end if;
 select topic_id into topic from public.gallery_entries where image_id=p_image;
 if found then return topic; end if;
 topic:=public.forum_create_topic_images('fan-art',left(caption,100),caption,false,null,
          jsonb_build_array(jsonb_build_object('id',p_image,'alt',coalesce(p_alt,''))));
 insert into public.gallery_entries(topic_id,image_id) values(topic,p_image);
 perform public.portal_sync_achievements(member);
 return topic;
end; $$;

create function public.gallery_react(p_topic uuid,p_action text,p_active boolean) returns void
language plpgsql security definer set search_path='' as $$
declare member uuid:=public.portal_member(); entry_week date; creator uuid; official integer; changed integer;
begin
 if p_active is null or p_action is null or p_action not in ('like','save') then raise exception 'Choose a gallery action.'; end if;
 select v.week,v.author_id,v.official_day into entry_week,creator,official from public.gallery_entries g
 join public.gallery_visible_entries v on v.id=g.topic_id where g.topic_id=p_topic for update of g;
 if not found then raise exception 'This picture is unavailable.'; end if;
 if p_action='like' then
  if entry_week<>date_trunc('week',clock_timestamp() at time zone 'UTC')::date then raise exception 'Voting for this week has closed.'; end if;
  if creator=member or (official is not null and public.fund_is_admin()) then raise exception 'Choose another artist’s picture to like.'; end if;
  if p_active then insert into public.gallery_likes(topic_id,member_id) values(p_topic,member) on conflict do nothing;
  else delete from public.gallery_likes where topic_id=p_topic and member_id=member; end if;
  get diagnostics changed=row_count;
  if changed>0 and creator is not null then perform public.portal_sync_achievements(creator); end if;
 else
  if p_active then insert into public.gallery_saves(member_id,topic_id) values(member,p_topic) on conflict do nothing;
  else delete from public.gallery_saves where topic_id=p_topic and member_id=member; end if;
  get diagnostics changed=row_count;
  if changed>0 then perform public.portal_sync_achievements(member); end if;
 end if;
end; $$;

create function public.gallery_recap(p_week date default null) returns jsonb
language sql stable security definer set search_path='' as $$
 with period as (select date_trunc('week',coalesce(p_week,(now() at time zone 'UTC')::date)::timestamp)::date as week),
 entries as (select v.* from public.gallery_visible_entries v join period p on p.week=v.week),
 totals as (select count(*) as n,coalesce(sum(likes),0) as votes,max(likes) as best from entries)
 select jsonb_build_object('week',p.week,'closed',p.week<date_trunc('week',now() at time zone 'UTC')::date,
  'entries',t.n,'likes',t.votes,'leaders',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'name',e.name,'official_day',e.official_day,'title',e.title,'caption',e.caption,'likes',e.likes) order by e.created_at,e.id) from entries e where e.likes=t.best and e.likes>0),'[]'::jsonb))
 from period p cross join totals t;
$$;

create function public.gallery_feed(p_week date default null,p_collage boolean default false,p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare member uuid:=auth.uid(); today date:=date_trunc('week',now() at time zone 'UTC')::date;
 picked date:=date_trunc('week',coalesce(p_week,today)::timestamp)::date; cards jsonb; weeks jsonb;
begin
 if p_offset is null or p_offset<0 then raise exception 'Choose a valid gallery page.'; end if;
 if p_collage and member is null then raise exception 'Sign in to open your collage.'; end if;
 select jsonb_agg(w order by w desc) into weeks from (select distinct week as w from public.gallery_visible_entries union select today) s;
 select coalesce(jsonb_agg(to_jsonb(page) - 'saved_at' - 'created_at' order by saved_at desc nulls last,likes desc,created_at,id),'[]') into cards from (
  select v.id,v.name,v.title,v.official_day,v.caption,v.week,v.path,v.alt,v.width,v.height,v.likes,v.created_at,case when p_collage then s.created_at end as saved_at,
    s.topic_id is not null as saved, exists(select 1 from public.gallery_likes l where l.topic_id=v.id and l.member_id=member) as liked,
    coalesce(v.author_id=member,false) or (v.official_day is not null and public.fund_is_admin()) as own
  from public.gallery_visible_entries v left join public.gallery_saves s on s.topic_id=v.id and s.member_id=member
  where case when p_collage then s.topic_id is not null else v.week=picked end
  order by saved_at desc nulls last,v.likes desc,v.created_at,v.id limit 25 offset p_offset
 ) page;
 return jsonb_build_object('week',picked,'current_week',today,'weeks',weeks,'moderator',public.forum_is_moderator(),
  'has_more',jsonb_array_length(cards)>24,'rows',case when jsonb_array_length(cards)>24 then cards-24 else cards end,
  'recap',public.gallery_recap(picked));
end; $$;

create function public.gallery_report(p_topic uuid,p_reason text) returns void
language plpgsql security definer set search_path='' as $$
declare member uuid:=public.portal_member(); edition integer; last_report timestamptz;
begin
 select v.official_day into edition from public.gallery_visible_entries v where v.id=p_topic;
 if not found then raise exception 'This picture is unavailable.'; end if;
 if edition is null then perform public.forum_report('topic',p_topic,p_reason); return; end if;
 select last_report_at into last_report from public.forum_members where id=member for update;
 if last_report>now()-interval '30 seconds' then raise exception 'Please wait before submitting another report.'; end if;
 insert into public.gallery_edition_reports(topic_id,member_id,reason) values(p_topic,member,btrim(p_reason));
 update public.forum_members set last_report_at=now() where id=member;
end; $$;

create function public.gallery_review() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not public.forum_is_moderator() then raise exception 'Moderator access required.'; end if;
 return coalesce((select jsonb_agg(to_jsonb(reports) order by created_at) from (
  select r.id,r.topic_id,r.reason,r.created_at,d.day,d.title from public.gallery_edition_reports r
  join public.gallery_entries g on g.topic_id=r.topic_id join public.gallery_editions d on d.day=g.official_day
  where not r.resolved order by r.created_at limit 50) reports),'[]'::jsonb);
end; $$;

create function public.gallery_moderate(p_topic uuid,p_action text) returns void
language plpgsql security definer set search_path='' as $$
declare edition integer;
begin
 if not public.forum_is_moderator() then raise exception 'Moderator access required.'; end if;
 select official_day into edition from public.gallery_entries where topic_id=p_topic;
 if not found then raise exception 'This picture is unavailable.'; end if;
 if edition is null then perform public.forum_moderate('topic',p_topic,p_action); return; end if;
 if p_action in ('hide','restore') then update public.gallery_editions set hidden=(p_action='hide') where day=edition;
 elsif p_action<>'resolve' or p_action is null then raise exception 'Unknown review action.'; end if;
 update public.gallery_edition_reports set resolved=true where topic_id=p_topic;
end; $$;

create function public.gallery_metrics(p_member uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 with entries as (select id,week,author_id,likes from public.gallery_visible_entries),
 own_entries as (select * from entries where author_id=p_member),
 closed_scores as (select week,max(likes) as top_score from entries where week<date_trunc('week',now() at time zone 'UTC')::date group by week)
 select jsonb_build_object('gallery_posts',count(*),'gallery_likes_received',coalesce(sum(likes),0),
 'gallery_saved',(select count(*) from public.gallery_saves s join entries v on v.id=s.topic_id where s.member_id=p_member),
 'gallery_wins',(select count(distinct w.week) from own_entries w join closed_scores c on c.week=w.week and c.top_score=w.likes where w.likes>0))
 from own_entries;
$$;

revoke all on function public.gallery_publish(uuid,text,text),public.gallery_react(uuid,text,boolean),public.gallery_feed(date,boolean,integer),public.gallery_recap(date),public.gallery_metrics(uuid) from public,anon,authenticated;
revoke all on function public.gallery_publish_plate(integer,date,text,text,text,text),public.gallery_publish_plates(jsonb),public.gallery_report(uuid,text),public.gallery_moderate(uuid,text),public.gallery_review() from public,anon,authenticated;
grant execute on function public.gallery_publish_plate(integer,date,text,text,text,text),public.gallery_publish_plates(jsonb) to service_role;
grant execute on function public.gallery_report(uuid,text),public.gallery_moderate(uuid,text),public.gallery_review() to authenticated;
grant execute on function public.gallery_publish(uuid,text,text),public.gallery_react(uuid,text,boolean) to authenticated;
grant execute on function public.gallery_feed(date,boolean,integer),public.gallery_recap(date) to anon,authenticated,service_role;
grant execute on function public.gallery_metrics(uuid) to service_role;
notify pgrst,'reload schema';
commit;
