-- Ejecutar después de schema.sql.
begin;
create table if not exists public.survey_admins (
 user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.survey_admins enable row level security;
revoke all on public.survey_admins from public,anon,authenticated;
grant select on public.survey_admins to authenticated;
drop policy if exists read_own_membership on public.survey_admins;
create policy read_own_membership on public.survey_admins for select to authenticated using (user_id=(select auth.uid()));

grant select on public.surveys,public.responses to authenticated;
grant update(questions) on public.surveys to authenticated;
drop policy if exists admin_read_surveys on public.surveys;
create policy admin_read_surveys on public.surveys for select to authenticated using (exists(select from public.survey_admins));
drop policy if exists admin_edit_active on public.surveys;
create policy admin_edit_active on public.surveys for update to authenticated using (active and exists(select from public.survey_admins)) with check (active and exists(select from public.survey_admins));
drop policy if exists admin_read_responses on public.responses;
create policy admin_read_responses on public.responses for select to authenticated using (exists(select from public.survey_admins));
commit;
