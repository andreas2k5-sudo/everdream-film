begin;
create or replace function public.daily_quiz_metrics(p_member uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with rounds as (
    select day,score,questions from public.daily_quiz_rounds
    where member_id=p_member and completed_at is not null
  ), first_answers as (
    select q,min(day) as first_day from rounds,unnest(questions) q group by q
  )
  select jsonb_build_object(
    'daily_quizzes',(select count(*) from rounds),
    'daily_perfect',(select count(*) from rounds where score=5),
    'daily_distinct',count(*),
    'daily_new',count(*) filter(where first_day=(now() at time zone 'UTC')::date)
  ) from first_answers;
$$;
notify pgrst,'reload schema';
commit;
