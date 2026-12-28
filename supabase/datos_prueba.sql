-- Encuesta Labrador · 180 respuestas INVENTADAS para probar el panel /admin.
-- Ejecutar después de setup.sql, con la encuesta inicial «visita-v2» activa y sin editar
-- (si cambiaste sus preguntas, la validación rechazará estos datos).
-- Se puede volver a ejecutar: reemplaza las respuestas inventadas anteriores.
-- No toca las respuestas reales. Para borrar solo las inventadas:
--   delete from public.responses where id::text like '00000000-0000-4000-8000-%';
begin;

delete from public.responses where id::text like '00000000-0000-4000-8000-%';

with azar as (
 select n,
  random() * 60 as dias,                                 -- repartidas en los últimos 60 días
  (random() + random() + random() - 1.5) * 1.5 as animo, -- humor general de la visita
  random() as r_pedido, random() as r_mejora, random() as r_opcion,
  random() as r_comenta, random() as r_texto
 from generate_series(1, 180) n
), visitas as (
 select *,
  case when r_pedido < 0.80 then 'Sí, a la primera'
       when r_pedido < 0.93 then 'Lo corrigieron'
       else 'Quedó sin resolver' end as pedido,
  case when r_pedido >= 0.93 then -1.4 else 0 end as tropiezo,
  -- El servicio en mesa empeora en las últimas tres semanas.
  case when dias < 21 then -0.6 else 0 end as caida
 from azar
)
insert into public.responses(id, survey_id, revision, created_at, answers)
select
 ('00000000-0000-4000-8000-' || lpad(to_hex(v.n), 12, '0'))::uuid,
 s.id, s.revision, now() - v.dias * interval '1 day',
 jsonb_strip_nulls(jsonb_build_object(
  'espera_pedido',   greatest(1, least(5, round(3.9 + animo + tropiezo + (random() - 0.5) * 1.6)))::int,
  'espera_servicio', greatest(1, least(5, round(3.3 + animo + tropiezo + caida + (random() - 0.5) * 1.6)))::int,
  'amabilidad',      greatest(1, least(5, round(4.7 + animo + tropiezo + (random() - 0.5) * 1.6)))::int,
  'sabor',           greatest(1, least(5, round(4.5 + animo + tropiezo + (random() - 0.5) * 1.6)))::int,
  'ambiente',        greatest(1, least(5, round(4.2 + animo + tropiezo + (random() - 0.5) * 1.6)))::int,
  'pedido', v.pedido,
  -- Jerarquía: solo si la encuesta activa tiene la pregunta «valorado». La comida y la atención tienden a quedar arriba.
  'valorado', (select jsonb_agg(o.value order by random() * (case o.value #>> '{}'
      when 'La comida' then 0.55 when 'La atención' then 0.75 when 'El ambiente' then 1.0 else 1.3 end) + v.n * 0)
    from jsonb_array_elements(s.questions) q, jsonb_array_elements(q->'options') o(value)
    where q->>'id' = 'valorado' and q->>'type' = 'ranking'),
  'mejora', case when r_mejora < 0.62 then (array[
    'Tiempo de espera','Aviso de demora','Temperatura','Relación calidad-precio','Espacio entre mesas',
    'Pedido correcto','Porción','Sabor','Trato','Otro'])[1 + floor(power(r_opcion, 1.8) * 10)::int] end,
  'comentario', case when r_comenta < 0.30 then (array[
    'La espera fue larga, casi veinte minutos para un café.',
    'El café riquísimo, pero la música estaba muy alta.',
    'Me gustaría que avisen cuando hay demora en la cocina.',
    'Todo excelente, la atención muy amable.',
    'La espera para que sirvan el pedido se hizo larga.',
    'Las mesas están muy juntas, cuesta conversar.',
    'El tiramisú increíble. Volveré.',
    'Mucha espera el domingo, faltaba personal.',
    'El capuchino llegó tibio.',
    'Hermoso lugar, la terraza es lo mejor.'])[1 + floor(r_texto * 10)::int] end
 ))
from visitas v
join public.surveys s on s.id = 'visita-v2' and s.active;

commit;

select count(*) as respuestas_inventadas from public.responses
where id::text like '00000000-0000-4000-8000-%';
