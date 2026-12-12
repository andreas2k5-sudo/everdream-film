-- Aggregate, cookie-free daily visit estimates. Only the server can count visits.
begin;
create table public.site_visit_totals (
  singleton boolean primary key default true check (singleton),
  total bigint not null default 0 check (total >= 0),
  started_at timestamptz not null default now()
);
insert into public.site_visit_totals(singleton) values(true);
create table public.site_visit_daily (
  day date not null,
  fingerprint text not null check (fingerprint ~ '^[a-f0-9]{64}$'),
  primary key(day, fingerprint)
);
alter table public.site_visit_totals enable row level security;
alter table public.site_visit_daily enable row level security;
revoke all on public.site_visit_totals, public.site_visit_daily from public, anon, authenticated;

create function public.site_visit_stats() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('total', total, 'startedAt', started_at)
  from public.site_visit_totals where singleton;
$$;

create function public.site_record_visit(p_day date, p_fingerprint text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare inserted integer;
begin
  if p_day is null or p_day <> (now() at time zone 'UTC')::date
    or p_fingerprint is null or p_fingerprint !~ '^[a-f0-9]{64}$' then
    raise exception 'Invalid visit';
  end if;
  -- Serialize updates, including simultaneous first visits from several tabs.
  perform 1 from public.site_visit_totals where singleton for update;
  delete from public.site_visit_daily where day < p_day;
  insert into public.site_visit_daily(day, fingerprint) values(p_day, p_fingerprint)
    on conflict do nothing;
  get diagnostics inserted = row_count;
  if inserted = 1 then
    update public.site_visit_totals set total = total + 1 where singleton;
  end if;
  return public.site_visit_stats();
end;
$$;
revoke all on function public.site_visit_stats(), public.site_record_visit(date,text) from public, anon, authenticated;
grant execute on function public.site_visit_stats(), public.site_record_visit(date,text) to service_role;
notify pgrst,'reload schema';
commit;
