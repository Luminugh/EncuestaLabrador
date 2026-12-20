// Constantes compartidas entre el proxy y el panel. Sin dependencias.
export const accessCookie = "encuesta-admin";
export const refreshCookie = "encuesta-admin-r";
export const refreshMaxAge = 60 * 60 * 24 * 7;

export function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/admin",
    maxAge,
  };
}
// El token de acceso se retira un minuto antes de caducar para renovarlo a tiempo.
export const accessMaxAge = (expiresIn: number) =>
  Math.max(60, Math.floor(expiresIn) - 60);
