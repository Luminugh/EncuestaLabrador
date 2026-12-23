import { survey } from "../data";
import Form from "../form";

export const dynamic = "force-dynamic";

function shuffle(items: string[]) {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export default async function Page() {
  try {
    const current = await survey();
    if (!current) return <h1>La encuesta está cerrada.</h1>;
    // Cada visita ve las opciones de una jerarquía en un orden distinto, para
    // que la posición en pantalla no incline el resultado hacia la primera.
    const order = Object.fromEntries(
      current.questions
        .filter((q) => q.type === "ranking")
        .map((q) => [q.id, shuffle(q.options!)]),
    );
    return <Form {...current} order={order} />;
  } catch {
    return (
      <div>
        <h1>Encuesta no disponible</h1>
        <a href="/">Volver a intentar</a>
      </div>
    );
  }
}
