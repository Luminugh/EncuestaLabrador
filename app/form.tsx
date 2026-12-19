"use client";

import { useRef, useState, type FormEvent } from "react";

const labels = ["Muy mala", "Mala", "Regular", "Buena", "Excelente"];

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

export default function Form({
  id,
  questions,
}: {
  id: string;
  questions: string[];
}) {
  const [step, setStep] = useState(0);
  const [ratings, rate] = useState<number[]>([]);
  const [comment, write] = useState("");
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  const submission = useRef("");
  const heading = useRef<HTMLHeadingElement>(null);
  const last = step === 4;
  const done = step === 5;
  const title = done ? "¡Muchas gracias!" : questions[step];
  const cut = title.lastIndexOf(" ") + 1;

  function go(next: number) {
    warn("");
    setStep(next);
    requestAnimationFrame(() => heading.current?.focus());
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!last) return go(step + 1);
    wait(true);
    warn("");
    try {
      submission.current ||= crypto.randomUUID();
      const res = await fetch("/api/respuestas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: submission.current,
          survey_id: id,
          ratings,
          comment,
        }),
        signal: AbortSignal.timeout(15000),
      });
      if (res.status === 409)
        return warn("Esta encuesta ya no está activa. Recarga la página.");
      if (!res.ok) throw Error();
      go(5);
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
          <span>
            <svg aria-hidden="true" viewBox="0 0 24 24">
              <circle cx="12" cy="12" r="9.5" />
              <path d="M12 6v6l4 2" />
            </svg>
            2 min
          </span>
        </div>
        <div className="track" aria-hidden="true">
          {questions.map((_, i) => (
            <i key={i} className={i <= step ? "on" : ""} />
          ))}
        </div>
      </header>
      <form onSubmit={submit}>
        <Olive />
        {!done && (
          <strong aria-live="polite">Pregunta 0{step + 1} de 05</strong>
        )}
        <h1 ref={heading} tabIndex={-1} id="title">
          {title.slice(0, cut)}
          <em>{title.slice(cut)}</em>
        </h1>
        {done ? (
          <p>Recibimos tus respuestas. Te esperamos pronto.</p>
        ) : (
          <>
            {last ? (
              <>
                <p>Opcional. Evita incluir datos personales.</p>
                <textarea
                  aria-labelledby="title"
                  maxLength={1000}
                  value={comment}
                  disabled={busy}
                  onChange={(e) => write(e.target.value)}
                  placeholder="Escribe tu comentario…"
                />
              </>
            ) : (
              <fieldset key={step} aria-labelledby="title">
                <legend>Selecciona una opción</legend>
                <div className="choices">
                  {labels.map((label, i) => (
                    <label key={label}>
                      <input
                        type="radio"
                        name="rating"
                        required
                        value={i + 1}
                        checked={ratings[step] === i + 1}
                        aria-invalid={!!error}
                        onInvalid={() =>
                          warn("Selecciona una opción para continuar.")
                        }
                        onChange={() => {
                          const next = [...ratings];
                          next[step] = i + 1;
                          rate(next);
                          warn("");
                        }}
                      />
                      <Face index={i} />
                      {label}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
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
                {busy ? "Enviando…" : last ? "Enviar respuestas" : "Continuar"}
                <svg aria-hidden="true" viewBox="0 0 28 18">
                  <path d="M1 9h25m-8-7 8 7-8 7" />
                </svg>
              </button>
            </div>
          </>
        )}
      </form>
      <footer>
        <svg aria-hidden="true" viewBox="0 0 24 24">
          <rect x="5" y="10" width="14" height="11" rx="2" />
          <path d="M8 10V7a4 4 0 018 0v3m-4 5v2" />
        </svg>
        Tus respuestas son anónimas
      </footer>
    </section>
  );
}
