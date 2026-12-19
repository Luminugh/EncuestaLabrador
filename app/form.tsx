"use client";
import { useState, useRef, type FormEvent } from "react";
import type { Survey, Answers } from "./model";

export default function Form({ id, questions, revision }: Survey) {
  const [answers, set] = useState<Answers>({});
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  const [done, finish] = useState(false);
  const token = useRef("");
  const required = questions.filter((q) => q.required);
  const count = required.filter((q) =>
    String(answers[q.id] ?? "").trim(),
  ).length;
  function change(key: string, value: string | number) {
    const next = { ...answers };
    if (value === "") delete next[key];
    else next[key] = value;
    set(next);
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    wait(true);
    warn("");
    try {
      token.current ||= crypto.randomUUID();
      const res = await fetch("/api/respuestas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: token.current,
          survey_id: id,
          revision,
          answers,
        }),
        signal: AbortSignal.timeout(15000),
      });
      if (res.status === 409)
        return warn(
          "La encuesta cambió o se cerró. Actualiza la página para consultarla.",
        );
      if (!res.ok) throw Error();
      finish(true);
      window.scrollTo(0, 0);
    } catch {
      warn(
        "No pudimos confirmar el envío. Revisa tu conexión e inténtalo de nuevo.",
      );
    } finally {
      wait(false);
    }
  }
  if (done)
    return (
      <section role="status">
        <h1>
          ¡Muchas <em>gracias!</em>
        </h1>
        Recibimos tu opinión. Te esperamos pronto.
      </section>
    );
  return (
    <section>
      <header>
        <div className="meta">
          <strong>Labrador Caffè</strong>
          <span>Chongos Bajo</span>
        </div>
        <h1>
          ¿Cómo te fue <em>hoy?</em>
        </h1>
        <p>
          Elige del 1 al 5 según tu satisfacción. Gracias por ayudarnos a
          mejorar.
        </p>
        <progress
          aria-label="Preguntas obligatorias respondidas"
          max={required.length}
          value={count}
        />
      </header>
      <form onSubmit={submit}>
        {questions.map((q) => (
          <fieldset key={q.id} disabled={busy}>
            <legend>
              {q.label} {!q.required && <small>(Opcional)</small>}
            </legend>
            {q.type === "text" ? (
              <textarea
                aria-label={q.label}
                placeholder="Cuéntanos con tus palabras"
                maxLength={1000}
                required={q.required}
                value={answers[q.id] ?? ""}
                onChange={(e) => {
                  e.target.setCustomValidity(
                    q.required && !e.target.value.trim()
                      ? "Escribe tu respuesta."
                      : "",
                  );
                  change(q.id, e.target.value);
                }}
              />
            ) : (
              <>
                <div className={q.type === "rating" ? "scale" : "choices"}>
                  {(q.type === "rating" ? [1, 2, 3, 4, 5] : q.options!).map(
                    (v) => (
                      <label key={v}>
                        <input
                          type="radio"
                          name={q.id}
                          value={v}
                          required={q.required}
                          checked={answers[q.id] === v}
                          onChange={() => change(q.id, v)}
                        />
                        {v}
                      </label>
                    ),
                  )}
                </div>
                {q.type === "rating" && (
                  <div className="ends">
                    <span>Muy insatisfecho</span>
                    <span>Muy satisfecho</span>
                  </div>
                )}
                {!q.required && answers[q.id] && (
                  <button type="button" onClick={() => change(q.id, "")}>
                    Quitar selección
                  </button>
                )}
              </>
            )}
          </fieldset>
        ))}
        <div role="alert">{error}</div>
        <button type="submit" disabled={busy}>
          {busy ? "Enviando…" : "Enviar opinión"}{" "}
          <span aria-hidden="true">→</span>
        </button>
      </form>
    </section>
  );
}
