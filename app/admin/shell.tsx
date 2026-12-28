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

const paths = {
  form: "M9 5H5v17h14V5h-4M9 3h6v4H9zM9 12h6m-6 5h4",
  star: "m12 2 3 6.5 7 1-5 5 1.2 7-6.2-3.4-6.2 3.4 1.2-7-5-5 7-1z",
  heart: "M12 21 3.8 13C-2 6 7 0 12 7c5-7 14 0 8.2 6Z",
  trend: "M2 18 9 11l4 4 9-10m-7 0h7v7",
  filter: "M3 7h5m4 0h9M3 17h10m4 0h4M8 5h4v4H8zM13 15h4v4h-4z",
  chart: "M3 21h18M5 17v-6m7 6V3m7 14V7",
  edit: "m4 16 13-13 4 4-13 13-5 1zM14 6l4 4",
  external: "M6 18 19 5M7 5h12v12",
  exit: "M10 3H4v18h6M9 12h12m-5-5 5 5-5 5",
};
export function SymbolIcon({ name }: { name: keyof typeof paths }) {
  return (
    <svg aria-hidden="true" className="symbol" viewBox="0 0 24 24">
      <path d={paths[name]} />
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
              <SymbolIcon name="chart" />
              Resultados
            </Link>
            <Link
              aria-current={section === "editor" ? "page" : undefined}
              href="/admin/editor"
            >
              <SymbolIcon name="edit" />
              Editar encuesta
            </Link>
          </nav>
          <div className="bar-end">
            <a href="/" target="_blank" rel="noopener">
              Ver encuesta pública <SymbolIcon name="external" />
            </a>
            <form action={logout}>
              <button className="quiet">
                <SymbolIcon name="exit" />
                Cerrar sesión
              </button>
            </form>
          </div>
        </div>
      </header>
      {isDemo() && (
        <p className="demo-note" role="note">
          Demostración local · Datos simulados y cambios guardados en este
          equipo
        </p>
      )}
      <main className="content">{children}</main>
    </>
  );
}
