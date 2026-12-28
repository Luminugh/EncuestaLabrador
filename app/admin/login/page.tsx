import { redirect } from "next/navigation";
import { login } from "../actions";
import { Olive } from "../shell";
import { isDemo } from "../../data";
import Password from "./password";

export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  if (isDemo()) redirect("/admin");
  const failed = !!(await searchParams).error;
  return (
    <main className="entry">
      <div className="login-card">
        <img
          src="/labrador-azul.svg"
          width="116"
          height="116"
          alt="Labrador Caffè"
        />
        <p className="eyebrow">Administración</p>
        <h1>
          Iniciar <em>sesión</em>
        </h1>
        <form action={login}>
          <label htmlFor="email">Correo electrónico</label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="username"
            spellCheck={false}
            enterKeyHint="next"
            aria-describedby={failed ? "login-error" : undefined}
            required
          />
          <label htmlFor="current-password">Contraseña</label>
          <Password />
          {failed && (
            <p id="login-error" role="alert">
              No se pudo iniciar sesión. Comprueba el correo, la contraseña y
              que tu cuenta tenga permiso de administración.
            </p>
          )}
          <button className="primary">Iniciar sesión</button>
        </form>
        <Olive />
      </div>
    </main>
  );
}
