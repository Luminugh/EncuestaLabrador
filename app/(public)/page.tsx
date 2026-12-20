import { survey } from "../data";
import Form from "../form";

export const dynamic = "force-dynamic";

export default async function Page() {
  try {
    const current = await survey();
    return current ? <Form {...current} /> : <h1>La encuesta está cerrada.</h1>;
  } catch {
    return (
      <div>
        <h1>Encuesta no disponible</h1>
        <a href="/">Volver a intentar</a>
      </div>
    );
  }
}
