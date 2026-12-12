-- Public creator branding; preserve account identity, member content and reward permissions.
begin;
update public.portal_quizzes
set questions = (
 select jsonb_agg(case when question->>'id'='creator'
  then jsonb_set(question,'{explanation}','"Draconia is a cinematic fan project by Beyond Hogwarts."'::jsonb)
  else question end order by position)
 from jsonb_array_elements(questions) with ordinality as item(question,position)
)
where id='draconia-beginnings';

create or replace function public.perk_request(p_id uuid,p_reference text,p_name text,p_note text,p_consent boolean) returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=public.portal_member(); prior public.perk_requests;
begin
 if p_id is null or p_reference is null or length(btrim(p_reference)) not between 3 and 200 or p_name is null or length(p_name)>60 or p_note is null or length(p_note)>300 or p_consent is null or (p_consent and length(btrim(p_name))<1) then raise exception 'Add a valid payment reference and your chosen greeting name.'; end if;
 perform pg_advisory_xact_lock(hashtext(u::text));
 select * into prior from public.perk_requests where member_id=u and (id=p_id or reference=btrim(p_reference)) limit 1 for update;
 if prior.id is not null then
  if prior.status<>'requested' then raise exception 'This request has already been reviewed. Contact the creator for changes.'; end if;
  update public.perk_requests set reference=btrim(p_reference),greeting_name=case when p_consent then btrim(p_name) else '' end,pronunciation=btrim(p_note),public_consent=p_consent,updated_at=now() where id=prior.id;
  return prior.id;
 end if;
 if (select count(*) from public.perk_requests where member_id=u and status='requested')>=3 or (select count(*) from public.perk_requests where member_id=u and created_at>now()-interval '1 day')>=5 then raise exception 'Please wait for the creator to review your existing requests.'; end if;
 insert into public.perk_requests(id,member_id,reference,greeting_name,pronunciation,public_consent) values(p_id,u,btrim(p_reference),case when p_consent then btrim(p_name) else '' end,btrim(p_note),p_consent);
 insert into public.perk_events(request_id,actor,event) values(p_id,u,'requested');
 return p_id;
end;$$;

create or replace function public.perk_withdraw_greeting(p_request uuid) returns void language plpgsql security definer set search_path='' as $$
declare r public.perk_requests;
begin
 select * into r from public.perk_requests where id=p_request and member_id=auth.uid() for update;
 if r.id is null then raise exception 'Request unavailable.'; end if;
 if r.status='delivered' then raise exception 'This greeting is already in a released episode. Contact the creator for changes.'; end if;
 update public.perk_requests set public_consent=false,greeting_name='',pronunciation='',updated_at=now() where id=r.id;
 insert into public.perk_events(request_id,actor,event) values(r.id,auth.uid(),'greeting consent withdrawn; badge eligibility unchanged');
end;$$;

commit;
