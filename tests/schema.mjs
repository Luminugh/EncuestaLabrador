import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import test from "node:test";
import assert from "node:assert/strict";

test("RLS, validación e historial", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      "create role anon; create role authenticated; create role service_role bypassrls;",
    );
    await db.exec(await readFile("supabase/schema.sql", "utf8"));
    for (const role of ["anon", "authenticated"]) {
      await db.exec("set role " + role);
      await assert.rejects(
        db.exec("select * from responses"),
        /permission denied/,
      );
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
        .map((q) => [q.id, q.options?.[0] ?? 5]),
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
    await db.exec(
      `create role anon; create role authenticated; create role service_role bypassrls;
       create schema auth; create table auth.users(id uuid primary key);
       create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
       grant usage on schema auth to authenticated;`,
    );
    await db.exec(await readFile("supabase/schema.sql", "utf8"));
    await db.exec(await readFile("supabase/admin.sql", "utf8"));
    const admin = "11111111-1111-4111-8111-111111111111";
    const other = "22222222-2222-4222-8222-222222222222";
    await db.exec(
      `insert into auth.users values ('${admin}'),('${other}');
       insert into survey_admins values ('${admin}');
       insert into responses(id,survey_id,revision,answers) values (gen_random_uuid(),'visita-v2',1,
         '{"espera_pedido":5,"espera_servicio":5,"amabilidad":5,"sabor":5,"ambiente":5,"pedido":"Lo corrigieron"}');`,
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
