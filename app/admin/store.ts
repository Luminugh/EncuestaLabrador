import "server-only";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import type { SupabaseClient } from "@supabase/supabase-js";
import seed from "../questions.json";
import { demoSurvey } from "../data";
import type { Answers, Question } from "../model";
import { normalize, type Entry } from "./analysis";

export type SurveyRow = {
  id: string;
  active: boolean;
  revision: number;
  questions: Question[];
};
type Db = SupabaseClient | null;

export async function listSurveys(db: Db): Promise<SurveyRow[]> {
  if (!db) return [{ ...(await demoSurvey()), active: true }];
  const { data, error } = await db
    .from("surveys")
    .select("id,active,questions,revision")
    .order("id");
  if (error) throw error;
  return data as SurveyRow[];
}

export async function listResponses(
  db: Db,
  survey: SurveyRow,
  days: number,
): Promise<Entry[]> {
  const until = new Date();
  const since = days ? new Date(+until - days * 86400000).toISOString() : null;
  if (!db) {
    const all = [...sample(), ...(await localResponses())];
    return all.filter(
      (r) => r.survey_id === survey.id && (!since || r.created_at >= since),
    );
  }
  const all: Entry[] = [];
  for (let offset = 0; ; offset += 500) {
    let query = db
      .from("responses")
      .select("*")
      .eq("survey_id", survey.id)
      .lte("created_at", until.toISOString())
      .order("created_at", { ascending: false })
      .order("id")
      .range(offset, offset + 499);
    if (since) query = query.gte("created_at", since);
    const { data, error } = await query;
    if (error) throw error;
    // Las encuestas antiguas guardaban solo los títulos como texto.
    const legacy = survey.questions as unknown as string[];
    all.push(...data.map((row) => normalize(row as Entry, legacy)));
    if (data.length < 500) break;
  }
  return all;
}

/** Guarda las preguntas solo si nadie publicó otra revisión entretanto. */
export async function saveQuestions(
  db: Db,
  id: string,
  revision: number,
  questions: Question[],
): Promise<{ revision: number } | { error: string }> {
  const conflict =
    "Otra persona publicó cambios mientras editabas. Recarga la página para ver la versión vigente.";
  if (!db) {
    const current = await demoSurvey();
    if (current.id !== id || current.revision !== revision)
      return { error: conflict };
    const next = { id, revision: revision + 1, questions };
    await mkdir(".local", { recursive: true });
    await writeFile(".local/survey.json", JSON.stringify(next));
    return { revision: next.revision };
  }
  const { data, error } = await db
    .from("surveys")
    .update({ questions })
    .eq("id", id)
    .eq("active", true)
    .eq("revision", revision)
    .select("revision")
    .maybeSingle();
  if (error)
    return {
      error: "No se pudieron publicar los cambios. Inténtalo de nuevo.",
    };
  if (!data) return { error: conflict };
  return { revision: Number(data.revision) };
}

async function localResponses(): Promise<Entry[]> {
  try {
    const files = (await readdir(".local")).filter(
      (f) => f.endsWith(".json") && f !== "survey.json",
    );
    const rows = await Promise.all(
      files.map(async (f) => JSON.parse(await readFile(".local/" + f, "utf8"))),
    );
    return rows.filter((r) => r.question_snapshot && r.created_at);
  } catch {
    return [];
  }
}

/** Respuestas de ejemplo, deterministas, para revisar el panel sin Supabase. */
function sample(): Entry[] {
  const stream = (state: number) => () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const random = stream(20260419);
  // Las jerarquías usan su propia serie para no alterar el resto del ejemplo.
  const draw = stream(20261221);
  const byId = (id: string) => seed.find((q) => q.id === id)!;
  // Cuanto menor el peso, más arriba suele quedar la opción.
  const pull: Record<string, number> = {
    "La comida": 0.55,
    "La atención": 0.75,
    "El ambiente": 1,
    "La decoración": 1.3,
  };
  const base: Record<string, number> = {
    espera_pedido: 3.9,
    espera_servicio: 3.3,
    amabilidad: 4.7,
    sabor: 4.5,
    ambiente: 4.2,
  };
  const notes = [
    "La espera fue larga, casi veinte minutos para un café.",
    "El café riquísimo, pero la música estaba muy alta.",
    "Me gustaría que avisen cuando hay demora en la cocina.",
    "Todo excelente, la atención muy amable.",
    "La espera para que sirvan el pedido se hizo larga.",
    "Las mesas están muy juntas, cuesta conversar.",
    "El tiramisú increíble. Volveré.",
    "Mucha espera el domingo, faltaba personal.",
    "El capuchino llegó tibio.",
    "Hermoso lugar, la terraza es lo mejor.",
  ];
  const pick = <T>(items: T[], weights: number[]) => {
    let r = random() * weights.reduce((s, w) => s + w, 0);
    for (let i = 0; i < items.length; i++)
      if ((r -= weights[i]) <= 0) return items[i];
    return items[items.length - 1];
  };
  const now = Date.now();
  const rows: Entry[] = [];
  for (let i = 0; i < 164; i++) {
    const age = random() * 60;
    const mood = (random() + random() + random() - 1.5) * 1.5;
    // El servicio se resiente en las últimas tres semanas.
    const drift = age < 21 ? -0.6 : 0;
    const order = pick(byId("pedido").options!, [80, 13, 7]);
    const penalty = order === "Quedó sin resolver" ? -1.4 : 0;
    const answers: Answers = {
      pedido: order,
      valorado: byId("valorado")
        .options!.map((o) => [o, draw() * (pull[o] ?? 1)] as const)
        .sort((a, b) => a[1] - b[1])
        .map(([o]) => o),
    };
    for (const [id, value] of Object.entries(base)) {
      const shift = id === "espera_servicio" ? drift : 0;
      const score = value + mood + penalty + shift + (random() - 0.5) * 1.6;
      answers[id] = Math.min(5, Math.max(1, Math.round(score)));
    }
    if (random() < 0.62)
      answers.mejora = pick(
        byId("mejora").options!,
        [30, 14, 4, 8, 5, 9, 6, 10, 9, 5],
      );
    if (random() < 0.3)
      answers.comentario = notes[Math.floor(random() * notes.length)];
    rows.push({
      survey_id: "visita-v2",
      revision: 1,
      created_at: new Date(now - age * 86400000).toISOString(),
      answers,
      question_snapshot: seed,
    });
  }
  return rows;
}
