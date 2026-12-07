begin;

-- Keep the original result rows. The timed ladder has its own scoring namespace.
alter table public.arcade_runs drop constraint arcade_runs_game_check;
alter table public.arcade_runs add constraint arcade_runs_game_check
 check (game in ('curfew','broom','runes','hex','rune-ladder'));

update public.portal_achievements set category='legacy',description=description || ' Awarded during the original Broom Trials.'
 where id in ('broom-first','broom-clean','broom-photo');
update public.portal_achievements set description='Clear the one-rune stage in a ranked Rune Rush.' where id='runes-first';
update public.portal_achievements set target=5,description='Clear the five-rune stage in a single ranked Rune Rush.' where id='runes-steady';
update public.portal_achievements set description='Recall all ten stages of a ranked Rune Rush.' where id='runes-unbroken';
insert into public.portal_achievements(id,name,title,description,category,points,metric,target,art,secret,position) values
 ('hex-first','First Fracture','Glassbreaker','Shatter a pane in a ranked Hexbreaker run.','arcade',10,'hex_finishes',1,'arcade-hex',false,61),
 ('hex-third','Through the Mirror','Wardbreaker','Break every ward in all three Hexbreaker chambers.','arcade',35,'hex_stages',3,'arcade-hex',false,62),
 ('hex-clean','Flawless Reflection','Mirror Keeper','Clear all three chambers without losing a life.','arcade',40,'hex_clean',1,'arcade-hex',false,63);
