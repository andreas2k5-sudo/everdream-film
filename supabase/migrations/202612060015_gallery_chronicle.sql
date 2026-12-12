begin;
create function public.gallery_chronicle() returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('day',d.day,'date',d.publication_date,'title',d.title,
  'caption',d.caption,'alt',d.alt,'image',d.path) order by d.day desc),'[]'::jsonb)
 from public.gallery_editions d where not d.hidden and d.publication_date<=(now() at time zone 'Europe/Stockholm')::date;
$$;
revoke all on function public.gallery_chronicle() from public,anon,authenticated;
grant execute on function public.gallery_chronicle() to anon,authenticated,service_role;
notify pgrst,'reload schema';
commit;
