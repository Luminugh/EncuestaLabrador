import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import test from "node:test";
import assert from "node:assert/strict";
const roles = `create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth; create table auth.users(id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  grant usage on schema auth to authenticated;`;

test("RLS, validación e historial", async () => {
  const db = new PGlite();
  try {
    await db.exec(roles);
    await db.exec(await readFile("supabase/setup.sql", "utf8"));
    // Volver a ejecutarlo no debe fallar ni duplicar nada.
    await db.exec(await readFile("supabase/setup.sql", "utf8"));
    for (const role of ["anon", "authenticated"]) {
      await db.exec("set role " + role);
      // Sin sesión no hay acceso; con sesión pero sin ser administrador, RLS no devuelve filas.
      if (role === "anon")
        await assert.rejects(
          db.exec("select * from responses"),
          /permission denied/,
        );
      else
        assert.equal((await db.query("select * from surveys")).rows.length, 0);
      await assert.rejects(
        db.exec("insert into responses default values"),
        /permission denied/,
      );
      await db.exec("reset role");
    }
    const questions = JSON.parse(await readFile("app/questions.json", "utf8"));
    const answers = Object.fromEntries(
      questions
        .filter((q) => q.required)
        .map((q) => [
          q.id,
          q.type === "ranking" ? q.options : (q.options?.[0] ?? 5),
        ]),
    );
    await db.exec("set role service_role");
    const insert = (change = {}, revision = 1) =>
      db.query(
        "insert into responses(id,survey_id,revision,answers) values(gen_random_uuid(),'visita-v2',$1,$2) on conflict(id) do nothing",
        [revision, JSON.stringify({ ...answers, ...change })],
      );
    await insert();
    await assert.rejects(insert({ ambiente: 0 }), /inválida/);
    await assert.rejects(insert({ pedido: "error" }), /inválida/);
    await assert.rejects(insert({ pedido: undefined }), /inválida/);
    // Jerarquía: vale cualquier orden completo; no vale repetir, omitir ni inventar opciones.
    const ranked = questions.find((q) => q.type === "ranking").options;
    await insert({ valorado: [...ranked].reverse() });
    for (const bad of [
      ranked.slice(1),
      [ranked[0], ...ranked.slice(0, -1)],
      [...ranked.slice(1), "Otra cosa"],
      [...ranked, ranked[0]],
      ranked[0],
      ranked.map((_, i) => i),
      undefined,
    ])
      await assert.rejects(insert({ valorado: bad }), /inválida/);
    await db.exec(
      `reset role;update surveys set questions=jsonb_set(questions,'{0,label}','"Otra pregunta"');set role service_role`,
    );
    await assert.rejects(insert(), /modificada/);
    await insert({ comentario: "Gracias" }, 2);
    await db.exec("reset role");
    assert.deepEqual(
      (
        await db.query(
          "select question_snapshot from responses where revision=1",
        )
      ).rows[0].question_snapshot,
      questions,
    );
  } finally {
    await db.close();
  }
});

test("Panel: solo los administradores leen y editan", async () => {
  const db = new PGlite();
  try {
    await db.exec(roles);
    await db.exec(await readFile("supabase/setup.sql", "utf8"));
    const admin = "11111111-1111-4111-8111-111111111111";
    const other = "22222222-2222-4222-8222-222222222222";
    await db.exec(
      `insert into auth.users(id) values ('${admin}'),('${other}');
       insert into survey_admins values ('${admin}');
       insert into responses(id,survey_id,revision,answers) values (gen_random_uuid(),'visita-v2',1,
         '{"espera_pedido":5,"espera_servicio":5,"amabilidad":5,"sabor":5,"ambiente":5,"pedido":"Lo corrigieron","valorado":["La comida","La atención","El ambiente","La decoración"]}');`,
    );
    const as = (uid) =>
      db.exec(`reset role; set test.uid='${uid}'; set role authenticated`);
    const count = async (table) =>
      (await db.query("select count(*)::int n from " + table)).rows[0].n;
    const rename = `update surveys set questions=jsonb_set(questions,'{0,label}','"Nueva"') returning revision`;

    await as(other);
    assert.equal(await count("surveys"), 0);
    assert.equal(await count("responses"), 0);
    assert.equal(await count("survey_admins"), 0);
    assert.equal((await db.query(rename)).rows.length, 0);

    await as(admin);
    assert.equal(await count("surveys"), 1);
    assert.equal(await count("responses"), 1);
    assert.equal((await db.query(rename)).rows[0].revision, 2);
    await assert.rejects(
      db.exec("update surveys set active=false"),
      /permission denied/,
    );
    await assert.rejects(db.exec("delete from responses"), /permission denied/);
    await assert.rejects(
      db.exec(`insert into survey_admins values ('${other}')`),
      /permission denied/,
    );
    await db.exec("reset role");
  } finally {
    await db.close();
  }
});

test("Datos de prueba: se cargan, se pueden recargar y respetan la validación", async () => {
  const db = new PGlite();
  try {
    await db.exec(roles);
    await db.exec(await readFile("supabase/setup.sql", "utf8"));
    const seed = await readFile("supabase/datos_prueba.sql", "utf8");
    await db.exec(seed);
    await db.exec(seed);
    const { rows } = await db.query(
      "select count(*)::int n, count(question_snapshot)::int snap, count(answers->>'comentario')::int notes, count(*) filter (where jsonb_array_length(answers->'valorado')=4)::int ranked, count(distinct answers->'valorado')::int orders from responses",
    );
    assert.equal(rows[0].n, 180);
    assert.equal(rows[0].ranked, 180);
    assert(rows[0].orders > 5);
    assert.equal(rows[0].snap, 180);
    assert(rows[0].notes > 20 && rows[0].notes < 100);
  } finally {
    await db.close();
  }
});
