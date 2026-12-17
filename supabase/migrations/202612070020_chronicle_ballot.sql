begin;
-- Keep the existing entry id, standings, moderation state and collage references.
update public.gallery_editions set
 caption='Draconia lifted the key by its green ribbon. Three winters ago, she had tied that same knot around a letter. She had never had a reply.',
 alt='Draconia Malfoy studies a silver key she has lifted by its green ribbon beside a rain-streaked library window.'
 where day=1 and publication_date='2026-12-06' and path='assets/chronicle/day-001.webp';

create or replace function public.gallery_chronicle() returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('day',d.day,'date',d.publication_date,'title',d.title,
   'caption',d.caption,'alt',d.alt,'image',d.path,'id',g.topic_id,'week',g.week,
   'closed',g.week<date_trunc('week',now() at time zone 'UTC')::date) order by d.day desc),'[]'::jsonb)
 from public.gallery_editions d join public.gallery_entries g on g.official_day=d.day
 where not d.hidden and d.publication_date<=(now() at time zone 'Europe/Stockholm')::date;
$$;
notify pgrst,'reload schema';
commit;
