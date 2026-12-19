import "server-only";
import { createClient } from "@supabase/supabase-js";
import { mkdir, writeFile } from "node:fs/promises";

const demo = {
  id: "visita-v1",
  questions: [
    "¿Cómo fue tu experiencia?",
    "¿Cómo fue la atención?",
    "¿Cómo fue la calidad de los productos?",
    "¿Cómo fue el ambiente?",
    "¿Qué podríamos mejorar?",
  ],
};

function database() {
  const { SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } = process.env;
  if (!url && !key && process.env.NODE_ENV === "development") return null;
  if (!url || !key) throw Error("Configuración incompleta");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function survey(): Promise<typeof demo | null> {
  const db = database();
  if (!db) return demo;
  const { data, error } = await db
    .from("surveys")
    .select("id,questions")
    .eq("active", true)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function save(row: {
  id: string;
  survey_id: string;
  ratings: number[];
  comment: string;
}) {
  const db = database();
  if (!db) {
    await mkdir(".local", { recursive: true });
    try {
      await writeFile(".local/" + row.id + ".json", JSON.stringify(row), {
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
