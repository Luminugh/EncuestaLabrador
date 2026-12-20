import Link from "next/link";
import { logout } from "./actions";
import { isDemo } from "../data";

export function Olive() {
  return (
    <svg aria-hidden="true" className="olive" viewBox="0 0 124 64">
      <path d="M9 57Q59 46 95 18M39 48L32 28M63 39L65 16M74 33L93 35M46 46L70 51" />
      {[
        [35, 38, -119],
        [50, 45, -104],
        [64, 28, -78],
        [77, 30, -65],
        [89, 23, -24],
        [87, 35, -5],
        [70, 36, 16],
        [59, 49, 12],
        [33, 50, 14],
      ].map(([x, y, a], i) => (
        <g key={i} transform={`translate(${x} ${y}) rotate(${a})`}>
          <path
            fill="currentColor"
            fillOpacity=".15"
            d="M0 0Q10-8 29-2Q10 6 0 0Z"
          />
          <path d="M0 0L25-2" />
        </g>
      ))}
      <ellipse cx="55" cy="31" rx="3.7" ry="6" transform="rotate(-22 55 31)" />
      <ellipse cx="84" cy="45" rx="6" ry="3.5" transform="rotate(24 84 45)" />
    </svg>
  );
}

export default function Shell({
  children,
  section,
}: {
  children: React.ReactNode;
  section: "resultados" | "editor";
}) {
  return (
    <>
      <header className="bar">
        <div className="bar-inner">
          <Link className="brand-name" href="/admin">
            <img src="/labrador.png" width="40" height="40" alt="" />
            Labrador Caffè
          </Link>
          <nav aria-label="Administración">
            <Link
              aria-current={section === "resultados" ? "page" : undefined}
              href="/admin"
            >
              Resultados
            </Link>
            <Link
              aria-current={section === "editor" ? "page" : undefined}
              href="/admin/editor"
            >
              Editar encuesta
            </Link>
          </nav>
          <div className="bar-end">
            <a href="/" target="_blank" rel="noopener">
              Ver encuesta pública
            </a>
            <form action={logout}>
              <button className="quiet">Cerrar sesión</button>
            </form>
          </div>
        </div>
      </header>
      {isDemo() && (
        <p className="demo-note" role="note">
          Modo demostración: Supabase no está configurado. Las respuestas que
          ves son simuladas y los cambios se guardan solo en este equipo.
        </p>
      )}
      <main className="content">{children}</main>
    </>
  );
}
