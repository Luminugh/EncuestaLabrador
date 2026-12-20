import { NextResponse, type NextRequest } from "next/server";
import {
  accessCookie,
  accessMaxAge,
  cookieOptions,
  refreshCookie,
  refreshMaxAge,
} from "./app/admin/session";

// Renueva la sesión del panel cuando el token de acceso ya caducó.
export async function proxy(request: NextRequest) {
  const refresh = request.cookies.get(refreshCookie)?.value;
  if (request.cookies.has(accessCookie) || !refresh) return NextResponse.next();
  const { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: key } = process.env;
  if (!url || !key) return NextResponse.next();
  try {
    const res = await fetch(url + "/auth/v1/token?grant_type=refresh_token", {
      method: "POST",
      headers: { apikey: key, "content-type": "application/json" },
      body: JSON.stringify({ refresh_token: refresh }),
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      // Solo un rechazo explícito invalida la sesión; un fallo temporal no.
      const response = NextResponse.next();
      if (res.status >= 400 && res.status < 500)
        response.cookies.set(refreshCookie, "", cookieOptions(0));
      return response;
    }
    const session = await res.json();
    if (
      typeof session.access_token !== "string" ||
      typeof session.refresh_token !== "string"
    )
      return NextResponse.next();
    request.cookies.set(accessCookie, session.access_token);
    const response = NextResponse.next({
      request: { headers: request.headers },
    });
    response.cookies.set(
      accessCookie,
      session.access_token,
      cookieOptions(accessMaxAge(Number(session.expires_in) || 3600)),
    );
    response.cookies.set(
      refreshCookie,
      session.refresh_token,
      cookieOptions(refreshMaxAge),
    );
    return response;
  } catch {
    return NextResponse.next();
  }
}

export const config = { matcher: ["/admin/:path*"] };
