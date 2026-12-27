-- Encuesta Labrador · pone las preguntas de app/questions.json en una encuesta que ya funciona.
-- Orden: 1) publica en Vercel la versión de la página que incluye este archivo,
--        2) vuelve a ejecutar supabase/setup.sql, 3) ejecuta este archivo.
-- Reemplaza todas las preguntas de la encuesta activa, también las que hayas editado en el panel.
-- Las respuestas recibidas se conservan: las de preguntas que ya no están pasan a
-- «Preguntas retiradas» en Resultados. Se puede volver a ejecutar.
begin;

do $$
begin
 -- Sin la validación actual, la base rechazaría todas las respuestas nuevas.
 if position('''staff''' in pg_get_functiondef('public.require_active()'::regprocedure)) = 0 then
   raise exception 'Vuelve a ejecutar antes supabase/setup.sql: esta base todavía no admite la pregunta de mozo';
 end if;
end $$;

update public.surveys set questions = $json$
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
where active;

commit;

select id, revision, jsonb_array_length(questions) as preguntas from public.surveys where active;
