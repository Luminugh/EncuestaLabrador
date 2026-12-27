-- Encuesta Labrador · instalación completa de la base de datos.
-- Ejecutar en Supabase → SQL Editor. Se puede volver a ejecutar sin perder datos.
-- Crea: encuestas, respuestas, validación, historial de versiones y permisos del panel /admin.
-- Único dato a cambiar: el correo del administrador, al final del archivo.
begin;

-- 1. Tablas -----------------------------------------------------------------
create table if not exists public.surveys (
 id text primary key,
 active boolean not null default false,
 questions jsonb not null
);
create unique index if not exists one_active on public.surveys(active) where active;

create table if not exists public.responses (
 id uuid primary key,
 survey_id text not null references public.surveys,
 created_at timestamptz not null default now()
);

-- Actualización desde la primera versión (visita-v1), que guardaba solo títulos y notas.
do $$
begin
 if exists (select from information_schema.columns where table_schema='public' and table_name='surveys' and column_name='questions' and data_type='ARRAY') then
   alter table public.surveys drop constraint if exists surveys_questions_check;
   alter table public.surveys alter column questions type jsonb using to_jsonb(questions);
   alter table public.responses alter column ratings drop not null, alter column comment drop not null;
   update public.surveys set active=false;
 end if;
end $$;

alter table public.surveys add column if not exists revision integer not null default 1;
alter table public.responses
 add column if not exists revision integer,
 add column if not exists answers jsonb,
 add column if not exists question_snapshot jsonb;
create index if not exists responses_by_survey on public.responses(survey_id, created_at desc);

create table if not exists public.survey_admins (
 user_id uuid primary key references auth.users(id) on delete cascade
);

-- 2. Versiones: cada cambio de preguntas incrementa la revisión ---------------
create or replace function public.version_questions() returns trigger language plpgsql set search_path='' as $$
begin
 new.revision := old.revision + (new.questions is distinct from old.questions)::int;
 return new;
end $$;
drop trigger if exists bump_revision on public.surveys;
create trigger bump_revision before update on public.surveys for each row execute function public.version_questions();

