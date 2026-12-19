begin;
create table public.surveys (
  id text primary key,
  active boolean not null default false,
  questions text[] not null check (array_ndims(questions)=1 and cardinality(questions)=5
    and array_position(questions,null) is null and not ('' = any(questions)))
);
create unique index one_active on public.surveys(active) where active;

create table public.responses (
  id uuid primary key,
  survey_id text not null references public.surveys,
  ratings smallint[] not null check (array_ndims(ratings)=1 and cardinality(ratings)=4
    and array_position(ratings,null) is null and 1 <= all(ratings) and 5 >= all(ratings)),
  comment text not null check (char_length(comment)<=1000),
  created_at timestamptz not null default now()
);

alter table public.surveys enable row level security;
alter table public.responses enable row level security;
-- Sin políticas públicas: solo el servidor accede mediante service_role.
revoke all on public.surveys, public.responses from public, anon, authenticated, service_role;
grant select on public.surveys to service_role;
grant select (id), insert on public.responses to service_role;

create function public.require_active() returns trigger language plpgsql
set search_path = '' as $$
begin
  perform 1 from public.surveys where id = new.survey_id and active;
  if not found then raise exception 'Encuesta cerrada'; end if;
  return new;
end $$;
create trigger check_active before insert on public.responses
for each row execute function public.require_active();

insert into public.surveys values ('visita-v1',true,array[
  '¿Cómo fue tu experiencia?', '¿Cómo fue la atención?', '¿Cómo fue la calidad de los productos?',
  '¿Cómo fue el ambiente?', '¿Qué podríamos mejorar?'
]);
commit;

