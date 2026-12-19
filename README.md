# Encuesta Labrador

Encuesta pública en español con Next.js, TypeScript y Supabase PostgreSQL. La página carga una encuesta activa y envía cuatro valoraciones (1 a 5, de muy mala a excelente) y un comentario opcional a `POST /api/respuestas`. El quinto texto siempre corresponde al comentario. Las preguntas de ejemplo son una propuesta para una cafetería.

## Desarrollo local

Usa Node.js 24 y npm. Desde la raíz del repositorio ejecuta:

```sh
npm ci
npm run dev -- --port 3245
```

Abre http://localhost:3245. Sin variables de Supabase, solo en desarrollo se usa el ejemplo de app/data.ts y se guarda un JSON por envío en .local/ (ignorado por Git). No uses datos reales en este modo. Los archivos no se sincronizan con Supabase. Una configuración parcial da error. En producción sin configuración la encuesta queda indisponible.

## Supabase

1. En un proyecto nuevo, abre SQL Editor y ejecuta una vez [supabase/schema.sql](supabase/schema.sql). Crea las tablas, las restricciones y la encuesta inicial. Mantén habilitada la Data API para el esquema public.
2. Copia .env.example a .env.local. Define SUPABASE_URL con la URL del proyecto y SUPABASE_SECRET_KEY con la [clave secreta del servidor](https://supabase.com/docs/guides/api/api-keys) (sb_secret_…). Reinicia el servidor. Nunca uses NEXT_PUBLIC_ para esta clave ni la subas a Git.
3. Envía una respuesta de prueba y comprueba en Table Editor que responses contiene una fila con el survey_id esperado. Los usuarios de la página no necesitan cuenta. Solo el personal autorizado con acceso al proyecto debe consultar los resultados.

RLS está activo sin políticas públicas. anon y authenticated carecen de permisos. El servidor usa una clave privilegiada que omite RLS. En estas tablas se otorga a service_role lectura de encuestas, inserción de respuestas y lectura de su id para resolver duplicados. El identificador aleatorio evita duplicados al reintentar el mismo envío, pero no limita la participación por persona. La aplicación no solicita identificadores personales. El texto libre puede contenerlos y la infraestructura puede registrar metadatos. Define la retención y limita solicitudes al endpoint en Vercel antes de distribuir el enlace masivamente.

Para cambiar el cuestionario, conserva el historial creando otra versión con id único. Mantén el orden de los tipos de pregunta y adapta el texto a las opciones de la escala.

```sql
begin;
update public.surveys set active = false where active;
insert into public.surveys (id, active, questions) values
('visita-v2', true, array['¿Cómo fue tu visita?', '¿Cómo fue la atención?',
'¿Cómo fue la presentación?', '¿Cómo fue la experiencia de pago?', '¿Qué podemos mejorar?']);
commit;
```

## Pruebas

- `npm test` ejecuta el esquema en PostgreSQL embebido (PGlite) y prueba los permisos, el rango de puntuación y el cierre de encuesta.
- `npm run e2e` requiere Chrome y el servidor de desarrollo en localhost:3245 **sin variables de Supabase**. Genera capturas temporales, comprueba la validación, el retroceso, la persistencia y los reintentos y elimina su respuesta local.
- `npm run build` verifica TypeScript y genera la aplicación. Con Supabase configurado puedes ejecutar `npm start`.

## Vercel

1. Importa el repositorio EncuestaLabrador en un proyecto independiente. Selecciona Next.js, directorio raíz del repositorio, Node.js 24 y los comandos predeterminados. Usa main como rama de producción tras aprobar el PR.
2. Configura [las variables de entorno de Vercel](https://vercel.com/docs/environment-variables) SUPABASE_URL y SUPABASE_SECRET_KEY para Production. Usa otro proyecto Supabase con el mismo esquema para Preview.
3. Despliega y repite el envío de prueba contra la URL publicada. Verifica la fila en la base correspondiente. Si cambias las variables vuelve a desplegar. Ante un error revisa el entorno, la clave y que exista una encuesta activa.