-- 3. Validación: cada respuesta se comprueba y guarda copia de sus preguntas --
create or replace function public.require_active() returns trigger language plpgsql set search_path='' as $$
declare q jsonb; v jsonb;
begin
 select questions into new.question_snapshot from public.surveys
 where id=new.survey_id and active and revision=new.revision;
 if not found then raise exception 'Encuesta cerrada o modificada'; end if;
 if jsonb_typeof(new.answers) is distinct from 'object' then raise exception 'Formato incorrecto'; end if;
 if exists(select from jsonb_object_keys(new.answers) k where not exists
   (select from jsonb_array_elements(new.question_snapshot) item where item->>'id'=k))
 then raise exception 'Pregunta desconocida'; end if;
 for q in select * from jsonb_array_elements(new.question_snapshot) loop
   v := new.answers -> (q->>'id');
   if v is null and q->>'required'='false' then continue; end if;
   if v is null or not coalesce(case q->>'type'
     when 'rating' then v in ('1','2','3','4','5')
     when 'choice' then jsonb_typeof(v)='string' and (q->'options') @> jsonb_build_array(v)
     -- Personal: uno de los nombres de la lista.
     when 'staff' then jsonb_typeof(v)='string' and (q->'options') @> jsonb_build_array(v)
     -- Jerarquía: todas las opciones, una vez cada una, en el orden elegido.
     when 'ranking' then case when jsonb_typeof(v)='array' then
       jsonb_array_length(v)=jsonb_array_length(q->'options') and (q->'options') @> v and v @> (q->'options')
       else false end
     when 'text' then jsonb_typeof(v)='string' and length(v#>>'{}')<=1000 and (q->>'required'='false' or trim(v#>>'{}')<>'')
     else false end,false) then raise exception 'Respuesta inválida'; end if;
 end loop;
 return new;
end $$;
drop trigger if exists check_active on public.responses;
create trigger check_active before insert on public.responses for each row execute function public.require_active();

-- 4. Permisos ----------------------------------------------------------------
alter table public.surveys enable row level security;
alter table public.responses enable row level security;
alter table public.survey_admins enable row level security;
revoke all on public.surveys, public.responses, public.survey_admins from public, anon, authenticated, service_role;

-- Encuesta pública: el servidor (clave secreta) lee la encuesta e inserta respuestas.
grant select on public.surveys to service_role;
grant select (id), insert on public.responses to service_role;

-- Panel: solo los usuarios listados en survey_admins leen resultados y editan preguntas.
grant select on public.survey_admins, public.surveys, public.responses to authenticated;
grant update (questions) on public.surveys to authenticated;

drop policy if exists read_own_membership on public.survey_admins;
create policy read_own_membership on public.survey_admins for select to authenticated
 using (user_id = (select auth.uid()));
drop policy if exists admin_read_surveys on public.surveys;
create policy admin_read_surveys on public.surveys for select to authenticated
 using (exists (select from public.survey_admins));
drop policy if exists admin_edit_active on public.surveys;
create policy admin_edit_active on public.surveys for update to authenticated
 using (active and exists (select from public.survey_admins))
 with check (active and exists (select from public.survey_admins));
drop policy if exists admin_read_responses on public.responses;
create policy admin_read_responses on public.responses for select to authenticated
 using (exists (select from public.survey_admins));

-- 5. Encuesta inicial ----------------------------------------------------------
-- Solo para una instalación nueva: si la encuesta ya existe no se toca. Para poner
-- estas preguntas en una que ya funciona, ejecuta después supabase/preguntas.sql.
insert into public.surveys(id, active, questions)
select 'visita-v2', not exists (select from public.surveys where active), $json$
[
  {"id":"mozo","type":"staff","label":"¿Quién te atendió hoy?","required":false,"options":["Gianpiere","Walter","Jota","José","Marco","Rosa"]},
  {"id":"amabilidad","type":"rating","label":"La amabilidad de {nombre}","required":true},
  {"id":"espera_pedido","type":"rating","label":"La rapidez de {nombre} al tomar tu pedido","required":true},
  {"id":"pendiente","type":"choice","label":"¿Estuvo {nombre} pendiente de tu mesa?","required":true,"options":["Sí, todo el tiempo","Solo a ratos","Tuve que llamar varias veces"]},
  {"id":"espera_servicio","type":"rating","label":"La espera desde que pediste hasta que te servimos","required":true},
  {"id":"pedido","type":"choice","label":"¿Tu pedido llegó tal como lo pediste?","required":true,"options":["Sí, a la primera","Lo corrigieron","Quedó sin resolver"]},
  {"id":"sabor","type":"rating","label":"El sabor de lo que probaste","required":true},
  {"id":"temperatura","type":"rating","label":"La temperatura de lo que te servimos","required":true},
  {"id":"carta","type":"rating","label":"La variedad de la carta","required":true},
  {"id":"ambiente","type":"rating","label":"El ambiente: música, luz y comodidad","required":true},
  {"id":"limpieza","type":"rating","label":"La limpieza del local","required":true},
  {"id":"precio","type":"rating","label":"Lo que recibiste por lo que pagaste","required":true},
  {"id":"valorado","type":"ranking","label":"¿Qué fue lo que más valoraste en Labrador?","required":true,"options":["La decoración","El ambiente","La comida","La atención"]},
  {"id":"volver","type":"choice","label":"¿Volverías a Labrador?","required":true,"options":["Sí, seguro","Tal vez","No por ahora"]},
  {"id":"comentario","type":"text","label":"Si pudiéramos cambiar una sola cosa para tu próxima visita, ¿cuál sería?","required":false}
]
$json$::jsonb
on conflict (id) do nothing;

-- 6. Administrador del panel ---------------------------------------------------
-- Crea antes el usuario en Authentication → Users y pon aquí su correo.
-- Si el correo aún no existe no ocurre nada: vuelve a ejecutar el archivo después de crearlo.
insert into public.survey_admins(user_id)
select id from auth.users where email = 'admin@labrador.test'
on conflict do nothing;

commit;
