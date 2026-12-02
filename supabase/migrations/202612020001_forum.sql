begin;
create table public.forum_profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 display_name text not null check (char_length(btrim(display_name)) between 2 and 30),
 created_at timestamptz not null default now()
);
create unique index forum_unique_names on public.forum_profiles (lower(display_name));
create table public.forum_members (
 id uuid primary key references auth.users(id) on delete cascade,
 role text not null default 'member' check (role in ('member','moderator')),
 banned boolean not null default false,
 last_post_at timestamptz,
 last_report_at timestamptz
);
create table public.forum_topics (
 id uuid primary key default gen_random_uuid(),
 author_id uuid not null references public.forum_profiles(id),
 category text not null check(category in ('episodes','theories','characters','fan-art')),
 film_id text check(film_id is null or film_id ~ '^[A-Za-z0-9_-]{11}$'),
 title text not null check(char_length(btrim(title)) between 5 and 140),
 body text not null check(char_length(btrim(body)) between 10 and 10000),
 spoiler boolean not null default false,
 hidden boolean not null default false,
 locked boolean not null default false,
 created_at timestamptz not null default now(),
 activity_at timestamptz not null default now()
);
create table public.forum_replies (
 id uuid primary key default gen_random_uuid(),
 topic_id uuid not null references public.forum_topics(id) on delete cascade,
 author_id uuid not null references public.forum_profiles(id),
 body text not null check(char_length(btrim(body)) between 2 and 10000),
 hidden boolean not null default false,
 created_at timestamptz not null default now()
);
create table public.forum_reports (
 id uuid primary key default gen_random_uuid(),
 reporter_id uuid not null references auth.users(id) on delete cascade,
 topic_id uuid references public.forum_topics(id) on delete cascade,
 reply_id uuid references public.forum_replies(id) on delete cascade,
 reason text not null check(char_length(btrim(reason)) between 5 and 1000),
 resolved boolean not null default false,
 created_at timestamptz not null default now(),
 check ((topic_id is null) <> (reply_id is null))
);
create index forum_topics_activity on public.forum_topics(activity_at desc,id);
create index forum_topics_category on public.forum_topics(category,activity_at desc);
create index forum_replies_topic on public.forum_replies(topic_id,created_at,id);
create index forum_reports_open on public.forum_reports(resolved,created_at);
alter table public.forum_profiles enable row level security;
alter table public.forum_members enable row level security;
alter table public.forum_topics enable row level security;
alter table public.forum_replies enable row level security;
alter table public.forum_reports enable row level security;

create function public.forum_is_moderator() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.forum_members where id=(select auth.uid()) and role='moderator' and not banned);
$$;
revoke all on function public.forum_is_moderator() from public;
grant execute on function public.forum_is_moderator() to anon,authenticated;
create policy forum_profiles_read on public.forum_profiles for select to anon,authenticated using(true);
create policy forum_member_self on public.forum_members for select to authenticated using(id=(select auth.uid()));
create policy forum_topics_read on public.forum_topics for select to anon,authenticated using(not hidden or public.forum_is_moderator());
create policy forum_replies_read on public.forum_replies for select to anon,authenticated using(public.forum_is_moderator() or (not hidden and exists(select 1 from public.forum_topics t where t.id=topic_id and not t.hidden)));
create policy forum_reports_mod on public.forum_reports for select to authenticated using(public.forum_is_moderator());
revoke all on public.forum_profiles,public.forum_members,public.forum_topics,public.forum_replies,public.forum_reports from anon,authenticated;
grant select on public.forum_profiles,public.forum_topics,public.forum_replies to anon,authenticated;
grant select on public.forum_members,public.forum_reports to authenticated;

create function public.forum_set_name(p_name text) returns void language plpgsql security definer set search_path='' as $$
declare u uuid := auth.uid();
begin
 if u is null then raise exception 'Sign in first.'; end if;
 if char_length(btrim(p_name)) not between 2 and 30 then raise exception 'Choose a name between 2 and 30 characters.'; end if;
 insert into public.forum_members(id) values(u) on conflict(id) do nothing;
 if exists(select 1 from public.forum_members where id=u and banned) then raise exception 'This account cannot post.'; end if;
 insert into public.forum_profiles(id,display_name) values(u,btrim(p_name)) on conflict(id) do update set display_name=excluded.display_name;
exception when unique_violation then raise exception 'That display name is already in use.';
end; $$;

