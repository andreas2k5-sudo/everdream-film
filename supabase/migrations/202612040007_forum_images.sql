begin;
-- Files stay private until attached to a visible post. No service key in clients.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('forum-images','forum-images',false,2097152,array['image/jpeg']);

create table public.forum_images (
 id uuid primary key default gen_random_uuid(),
 author_id uuid not null references auth.users(id) on delete cascade,
 object_path text not null unique,
 topic_id uuid references public.forum_topics(id) on delete cascade,
 reply_id uuid references public.forum_replies(id) on delete cascade,
 alt_text text not null default '' check(char_length(alt_text)<=160),
 width integer not null check(width between 1 and 1600),
 height integer not null check(height between 1 and 1600),
 size_bytes integer not null check(size_bytes between 1 and 2097152),
 position integer not null default 0 check(position between 0 and 2),
 created_at timestamptz not null default now(),
 check(topic_id is null or reply_id is null),
 check(object_path=author_id::text||'/'||id::text||'.jpg')
);
create index forum_images_topic on public.forum_images(topic_id);
create index forum_images_reply on public.forum_images(reply_id);
create index forum_images_author on public.forum_images(author_id,created_at);
alter table public.forum_images enable row level security;
revoke all on public.forum_images from anon,authenticated;
grant select on public.forum_images to anon,authenticated;

