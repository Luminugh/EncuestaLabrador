import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import test from "node:test";
import assert from "node:assert/strict";

test("RLS, encuesta activa y restricciones", async () => {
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
    await db.exec("set role service_role");
    const insert = (ratings) =>
      db.exec(
        `insert into responses(id,survey_id,ratings,comment) values(gen_random_uuid(),'visita-v1','{${ratings}}','') on conflict(id) do nothing`,
      );
    await insert("1,2,3,5");
    await assert.rejects(insert("0,2,3,5"), /check constraint/);
    await db.exec(
      "reset role;update surveys set active=false;set role service_role",
    );
    await assert.rejects(insert("1,2,3,4"), /cerrada/);
  } finally {
    await db.close();
  }
});
