import "server-only";
import { createClient } from "@supabase/supabase-js";
import { mkdir, readFile, writeFile } from "node:fs/promises";

import questions from "./questions.json";
import { validQuestions, type Survey, type Answers } from "./model";
const demo: Survey = { id: "visita-v2", revision: 1, questions };

/** Sin Supabase configurado, el entorno de desarrollo trabaja con archivos en .local/. */
export function isDemo() {
  const env = process.env;
  return (
    env.NODE_ENV === "development" &&
    !env.SUPABASE_URL &&
    !env.SUPABASE_SECRET_KEY &&
    !env.SUPABASE_PUBLISHABLE_KEY
  );
}

export async function demoSurvey(): Promise<Survey> {
  try {
    const saved = JSON.parse(await readFile(".local/survey.json", "utf8"));
    if (validQuestions(saved.questions)) return saved;
  } catch {
    /* Aún no se editó la encuesta de demostración. */
  }
  return demo;
}

function database() {
  const { SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } = process.env;
  if (isDemo()) return null;
  if (!url || !key) throw Error("Configuración incompleta");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function survey(): Promise<typeof demo | null> {
  const db = database();
  if (!db) return demoSurvey();
  const { data, error } = await db
    .from("surveys")
    .select("id,revision,questions")
    .eq("active", true)
    .maybeSingle();
  if (error) throw error;
  if (data && !validQuestions(data.questions))
    throw Error("Preguntas inválidas");
  return data;
}

export async function save(row: {
  id: string;
  survey_id: string;
  revision: number;
  answers: Answers;
}) {
  const db = database();
  if (!db) {
    await mkdir(".local", { recursive: true });
    try {
      const stored = {
        ...row,
        created_at: new Date().toISOString(),
        question_snapshot: (await demoSurvey()).questions,
      };
      await writeFile(".local/" + row.id + ".json", JSON.stringify(stored), {
        flag: "wx",
      });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    }
    return;
  }
  const { error } = await db
    .from("responses")
    .upsert(row, { ignoreDuplicates: true });
  if (error) throw error;
}
