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
