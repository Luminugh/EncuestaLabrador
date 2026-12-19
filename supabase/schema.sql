-- Instalación nueva o actualización de visita-v1. Ejecutar una vez.
begin;
create table if not exists public.surveys (
 id text primary key, active boolean not null default false, questions jsonb not null
);
create unique index if not exists one_active on public.surveys(active) where active;
create table if not exists public.responses (
 id uuid primary key, survey_id text not null references public.surveys,
 created_at timestamptz not null default now()
);

do $$
begin
 if exists (select from information_schema.columns where table_schema='public' and table_name='surveys' and column_name='questions' and data_type='ARRAY') then
   alter table public.surveys drop constraint surveys_questions_check;
   alter table public.surveys alter column questions type jsonb using to_jsonb(questions);
   alter table public.responses alter column ratings drop not null, alter column comment drop not null;
   update public.surveys set active=false;
 end if;
end $$;
alter table public.surveys add revision integer not null default 1;
alter table public.responses add revision integer, add answers jsonb, add question_snapshot jsonb;

alter table public.surveys enable row level security;
alter table public.responses enable row level security;
revoke all on public.surveys, public.responses from public, anon, authenticated, service_role;
grant select on public.surveys to service_role;
grant select (id), insert on public.responses to service_role;

create function public.version_questions() returns trigger language plpgsql set search_path='' as $$
begin
 new.revision := old.revision + (new.questions is distinct from old.questions)::int;
 return new;
end $$;
create trigger bump_revision before update on public.surveys for each row execute function public.version_questions();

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
     when 'text' then jsonb_typeof(v)='string' and length(v#>>'{}')<=1000 and (q->>'required'='false' or trim(v#>>'{}')<>'')
     else false end,false) then raise exception 'Respuesta inválida'; end if;
 end loop;
 return new;
end $$;
drop trigger if exists check_active on public.responses;
create trigger check_active before insert on public.responses for each row execute function public.require_active();

insert into public.surveys(id,active,questions) values ('visita-v2',true,$json$
[
  {"id":"espera_pedido","type":"rating","label":"La espera hasta que tomamos tu pedido","required":true},
  {"id":"espera_servicio","type":"rating","label":"La espera desde que pediste hasta que te servimos","required":true},
  {"id":"amabilidad","type":"rating","label":"La amabilidad de nuestro equipo","required":true},
  {"id":"sabor","type":"rating","label":"El sabor de lo que probaste","required":true},
  {"id":"ambiente","type":"rating","label":"El ambiente de Labrador","required":true},
  {"id":"pedido","type":"choice","label":"¿Tu pedido llegó tal como lo pediste?","required":true,"options":["Sí, a la primera","Lo corrigieron","Quedó sin resolver"]},
  {"id":"mejora","type":"choice","label":"¿Qué te gustaría que mejoráramos primero?","required":false,"options":["Tiempo de espera","Aviso de demora","Trato","Pedido correcto","Sabor","Temperatura","Porción","Relación calidad-precio","Espacio entre mesas","Otro"]},
  {"id":"comentario","type":"text","label":"Si pudiéramos cambiar una sola cosa para tu próxima visita, ¿cuál sería?","required":false}
]
$json$);
commit;