alter function public.arcade_metrics(uuid) rename to arcade_original_metrics;
create function public.arcade_metrics(p_member uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select public.arcade_original_metrics(p_member) || jsonb_build_object(
   'runes_finishes',count(*) filter(where game='rune-ladder' and metric>0),
   'runes_streak',coalesce(max(metric) filter(where game='rune-ladder'),0),
   'runes_clean',count(*) filter(where game='rune-ladder' and metric=10),
   'hex_finishes',count(*) filter(where game='hex' and score>0),
   'hex_stages',coalesce(max(metric) filter(where game='hex'),0),
   'hex_clean',count(*) filter(where game='hex' and clean and metric=3),
   'arcade_games',count(distinct case when game in('broom','hex') then 'action' when game in('runes','rune-ladder') then 'memory' else game end)
      filter(where game in('curfew','broom') or (game in('hex','runes') and score>0) or (game='rune-ladder' and metric>0))
 ) from public.arcade_runs where member_id=p_member;
$$;
revoke all on function public.arcade_metrics(uuid) from public,anon,authenticated;

create or replace function public.arcade_board(p_game text,p_period date,p_offset integer default 0) returns jsonb
language sql stable security definer set search_path='' as $$
 with eligible as (
  select r.id,r.member_id,r.score,r.metric,r.finished_at,p.display_name,
   case when p_game='rune-ladder' then -r.metric else 0 end as level_order,
   case when p_game in ('runes','hex') then -r.score else r.score end as score_order
  from public.arcade_runs r join public.forum_profiles p on p.id=r.member_id
  where r.game=p_game and r.period=p_period and not exists(select 1 from public.forum_members m where m.id=r.member_id and m.banned)
 ), best as (
  select distinct on(member_id) * from eligible order by member_id,level_order,score_order,finished_at,id
 ), ranked as (
  select *,rank() over(order by level_order,score_order) as rank,
   row_number() over(order by level_order,score_order,lower(display_name),member_id) as pos from best
 ), entries as (
  select pos,member_id,level_order,score_order,jsonb_build_object('name',display_name,'score',score,'level',metric,'rank',rank,
    'self',coalesce(member_id=auth.uid(),false),'ghost',case when p_game='broom' then id end) as row from ranked
 ), own as (select * from entries where member_id=auth.uid())
 select jsonb_build_object('total',(select count(*) from entries),'mine',(select row from own),
 'ahead',(select e.row from entries e,own where (e.level_order,e.score_order)<(own.level_order,own.score_order) order by e.pos desc limit 1),
 'rows',coalesce((select jsonb_agg(row order by pos) from (select * from entries order by pos limit 20 offset greatest(0,p_offset)) page),'[]'::jsonb));
$$;

create table public.rune_attempts(
 token uuid primary key default gen_random_uuid(), result_id uuid not null default gen_random_uuid(),
 opened_at timestamptz not null default now(), period date not null default ((now() at time zone 'UTC')::date),
 level integer not null default 1, cleared integer not null default 0,
 total_ms integer not null default 0, sequence integer[] not null,
 arrivals jsonb not null default '{}', ready_ms bigint not null,
 reason text not null default '', claimed_by uuid
);
create index rune_attempt_expiry on public.rune_attempts(opened_at);
alter table public.rune_attempts enable row level security;
revoke all on public.rune_attempts from public,anon,authenticated;
create function public.rune_pattern(n int) returns integer[] language sql volatile set search_path='' as $$
 select array(select floor(random()*4)::int from generate_series(1,n));
$$;
create function public.rune_snapshot(r public.rune_attempts) returns jsonb language sql volatile set search_path='' as $$
 select jsonb_build_object('level',r.level,'cleared',r.cleared,'totalMs',r.total_ms,'reason',r.reason,'period',r.period,
  'sequence',case when r.reason='' then r.sequence end, 'readyAt',r.ready_ms,'serverNow',floor(extract(epoch from clock_timestamp())*1000)::bigint);
$$;
create function public.rune_open() returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.rune_attempts;
begin
 delete from public.rune_attempts where token in (select token from public.rune_attempts where opened_at<now()-interval '35 minutes' limit 100);
 insert into public.rune_attempts(sequence,ready_ms) values(public.rune_pattern(1),floor(extract(epoch from clock_timestamp())*1000)::bigint+1160)
 returning * into r;
 return public.rune_snapshot(r)||jsonb_build_object('token',r.token);
end; $$;

create function public.rune_input(p_token uuid,p_level int,p_index int,p_key int,p_arrived bigint,p_stop boolean default false) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r public.rune_attempts; first_ms bigint; last_ms bigint; span_ms integer; next_level int; elapsed bigint;
begin
 select * into r from public.rune_attempts where token=p_token and opened_at>now()-interval '30 minutes' for update;
 if not found then return jsonb_build_object('error','expired'); end if;
 if r.reason<>'' then return public.rune_snapshot(r); end if;
 if p_stop then r.reason:='stopped';
 elsif p_level<>r.level then return public.rune_snapshot(r);
 elsif p_index<0 or p_index>=r.level or p_key not between 0 and 3 then return jsonb_build_object('error','invalid');
 elsif r.arrivals ? (p_index::text) then return public.rune_snapshot(r);
 else
  first_ms:=(r.arrivals->>'0')::bigint;
  if p_arrived<r.ready_ms then return jsonb_build_object('error','early');
  elsif p_arrived>r.ready_ms+8000+(case when p_index=0 then 0 else 12000 end)
    or (first_ms is not null and p_arrived>first_ms+12000) then r.reason:='timeout';
  elsif r.sequence[p_index+1]<>p_key then r.reason:='wrong';
  else
   r.arrivals:=r.arrivals || jsonb_build_object(p_index::text,p_arrived);
   if (select count(*) from jsonb_object_keys(r.arrivals))=r.level then
    first_ms:=(r.arrivals->>'0')::bigint;last_ms:=(r.arrivals->>((r.level-1)::text))::bigint;
    elapsed:=last_ms-first_ms;
    if first_ms>r.ready_ms+8000 or elapsed>12000 then r.reason:='timeout';
    elsif elapsed<((r.level-1)*25) then r.reason:='timing';
    else
     span_ms:=elapsed::int;r.cleared:=r.level;r.total_ms:=r.total_ms+span_ms;
     if r.level=10 then r.reason:='complete';
     else
      next_level:=r.level+1;r.sequence:=array_append(r.sequence,(public.rune_pattern(1))[1]);r.level:=next_level;r.arrivals:='{}';
      r.ready_ms:=floor(extract(epoch from clock_timestamp())*1000)::bigint+700+460*next_level;
     end if;
    end if;
   end if;
  end if;
 end if;
 update public.rune_attempts set reason=r.reason,arrivals=r.arrivals,level=r.level,cleared=r.cleared,sequence=r.sequence,
  total_ms=r.total_ms,ready_ms=r.ready_ms where token=p_token;
 return public.rune_snapshot(r);
end; $$;

create function public.rune_claim(p_token uuid,p_member uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.rune_attempts; receipt jsonb;
begin
 select * into r from public.rune_attempts where token=p_token and opened_at>now()-interval '30 minutes' for update;
 if not found then return jsonb_build_object('error','expired'); end if;
 if r.reason='' then return jsonb_build_object('error','unfinished'); end if;
 if r.cleared=0 or r.reason='timing' then return jsonb_build_object('error','unranked'); end if;
 if r.claimed_by is not null and r.claimed_by<>p_member then return jsonb_build_object('error','claimed'); end if;
 receipt:=public.arcade_finish(r.result_id,p_member,'rune-ladder',r.period,r.total_ms,r.cleared,r.cleared=10,null,null,r.opened_at);
 update public.rune_attempts set claimed_by=p_member where token=p_token;
 return receipt||jsonb_build_object('score',r.total_ms,'level',r.cleared,'period',r.period);
end; $$;
revoke all on function public.rune_pattern(integer),public.rune_snapshot(public.rune_attempts),public.rune_open(),public.rune_input(uuid,integer,integer,integer,bigint,boolean),public.rune_claim(uuid,uuid) from public,anon,authenticated;
grant execute on function public.rune_open(),public.rune_input(uuid,integer,integer,integer,bigint,boolean),public.rune_claim(uuid,uuid) to service_role;
notify pgrst,'reload schema';
commit;
