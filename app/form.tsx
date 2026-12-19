"use client";
import { useState, useRef, type FormEvent } from "react";
import type { Survey, Answers } from "./model";

function Face({ index: i }: { index: number }) {
  return (
    <svg viewBox="0 0 44 44" aria-hidden="true">
      <circle cx="22" cy="22" r="19" />
      {i === 4 ? (
        <path d="M12 19q3-6 6 0m8 0q3-6 6 0" />
      ) : (
        <path strokeWidth="3" d="M15.5 18v.5m13-.5v.5" />
      )}
      <path
        d={
          [
            "M13 32Q22 19 31 32",
            "M15 30Q22 23 29 30",
            "M15 28H29",
            "M14 26Q22 35 30 26",
            "M12 25Q22 40 32 25",
          ][i]
        }
      />
    </svg>
  );
}

function Olive() {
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

export default function Form({ id, questions, revision }: Survey) {
  const [answers, set] = useState<Answers>({});
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  const [done, finish] = useState(false);
  const token = useRef("");
  const [step, setStep] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const q = questions[step];
  const last = step === questions.length - 1;
  const title = done ? "¡Muchas gracias!" : q.label.trim();
  const cut = title.lastIndexOf(" ") + 1;
  function go(index: number) {
    warn("");
    setStep(index);
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    });
  }
  function change(key: string, value: string | number) {
    const next = { ...answers };
    if (value === "") delete next[key];
    else next[key] = value;
    set(next);
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!last) return go(step + 1);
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
      go(step);
    } catch {
      warn(
        "No pudimos confirmar el envío. Revisa tu conexión e inténtalo de nuevo.",
      );
    } finally {
      wait(false);
    }
  }

  return (
    <section>
      <header>
        <div className="meta">
          <strong>Encuesta de satisfacción</strong>
          <span>Chongos Bajo</span>
        </div>
        <div className="track" aria-hidden="true">
          {questions.map((item, i) => (
            <i key={item.id} className={i <= step ? "on" : ""} />
          ))}
        </div>
      </header>
      <form key={done ? "complete" : q.id} onSubmit={submit}>
        <Olive />
        {!done && (
          <strong aria-live="polite">
            Pregunta {String(step + 1).padStart(2, "0")} de{" "}
            {String(questions.length).padStart(2, "0")}
            {!q.required ? " · Opcional" : ""}
          </strong>
        )}
        <h1
          ref={heading}
          tabIndex={-1}
          id="title"
          className={title.length > 40 ? "long" : ""}
        >
          {title.slice(0, cut)}
          <em>{title.slice(cut)}</em>
        </h1>
        {done ? (
          <p>Recibimos tu opinión. Te esperamos pronto.</p>
        ) : (
          <>
            <fieldset disabled={busy} aria-labelledby="title">
              <legend>
                {q.type === "text"
                  ? "Evita incluir datos personales."
                  : q.type === "rating"
                    ? "Elige del 1 al 5 según tu satisfacción"
                    : "Selecciona una opción"}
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
                          {typeof v === "number" && <Face index={v - 1} />}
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
            <div role="alert">{error}</div>
            <div className="actions">
              {step > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => go(step - 1)}
                >
                  Atrás
                </button>
              )}
              <button type="submit" disabled={busy}>
                {busy
                  ? "Enviando…"
                  : last
                    ? "Enviar opinión"
                    : !q.required && !answers[q.id]
                      ? "Omitir"
                      : "Continuar"}
                <svg aria-hidden="true" viewBox="0 0 28 18">
                  <path d="M1 9h25m-8-7 8 7-8 7" />
                </svg>
              </button>
            </div>
          </>
        )}
      </form>
      <footer>Labrador Caffè</footer>
    </section>
  );
}
