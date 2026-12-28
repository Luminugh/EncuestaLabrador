"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { authorized, client, requireAdmin } from "./auth";
import {
  accessCookie,
  accessMaxAge,
  cookieOptions,
  refreshCookie,
  refreshMaxAge,
} from "./session";
import { saveQuestions } from "./store";
import { isDemo } from "../data";
import { validQuestions, type Question } from "../model";

export async function login(form: FormData) {
  if (isDemo()) redirect("/admin");
  let allowed = false;
  try {
    const { data } = await client().auth.signInWithPassword({
      email: String(form.get("email") ?? "").trim(),
      password: String(form.get("password") ?? ""),
    });
    const session = data.session;
    if (session && (await authorized(session.access_token))) {
      const jar = await cookies();
      jar.set(
        accessCookie,
        session.access_token,
        cookieOptions(accessMaxAge(session.expires_in)),
      );
      jar.set(
        refreshCookie,
        session.refresh_token,
        cookieOptions(refreshMaxAge),
      );
      allowed = true;
    }
  } catch {
    /* El formulario muestra un error genérico. */
  }
  redirect(allowed ? "/admin" : "/admin/login?error=1");
}

export async function logout() {
  const jar = await cookies();
  const token = jar.get(accessCookie)?.value;
  const { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: key } = process.env;
  if (token && url && key)
    // Revoca la sesión en Supabase para que el token de renovación deje de servir.
    await fetch(url + "/auth/v1/logout?scope=local", {
      method: "POST",
      headers: { apikey: key, authorization: "Bearer " + token },
      signal: AbortSignal.timeout(5000),
    }).catch(() => {});
  jar.set(accessCookie, "", cookieOptions(0));
  jar.set(refreshCookie, "", cookieOptions(0));
  redirect("/admin/login");
}

export async function updateSurvey(
  id: string,
  revision: number,
  input: Question[],
) {
  const db = await requireAdmin();
  const invalid = {
    error:
      "Revisa los títulos, las opciones y que al menos una pregunta sea obligatoria.",
  };
  if (
    typeof id !== "string" ||
    !Number.isInteger(revision) ||
    !Array.isArray(input) ||
    input.some((q) => !q || typeof q !== "object")
  )
    return invalid;
  // Solo se guardan los campos conocidos, con los textos recortados.
  const questions: Question[] = input.map((q) => ({
    id: q.id,
    type: q.type,
    label: typeof q.label === "string" ? q.label.trim() : q.label,
    required: q.required,
    ...(q.type === "choice" || q.type === "ranking"
      ? {
          options: Array.isArray(q.options)
            ? q.options.map((o) => (typeof o === "string" ? o.trim() : o))
            : q.options,
        }
      : {}),
  }));
  if (
    !validQuestions(questions) ||
    questions.some((q) => q.label.length > 400 || (q.options?.length ?? 0) > 30)
  )
    return invalid;
  const result = await saveQuestions(db, id, revision, questions);
  if ("revision" in result) {
    revalidatePath("/");
    revalidatePath("/admin", "layout");
  }
  return result;
}
