begin;
create table public.daily_quiz_rounds (
  member_id uuid not null references public.forum_profiles(id) on delete cascade,
  day date not null,
  questions integer[] not null check (cardinality(questions) = 5),
  answers integer[] check (cardinality(answers) = 5),
  score integer check (score between 0 and 5),
  completed_at timestamptz,
  primary key (member_id, day),
  check ((answers is null and score is null and completed_at is null)
      or (answers is not null and score is not null and completed_at is not null))
);
alter table public.daily_quiz_rounds enable row level security;
revoke all on public.daily_quiz_rounds from public, anon, authenticated;

create function public.daily_quiz_metrics(p_member uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with rounds as (
    select score, questions from public.daily_quiz_rounds
    where member_id = p_member and completed_at is not null
  )
  select jsonb_build_object(
    'daily_quizzes', (select count(*) from rounds),
    'daily_perfect', (select count(*) from rounds where score = 5),
    'daily_distinct', (select count(distinct q) from rounds, unnest(questions) q)
  );
$$;

create function public.daily_quiz_draw() returns jsonb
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
    -- prefer any issued-but-unanswered questions so an abandoned day can be recovered.
    with history as (
      select q as id, bool_or(r.completed_at is not null) as answered
      from public.daily_quiz_rounds r, unnest(r.questions) q
      where r.member_id = member group by q
    ),
    bank as (
      select n as id, h.id is null as unseen, coalesce(h.answered, false) as answered
      from generate_series(1,500) n left join history h on h.id = n
    ),
    fresh as (
      select id from bank order by unseen desc, answered asc, random() limit 3
    ),
    remaining as (
      select id from bank where id not in (select id from fresh)
      order by (not unseen and not answered) desc, random() limit 2
    )
    select array_agg(id order by random()) into picked
    from (select id from fresh union all select id from remaining) five;

    insert into public.daily_quiz_rounds(member_id, day, questions)
      values (member, today, picked) returning * into current_round;
  end if;
  return to_jsonb(current_round) || jsonb_build_object('progress', public.daily_quiz_metrics(member));
end;
$$;

-- Only the Pages Function can grade. Bind the write to the authenticated draw
-- and its day, so a retry after midnight cannot grade a different round.
create function public.daily_quiz_finish(
  p_member uuid, p_day date, p_questions integer[], p_answers integer[], p_score integer
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  current_round public.daily_quiz_rounds;
begin
  perform pg_advisory_xact_lock(hashtextextended('daily-quiz:' || p_member::text, 0));
  select * into strict current_round from public.daily_quiz_rounds
    where member_id = p_member and day = p_day for update;
  if p_day is distinct from (now() at time zone 'UTC')::date
    or p_questions is distinct from current_round.questions
    or exists(select 1 from public.forum_members where id=p_member and banned)
  then raise exception 'Round unavailable'; end if;

  if current_round.completed_at is null then
    if cardinality(p_answers) is distinct from 5 or p_score is null or p_score not between 0 and 5
      or exists(select 1 from unnest(p_answers) a where a is null or a not between 0 and 3)
    then raise exception 'Invalid answers'; end if;
    update public.daily_quiz_rounds set answers=p_answers, score=p_score, completed_at=now()
      where member_id=p_member and day=p_day returning * into current_round;
    perform public.portal_sync_achievements(p_member);
  end if;
  return to_jsonb(current_round) || jsonb_build_object('progress', public.daily_quiz_metrics(p_member));
end;
$$;
revoke all on function public.daily_quiz_draw(), public.daily_quiz_metrics(uuid),
  public.daily_quiz_finish(uuid,date,integer[],integer[],integer) from public, anon, authenticated;
grant execute on function public.daily_quiz_draw() to authenticated;
grant execute on function public.daily_quiz_finish(uuid,date,integer[],integer[],integer) to service_role;
notify pgrst,'reload schema';
commit;