create function public.forum_image_visible(p_topic uuid,p_reply uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select (p_topic is not null and exists(select 1 from public.forum_topics where id=p_topic and not hidden))
 or (p_reply is not null and exists(select 1 from public.forum_replies r join public.forum_topics t on t.id=r.topic_id where r.id=p_reply and not r.hidden and not t.hidden));
$$;
revoke all on function public.forum_image_visible(uuid,uuid) from public;
grant execute on function public.forum_image_visible(uuid,uuid) to anon,authenticated;
create policy forum_images_read on public.forum_images for select to anon,authenticated
 using(public.forum_image_visible(topic_id,reply_id) or author_id=(select auth.uid()) or public.forum_is_moderator());

create function public.forum_reserve_images(p_images jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); item jsonb; image_id uuid; result jsonb:='[]'; n integer; bytes bigint;
begin
 if u is null then raise exception 'Sign in first.'; end if;
 perform 1 from public.forum_members where id=u and not banned for update;
 if not found or not exists(select 1 from public.forum_profiles where id=u) then raise exception 'Choose a display name first, or this account is restricted.'; end if;
 if p_images is null or jsonb_typeof(p_images)<>'array' then raise exception 'Choose up to 3 images.'; end if;
 n:=jsonb_array_length(p_images);
 if n not between 1 and 3 then raise exception 'Choose up to 3 images.'; end if;
 -- Serialize quota allocation, including concurrent uploads by different accounts.
 perform pg_advisory_xact_lock(47392007);
 if (select count(*) from public.forum_images where author_id=u and created_at>now()-interval '1 day')+n>30
 or (select count(*) from public.forum_images where author_id=u and topic_id is null and reply_id is null)+n>6
 then raise exception 'Image upload limit reached. Try again later.'; end if;
 select sum((value->>'size')::bigint) into bytes from jsonb_array_elements(p_images);
 if bytes is null or bytes>6291456 or (select coalesce(sum(size_bytes),0) from public.forum_images)+bytes>838860800
 or (select coalesce(sum(size_bytes),0) from public.forum_images where author_id=u)+bytes>94371840
 then raise exception 'Image storage limit reached. Please contact the creator.'; end if;
 for item in select value from jsonb_array_elements(p_images) loop
  image_id:=gen_random_uuid();
  insert into public.forum_images(id,author_id,object_path,width,height,size_bytes)
  values(image_id,u,u::text||'/'||image_id::text||'.jpg',(item->>'width')::int,(item->>'height')::int,(item->>'size')::int);
  result:=result||jsonb_build_array(jsonb_build_object('id',image_id,'path',u::text||'/'||image_id::text||'.jpg'));
 end loop;
 return result;
end; $$;

create function public.forum_discard_images(p_ids uuid[]) returns void
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Sign in first.'; end if;
 -- Delete the physical object through Storage first; never delete storage metadata directly.
 delete from public.forum_images i where id=any(p_ids) and author_id=auth.uid() and topic_id is null and reply_id is null
 and not exists(select 1 from storage.objects o where o.bucket_id='forum-images' and o.name=i.object_path);
end; $$;

create function public.forum_attach_images(p_topic uuid,p_reply uuid,p_images jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare item jsonb; i public.forum_images; pos integer:=0;
begin
 if jsonb_typeof(p_images)<>'array' or jsonb_array_length(p_images)>3 then raise exception 'Choose up to 3 images.'; end if;
 for item in select value from jsonb_array_elements(p_images) loop
  select * into i from public.forum_images where id=(item->>'id')::uuid for update;
  if not found or i.author_id<>auth.uid() or i.topic_id is not null or i.reply_id is not null then raise exception 'This image is unavailable. Please remove it and add it again.'; end if;
  if not exists(select 1 from storage.objects where bucket_id='forum-images' and name=i.object_path
   and (metadata->>'size')::bigint=i.size_bytes and metadata->>'mimetype'='image/jpeg')
  then raise exception 'Image upload incomplete. Please try again.'; end if;
  update public.forum_images set topic_id=p_topic,reply_id=p_reply,position=pos,alt_text=btrim(coalesce(item->>'alt','')) where id=i.id;
  pos:=pos+1;
 end loop;
end; $$;
-- Internal helper cannot be called by clients, even to attach to their own posts.
revoke all on function public.forum_attach_images(uuid,uuid,jsonb) from public;

create function public.forum_create_topic_images(p_category text,p_title text,p_body text,p_spoiler boolean default false,p_film text default null,p_images jsonb default '[]') returns uuid
language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
 result:=public.forum_create_topic(p_category,p_title,p_body,p_spoiler,p_film);
 perform public.forum_attach_images(result,null,coalesce(p_images,'[]'));
 return result;
end; $$;
create function public.forum_create_reply_images(p_topic uuid,p_body text,p_images jsonb default '[]') returns uuid
language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
 result:=public.forum_create_reply(p_topic,p_body);
 perform public.forum_attach_images(null,result,coalesce(p_images,'[]'));
 return result;
end; $$;
revoke all on function public.forum_reserve_images(jsonb),public.forum_discard_images(uuid[]),public.forum_create_topic_images(text,text,text,boolean,text,jsonb),public.forum_create_reply_images(uuid,text,jsonb) from public;
grant execute on function public.forum_reserve_images(jsonb),public.forum_discard_images(uuid[]),public.forum_create_topic_images(text,text,text,boolean,text,jsonb),public.forum_create_reply_images(uuid,text,jsonb) to authenticated;

create policy forum_image_upload on storage.objects for insert to authenticated with check (
 bucket_id='forum-images' and exists(select 1 from public.forum_images i join public.forum_members m on m.id=i.author_id
 where i.object_path=name and i.author_id=(select auth.uid()) and i.topic_id is null and i.reply_id is null and not m.banned
 and i.created_at>now()-interval '1 hour')
);
create policy forum_image_read on storage.objects for select to anon,authenticated using (
 bucket_id='forum-images' and exists(select 1 from public.forum_images i where i.object_path=name and
 (public.forum_image_visible(i.topic_id,i.reply_id) or i.author_id=(select auth.uid()) or public.forum_is_moderator()))
);
create policy forum_image_discard on storage.objects for delete to authenticated using (
 bucket_id='forum-images' and exists(select 1 from public.forum_images i where i.object_path=name and i.author_id=(select auth.uid()) and i.topic_id is null and i.reply_id is null)
);
notify pgrst,'reload schema';
commit;
