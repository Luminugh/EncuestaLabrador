import { requireAdmin } from "../auth";
import Shell from "../shell";
import { listSurveys } from "../store";
import Editor from "./editor";

export const metadata = { title: "Editar encuesta | Labrador Caffè" };

export default async function EditorPage() {
  const db = await requireAdmin();
  const survey = (await listSurveys(db)).find((s) => s.active);
  const editable =
    survey &&
    Array.isArray(survey.questions) &&
    typeof survey.questions[0] === "object";
  return (
    <Shell section="editor">
      {editable ? (
        <Editor
          id={survey.id}
          revision={survey.revision}
          questions={survey.questions}
        />
      ) : (
        <section className="empty-state">
          <h1>No hay una encuesta activa</h1>
          <p>
            Activa una encuesta en Supabase (columna <code>active</code> de la
            tabla <code>surveys</code>) para poder editar sus preguntas.
          </p>
        </section>
      )}
    </Shell>
  );
}
