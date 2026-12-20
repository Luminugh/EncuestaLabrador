import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { accessCookie } from "./session";
import { isDemo } from "../data";

export function client(token?: string) {
  const url = process.env.SUPABASE_URL,
    key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw Error("Falta configurar Supabase Auth");
  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    ...(token ? { accessToken: async () => token } : {}),
  });
}

/** Valida el token contra Supabase Auth y comprueba que el usuario sea administrador. */
export async function authorized(token: string) {
  const { data, error } = await client().auth.getUser(token);
  if (error || !data.user) return null;
  const db = client(token);
  const membership = await db
    .from("survey_admins")
    .select("user_id")
    .eq("user_id", data.user.id)
    .maybeSingle();
  return membership.data ? db : null;
}

/** Devuelve el cliente con la sesión del administrador, o null en modo demostración local. */
export async function requireAdmin(): Promise<SupabaseClient | null> {
  if (isDemo()) return null;
  const token = (await cookies()).get(accessCookie)?.value;
  const db = token ? await authorized(token) : null;
  if (!db) redirect("/admin/login");
  return db;
}
