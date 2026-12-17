begin;
-- Frozen, zero-based answer positions in the option order originally shown to players.
-- The bank-order integration test checks all 500 entries against the server's shuffle.
create function public.daily_quiz_correct_ids(p_questions integer[], p_answers integer[]) returns integer[]
language sql immutable strict set search_path='' as $$
 select array(
   select q from unnest(p_questions,p_answers) as played(q,choice)
   where q between 1 and 500 and choice=substr(
     '01203203212132013011021310221131302210330031202230321300003202212123013102333021320123303220023100233310232323302203010000123231131311111101213313321113311330130022323223301330000012200311101333303230013023310011122331112003133320101010013032012131033021032210212032312213002001320000312202112322131002010230020101310221002113301021011003301003000020101003112020101233301122320310110010020201030022330232222021200213200313121313312012133222101311320000110023032332010302112312121222223330112133111232', q, 1)::integer
 );
$$;
revoke all on function public.daily_quiz_correct_ids(integer[],integer[]) from public,anon,authenticated;
alter table public.daily_quiz_rounds add column correct_questions integer[]
 generated always as (public.daily_quiz_correct_ids(questions,answers)) stored;

create or replace function public.daily_quiz_metrics(p_member uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 with rounds as (
   select day,correct_questions from public.daily_quiz_rounds where member_id=p_member and completed_at is not null
 ), mastered as (
   select q,min(day) as first_day from rounds,unnest(correct_questions) q group by q
 )
 select jsonb_build_object(
   'daily_quizzes',(select count(*) from rounds),
   'daily_scoring_days',(select count(*) from rounds where cardinality(correct_questions)>0),
   'daily_perfect',(select count(*) from rounds where cardinality(correct_questions)=5),
   'daily_distinct',count(*),
   'daily_new',count(*) filter(where first_day=(now() at time zone 'UTC')::date)
 ) from mastered;
$$;

create or replace function public.daily_quiz_draw() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  member uuid := public.portal_member();
  today date := (now() at time zone 'UTC')::date;
  current_round public.daily_quiz_rounds;
  picked integer[];
begin
  perform pg_advisory_xact_lock(hashtextextended('daily-quiz:' || member::text, 0));
  select * into current_round from public.daily_quiz_rounds
    where member_id = member and day = today;
  if not found then
    -- First reserve three never-issued questions. At the end of the bank,
    -- prefer any unmastered questions so missed or abandoned answers can return.
    with history as (
      select q as id, bool_or(q = any(coalesce(r.correct_questions, array[]::integer[]))) as mastered
      from public.daily_quiz_rounds r, unnest(r.questions) q
      where r.member_id = member group by q
    ),
    bank as (
      select n as id, h.id is null as unseen, coalesce(h.mastered, false) as mastered
      from generate_series(1,500) n left join history h on h.id = n
    ),
    fresh as (
      select id from bank order by unseen desc, mastered asc, random() limit 3
    ),
    remaining as (
      select id from bank where id not in (select id from fresh)
      order by (not unseen and not mastered) desc, random() limit 2
    )
    select array_agg(id order by random()) into picked
    from (select id from fresh union all select id from remaining) five;

    insert into public.daily_quiz_rounds(member_id, day, questions)
      values (member, today, picked) returning * into current_round;
  end if;
  return to_jsonb(current_round) || jsonb_build_object('progress', public.daily_quiz_metrics(member));
end;
$$;

update public.portal_achievements set metric='daily_scoring_days',
 description=case id when 'daily-debut' then 'Answer at least one question correctly in a daily quiz.'
 else 'Answer at least one daily quiz question correctly on seven different days.' end
 where id in ('daily-debut','daily-seven');
update public.portal_achievements set description='Answer all 500 different daily quiz questions correctly. Each question counts once.'
 where id='daily-complete';

-- Rebuild only these four earned marks, including their first qualifying dates.
-- No quiz submission or unrelated achievement is changed.
do $$
declare award record;
begin
 for award in
   with rounds as (
     select member_id,completed_at,correct_questions from public.daily_quiz_rounds where completed_at is not null
   ), scoring as (
     select *,row_number() over(partition by member_id order by completed_at) n
     from rounds where cardinality(correct_questions)>0
   ), mastered as (
     select member_id,q,min(completed_at) first_time from rounds,unnest(correct_questions) q group by member_id,q
   ), eligible as (
     select member_id,'daily-debut' as badge,completed_at as earned_at from scoring where n=1
     union all select member_id,'daily-seven',completed_at from scoring where n=7
     union all select member_id,'daily-perfect',min(completed_at) from rounds where cardinality(correct_questions)=5 group by member_id
     union all select member_id,'daily-complete',max(first_time) from mastered group by member_id having count(*)=500
   ), previous as (
     select member_id,badge from public.portal_badges where badge in ('daily-debut','daily-seven','daily-perfect','daily-complete')
     union select member_id,badge from public.portal_achievement_firsts where badge in ('daily-debut','daily-seven','daily-perfect','daily-complete')
   )
   select member_id,badge,eligible.earned_at from eligible full join previous using(member_id,badge)
 loop
   if award.earned_at is null then
     delete from public.portal_badges b where (b.member_id,b.badge)=(award.member_id,award.badge);
     delete from public.portal_achievement_firsts b where (b.member_id,b.badge)=(award.member_id,award.badge);
   else
     insert into public.portal_achievement_firsts(member_id,badge,earned_at) values(award.member_id,award.badge,award.earned_at)
       on conflict(member_id,badge) do update set earned_at=excluded.earned_at;
     insert into public.portal_badges(member_id,badge,earned_at) values(award.member_id,award.badge,award.earned_at)
       on conflict(member_id,badge) do update set earned_at=excluded.earned_at;
   end if;
 end loop;
end;
$$;
notify pgrst,'reload schema';
commit;
