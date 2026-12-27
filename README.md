# Encuesta Labrador

Encuesta pública en español con Next.js, TypeScript y Supabase PostgreSQL. Se muestra una pregunta por paso. La primera pide elegir a quién atendió la mesa; las tres siguientes nombran a esa persona y el resto recorre el servicio, la comida, el local, el precio y las ganas de volver. Son 15 en total. Atrás conserva las respuestas y Enviar opinión las guarda al final. El formulario envía las respuestas a POST /api/respuestas.

## Desarrollo local

Usa Node.js 24 y npm. Desde la raíz del repositorio ejecuta:

```sh
npm ci
npm run dev -- --port 3245
```

Abre http://localhost:3245. Sin variables de Supabase, solo en desarrollo se usa el ejemplo de app/questions.json y se guarda un JSON por envío en .local/ (ignorado por Git). No uses datos reales en este modo. Los archivos no se sincronizan con Supabase. Una configuración parcial da error. En producción sin configuración la encuesta queda indisponible.

## Presentación de entrada

Al abrir la encuesta se ve una postal: el chico y el labrador ante Florencia. La cámara pasa entre los dos y aparece la primera pregunta. Dura 2,4 s. Se salta con Saltar, con un toque o con cualquier tecla. Con la preferencia de movimiento reducido queda la postal quieta y un fundido. Si las imágenes tardan más de 3 s se entra directo a la encuesta. Sin JavaScript no se muestra.

El código está en [app/intro](app/intro) y los tiempos, en settings de boot.ts. Las capas se generan con `npm run intro:assets` a partir de los originales de assets/intro: escribe las versiones AVIF y WebP en public/intro con la huella del contenido en el nombre, y next.config.ts las sirve con caché permanente. El rótulo es un SVG que genera scripts/intro-wordmark.mjs.

## Logo

public/labrador.svg (marfil, para la foto y la barra del panel) y public/labrador-azul.svg (para papel claro) son el logo sin fondo, trazado a partir de assets/logo/labrador.png. Para otro color basta con cambiar su `fill`. [app/brand.css](app/brand.css) lo coloca sobre la foto de Florencia: en escritorio, en el cielo entre el arco y la cúpula; en teléfonos, a la izquierda de la franja.

## Supabase

