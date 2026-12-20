"use client";
export default function AdminError({ reset }: { reset: () => void }) {
  return (
    <main className="entry">
      <div className="login-card">
        <h1>Panel no disponible</h1>
        <p>
          No se pudo conectar con Supabase. Comprueba la conexión y la
          configuración del proyecto.
        </p>
        <button className="primary" onClick={reset}>
          Volver a intentar
        </button>
      </div>
    </main>
  );
}