create function public.forum_create_topic(p_category text,p_title text,p_body text,p_spoiler boolean default false,p_film text default null) returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); m public.forum_members; result uuid;
begin
 if u is null then raise exception 'Sign in first.'; end if;
 select * into m from public.forum_members where id=u for update;
 if not found or not exists(select 1 from public.forum_profiles where id=u) then raise exception 'Choose a display name first.'; end if;
 if m.banned then raise exception 'This account cannot post.'; end if;
 if m.last_post_at > now()-interval '30 seconds' then raise exception 'Please wait 30 seconds between posts.'; end if;
 insert into public.forum_topics(author_id,category,title,body,spoiler,film_id) values(u,p_category,btrim(p_title),btrim(p_body),p_spoiler,p_film) returning id into result;
 update public.forum_members set last_post_at=now() where id=u;
 return result;
end; $$;

create function public.forum_create_reply(p_topic uuid,p_body text) returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); m public.forum_members; t public.forum_topics; result uuid;
begin
 if u is null then raise exception 'Sign in first.'; end if;
 select * into m from public.forum_members where id=u for update;
 if not found or not exists(select 1 from public.forum_profiles where id=u) then raise exception 'Choose a display name first.'; end if;
 if m.banned then raise exception 'This account cannot post.'; end if;
 if m.last_post_at > now()-interval '30 seconds' then raise exception 'Please wait 30 seconds between posts.'; end if;
 select * into t from public.forum_topics where id=p_topic for update;
 if not found or t.hidden or t.locked then raise exception 'This conversation is not open for replies.'; end if;
 insert into public.forum_replies(topic_id,author_id,body) values(p_topic,u,btrim(p_body)) returning id into result;
 update public.forum_members set last_post_at=now() where id=u;
 update public.forum_topics set activity_at=now() where id=p_topic;
 return result;
end; $$;

create function public.forum_report(p_type text,p_id uuid,p_reason text) returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); m public.forum_members;
begin
 if u is null then raise exception 'Sign in first.'; end if;
 insert into public.forum_members(id) values(u) on conflict(id) do nothing;
 select * into m from public.forum_members where id=u for update;
 if m.banned then raise exception 'This account is restricted.'; end if;
 if m.last_report_at > now()-interval '30 seconds' then raise exception 'Please wait before submitting another report.'; end if;
 if p_type='topic' and exists(select 1 from public.forum_topics where id=p_id and not hidden) then
  insert into public.forum_reports(reporter_id,topic_id,reason) values(u,p_id,btrim(p_reason));
 elsif p_type='reply' and exists(select 1 from public.forum_replies r join public.forum_topics t on t.id=r.topic_id where r.id=p_id and not r.hidden and not t.hidden) then
  insert into public.forum_reports(reporter_id,reply_id,reason) values(u,p_id,btrim(p_reason));
 else raise exception 'This post is not available.'; end if;
 update public.forum_members set last_report_at=now() where id=u;
end; $$;

create function public.forum_moderate(p_type text,p_id uuid,p_action text) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.forum_is_moderator() then raise exception 'Moderator access required.'; end if;
 if p_type='topic' and p_action in ('hide','restore') then update public.forum_topics set hidden=(p_action='hide') where id=p_id;
 elsif p_type='topic' and p_action in ('lock','unlock') then update public.forum_topics set locked=(p_action='lock') where id=p_id;
 elsif p_type='reply' and p_action in ('hide','restore') then update public.forum_replies set hidden=(p_action='hide') where id=p_id;
 elsif p_type='member' and p_action in ('ban','unban') and p_id<>auth.uid() then update public.forum_members set banned=(p_action='ban') where id=p_id and role<>'moderator';
 elsif p_type='report' and p_action='resolve' then update public.forum_reports set resolved=true where id=p_id;
 else raise exception 'Unsupported moderation action.'; end if;
end; $$;

revoke all on function public.forum_set_name(text),public.forum_create_topic(text,text,text,boolean,text),public.forum_create_reply(uuid,text),public.forum_report(text,uuid,text),public.forum_moderate(text,uuid,text) from public;
grant execute on function public.forum_set_name(text),public.forum_create_topic(text,text,text,boolean,text),public.forum_create_reply(uuid,text),public.forum_report(text,uuid,text),public.forum_moderate(text,uuid,text) to authenticated;
commit;