1. En un proyecto nuevo, abre SQL Editor y ejecuta [supabase/setup.sql](supabase/setup.sql). Es el único script de instalación: crea las tablas, la validación, los permisos del panel y la encuesta inicial, y se puede volver a ejecutar sin perder datos. Si ya instalaste visita-v1, conserva sus datos. Para llenar el panel con 180 respuestas inventadas, ejecuta después [supabase/datos_prueba.sql](supabase/datos_prueba.sql); su cabecera indica cómo borrarlas. Mantén habilitada la Data API para el esquema public.
2. Copia .env.example a .env.local. Define SUPABASE_URL con la URL del proyecto y SUPABASE_SECRET_KEY con la [clave secreta del servidor](https://supabase.com/docs/guides/api/api-keys) (sb_secret_…). Reinicia el servidor. Nunca uses NEXT_PUBLIC_ para esta clave ni la subas a Git.
3. Envía una respuesta de prueba y comprueba en Table Editor que responses contiene una fila con el survey_id esperado. Los usuarios de la página no necesitan cuenta. Solo el personal autorizado con acceso al proyecto debe consultar los resultados.

### Poner las preguntas nuevas en una encuesta que ya funciona

Las preguntas publicadas viven en la base de datos: desplegar el código no las cambia. Para pasar una encuesta en marcha a las de app/questions.json, en este orden:

1. Despliega la versión de la página que las incluye. La versión anterior no entiende la pregunta de mozo y mostraría «Encuesta no disponible».
2. Vuelve a ejecutar [supabase/setup.sql](supabase/setup.sql), que añade la validación de esa pregunta.
3. Ejecuta [supabase/preguntas.sql](supabase/preguntas.sql). Si falta el paso 2 se detiene sin cambiar nada.

Reemplaza todas las preguntas de la encuesta activa y conserva las respuestas recibidas. Quien tenga la encuesta abierta en ese momento verá un aviso para actualizar la página.

RLS está activo sin políticas públicas. anon y authenticated carecen de permisos. El servidor usa una clave privilegiada que omite RLS. En estas tablas se otorga a service_role lectura de encuestas, inserción de respuestas y lectura de su id para resolver duplicados. El identificador aleatorio evita duplicados al reintentar el mismo envío, pero no limita la participación por persona. La aplicación no solicita identificadores personales. El texto libre puede contenerlos y la infraestructura puede registrar metadatos. Define la retención y limita solicitudes al endpoint en Vercel antes de distribuir el enlace masivamente.

## Panel de administración

El panel vive en `/admin` y no está enlazado desde la encuesta pública: solo se llega escribiendo la ruta. Tiene dos secciones.

- **Resultados** (`/admin`): diagnóstico en una frase, cifras clave, evolución en el tiempo, recomendaciones ordenadas por prioridad y el detalle de cada pregunta (reparto de notas, atención por persona, opciones elegidas, jerarquías con el puesto medio de cada opción y comentarios). Se puede filtrar por periodo y por versión de la encuesta.
- **Editar encuesta** (`/admin/editor`): añade, reescribe, reordena (arrastrando o con Subir y Bajar), duplica y elimina preguntas, con vista previa de lo que verá el visitante. Los nombres del personal se añaden o quitan en la pregunta de tipo Mozo, y el botón Insertar el nombre liga a esa persona cualquier pregunta posterior. Los cambios se aplican al pulsar Publicar cambios.

### Activar el acceso

1. Añade a .env.local (y a Vercel) `SUPABASE_PUBLISHABLE_KEY` con la clave publicable del proyecto (sb_publishable_…).
2. En Supabase → Authentication → Users crea el usuario con correo y contraseña. Desactiva el registro público (Authentication → Sign In / Providers → Allow new users to sign up) para que nadie más pueda crear cuentas.
3. Pon ese correo en la última sentencia de supabase/setup.sql y ejecuta el archivo (otra vez, si ya lo habías ejecutado). Eso añade al usuario a survey_admins.

Para retirar el acceso, borra su fila de survey_admins.

### Cómo se protege

El inicio de sesión ocurre en el servidor con Supabase Auth. El token de acceso se guarda en una cookie httpOnly, SameSite=Lax, limitada a `/admin` y marcada Secure en producción; el navegador nunca lo lee desde JavaScript. Cada carga del panel valida el token contra Supabase y comprueba la pertenencia a survey_admins. Las consultas del panel se ejecutan con el token del usuario, de modo que RLS es quien decide qué puede leer o modificar: el panel no usa la clave secreta. [proxy.ts](proxy.ts) renueva la sesión con el token de renovación cuando el de acceso caduca (una hora) y Cerrar sesión la revoca en Supabase. Las rutas `/admin` se sirven sin caché, sin indexación y sin permitir marcos.

### Qué pasa con los resultados al cambiar la encuesta

Cada respuesta guarda una copia de las preguntas que tenía delante. El panel agrupa por identificador y tipo de pregunta, así que:

- Reescribir el texto o reordenar conserva el historial de la pregunta.
- Una pregunta nueva aparece en Resultados al publicarla y entra en las recomendaciones cuando reúne cinco respuestas.
- Una pregunta eliminada, o cuyo tipo cambia, pasa a «Preguntas retiradas» con todas sus respuestas.
- Una opción eliminada sigue contándose, marcada como opción retirada.
- Atención por persona reúne las visitas que atendió cada una y lo que recibió en las preguntas que la nombran, según la versión que respondió cada visita. Quien sale de la lista conserva sus resultados. Con menos de cinco visitas avisa de que son pocas.

Las recomendaciones se calculan con reglas estadísticas sobre las respuestas (medias, reparto de notas, evolución entre la primera y la segunda mitad del periodo, relación entre preguntas y términos repetidos en los comentarios). No se envía ningún dato a servicios externos.

### Probar el panel sin Supabase

En desarrollo y sin variables de Supabase, `/admin` abre sin contraseña con respuestas simuladas y avisa de ello en pantalla. Lo que publiques desde el editor se guarda en .local/survey.json; bórralo para volver al ejemplo.

## Editar las preguntas desde Supabase

Lo habitual es usar el editor del panel. También puedes editar la columna questions de la fila activa en Table Editor. No edites revision: PostgreSQL la incrementa al modificar questions. Los formularios abiertos con otra versión recibirán un error de conflicto.

- id identifica la respuesta. Usa un nombre único de hasta 50 caracteres, con letras minúsculas sin tildes, números y guion bajo. Comienza con una letra y evita constructor.
- label es el texto. required es true para obligatorias y false para opcionales. Mantén entre 1 y 40 preguntas y al menos una obligatoria.
- type admite rating (1–5), choice (selección única con options, mínimo dos textos distintos de hasta 200 caracteres cada uno), ranking (jerarquía: entre tres y ocho options que el visitante toca en orden de preferencia), staff (quién atendió: options son los nombres del personal) o text (hasta 1000 caracteres).
- Las preguntas que van después de una de tipo staff pueden llevar {nombre} en label: «La amabilidad de {nombre}» se lee «La amabilidad de Rosa» si el visitante eligió a Rosa y «La amabilidad de quien te atendió» si no lo sabe. Al cambiar de persona se borran las respuestas que nombraban a la anterior.
- Una pregunta staff con required en false ofrece además «No sé su nombre». Esa respuesta se guarda sin nombre, para no atribuir la nota a nadie.
- Una respuesta de tipo ranking se guarda como la lista completa de sus opciones, de la más a la menos valorada. Cada visitante ve las opciones en un orden distinto y una jerarquía a medias no se envía.
- Los tipos ranking y staff necesitan la validación actual de la base de datos: si instalaste el proyecto antes de que existieran, vuelve a ejecutar supabase/setup.sql **antes** de publicar la primera pregunta de ese tipo; de lo contrario PostgreSQL rechazará las respuestas. Ejecutarlo de nuevo no cambia tus preguntas ni tus datos.
- Conserva una copia del JSON antes de guardar. Una definición inválida puede impedir que la encuesta abra. El ejemplo local de app/questions.json es independiente de Supabase.

Ejemplo para editar solo el enunciado de la primera pregunta desde SQL Editor:

```sql
update public.surveys
set questions = jsonb_set(questions, '{0,label}', to_jsonb('¿Quién atendió tu mesa?'::text))
where id='visita-v2' and active;
```

## Pruebas

- `npm test` ejecuta el esquema en PostgreSQL embebido (PGlite) y prueba los permisos, el rango de puntuación, los nombres del personal, la edición, el historial, el paso de una encuesta en marcha a las preguntas nuevas y las políticas del panel de administración.
- `npm run e2e` requiere Chrome y el servidor de desarrollo en localhost:3245 **sin variables de Supabase**. Recorre la encuesta entera, con nombre y sin él, y comprueba la validación, el teclado, el cambio de persona, la persistencia y los reintentos. Elimina las respuestas locales que crea.
- `npm run e2e:intro` prueba la presentación de entrada contra localhost:3245, o contra la dirección de BASE_URL: el recorrido completo en teléfono y escritorio con 4G emulada, el encuadre en diez tamaños, las formas de saltarla, el movimiento reducido, las imágenes lentas o rotas, la página sin JavaScript y el motor de Safari (WebKit de Playwright, si está instalado). Deja las capturas de los momentos clave en .local/intro/.
- `npm run measure` mide una visita nueva al build de producción: peso por tipo de recurso, FCP, LCP, CLS, cuándo arranca la presentación y cuántos fotogramas presenta. Antes ejecuta `npm run build`, deja corriendo `node tests/supabase-stub.mjs` (un Supabase simulado) y arranca `npx next start -p 3260` con SUPABASE_URL=http://127.0.0.1:3261 y SUPABASE_SECRET_KEY=stub. Son medidas de laboratorio: no sustituyen a un teléfono real.
- `npm run build` verifica TypeScript y genera la aplicación. Con Supabase configurado puedes ejecutar `npm start`.

## Vercel

1. Importa el repositorio EncuestaLabrador en un proyecto independiente. Selecciona Next.js, directorio raíz del repositorio, Node.js 24 y los comandos predeterminados. Usa main como rama de producción tras aprobar el PR.
2. Configura [las variables de entorno de Vercel](https://vercel.com/docs/environment-variables) SUPABASE_URL, SUPABASE_SECRET_KEY y SUPABASE_PUBLISHABLE_KEY para Production. Usa otro proyecto Supabase con el mismo esquema para Preview.
3. Despliega y repite el envío de prueba contra la URL publicada. Verifica la fila en la base correspondiente. Si cambias las variables vuelve a desplegar. Ante un error revisa el entorno, la clave y que exista una encuesta activa.

