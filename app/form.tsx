"use client";
import { useState, useRef, type FormEvent } from "react";
import { linkedTo, nameFor, pieces, type Survey, type Answers } from "./model";

import Face from "./face";
import Ranking from "./ranking";
import Staff from "./staff";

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
  revision,
  order,
}: Survey & {
  /** Orden barajado en que se muestran las opciones de cada jerarquía. */
  order?: Record<string, string[]>;
}) {
  const [answers, set] = useState<Answers>({});
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  const [done, finish] = useState(false);
  const token = useRef("");
  // Un envío sin confirmar pudo guardarse, y el servidor descarta el repetido:
  // desde ahí solo se reintenta lo mismo, para que ninguna corrección se pierda.
  const [sent, seal] = useState(false);
  // A quién se marcó en cada pregunta de personal; "" es «No sé su nombre».
  const [picked, pick] = useState<Record<string, string>>({});
  // De quién hablan las respuestas ligadas que ya se dieron.
  const rated = useRef<Record<string, string>>({});
  const [step, setStep] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const q = questions[step];
  const last = step === questions.length - 1;
  const parts = done
    ? ["¡Muchas gracias!"]
    : pieces(q.label.trim(), nameFor(questions, step, answers));
  const title = parts.join("");
  const cut = title.lastIndexOf(" ") + 1;
  // Hay que marcar algo para avanzar, aunque sea que no se sabe el nombre.
  const optional = !q.required && q.type !== "staff";
  function go(index: number) {
    warn("");
    setStep(index);
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    });
  }
  function change(key: string, value: string | number | string[]) {
    const next = { ...answers };
    if (value === "" || (Array.isArray(value) && !value.length))
      delete next[key];
    else next[key] = value;
    set(next);
  }
  const ranked = (
    Array.isArray(answers[q.id]) ? answers[q.id] : []
  ) as string[];
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (q.type === "ranking") {
      // Una jerarquía a medias no se guarda: o se ordena entera o se omite.
      const left = q.options!.length - ranked.length;
      if (left && (ranked.length || q.required))
        return warn(
          !ranked.length
            ? "Toca las opciones en orden para continuar."
            : left === 1
              ? "Te falta ordenar 1 opción."
              : `Te falta ordenar ${left} opciones.`,
        );
    }
    if (q.type === "staff") {
      // Nadie recibe la nota de otra persona. Se mira al continuar, y no al
      // tocar, para que corregir un toque o pasar con las flechas no borre nada.
      if (rated.current[q.id] !== picked[q.id]) {
        const next = { ...answers };
        for (const { id } of linkedTo(questions, q.id)) delete next[id];
        set(next);
      }
      rated.current[q.id] = picked[q.id];
    }
    if (!last) return go(step + 1);
    wait(true);
    warn("");
    let unsure = true;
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
      unsure = res.status >= 500;
      if (res.status === 409)
        return warn(
          "La encuesta cambió o se cerró. Actualiza la página para consultarla.",
        );
      if (!res.ok) throw Error();
      finish(true);
      go(step);
    } catch {
      if (unsure) seal(true);
      warn(
        "No pudimos confirmar el envío. Tus respuestas siguen aquí: revisa tu conexión e inténtalo de nuevo.",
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
      {/* Fuera de un <dialog>, este método no envía nada: tocar Continuar antes
          de que React tome la página no la recarga ni borra lo elegido. */}
      <form key={done ? "complete" : q.id} method="dialog" onSubmit={submit}>
        <Olive />
        {!done && (
          <strong aria-live="polite">
            Pregunta {String(step + 1).padStart(2, "0")} de{" "}
            {String(questions.length).padStart(2, "0")}
            {optional ? " · Opcional" : ""}
          </strong>
        )}
        <h1
          ref={heading}
          tabIndex={-1}
          id="title"
          className={title.length > 40 ? "long" : ""}
        >
          {parts.length > 1 ? (
            // El nombre de quien atendió va en cursiva.
            parts.map((part, i) => (i % 2 ? <em key={i}>{part}</em> : part))
          ) : (
            <>
              {title.slice(0, cut)}
              <em>{title.slice(cut)}</em>
            </>
          )}
        </h1>
        {done ? (
          <p>Recibimos tu opinión. Te esperamos pronto.</p>
        ) : (
          <>
            <fieldset disabled={busy || sent} aria-labelledby="title">
              <legend>
                {q.type === "text"
                  ? "Evita incluir datos personales."
                  : q.type === "rating"
                    ? "Elige del 1 al 5 según tu satisfacción"
                    : q.type === "ranking"
                      ? "Toca primero la más importante para ti"
                      : q.type === "staff"
                        ? "Toca su nombre"
                        : "Selecciona una opción"}
              </legend>
              {q.type === "text" ? (
                <textarea
                  aria-label={title}
                  placeholder="Cuéntanos con tus palabras"
                  maxLength={1000}
                  required={q.required}
                  value={(answers[q.id] as string) ?? ""}
                  onChange={(e) => {
                    e.target.setCustomValidity(
                      q.required && !e.target.value.trim()
                        ? "Escribe tu respuesta."
                        : "",
                    );
                    change(q.id, e.target.value);
                  }}
                />
              ) : q.type === "ranking" ? (
                <Ranking
                  options={order?.[q.id] ?? q.options!}
                  value={ranked}
                  onChange={(next) => {
                    warn("");
                    change(q.id, next);
                  }}
                />
              ) : q.type === "staff" ? (
                <Staff
                  name={q.id}
                  options={q.options!}
                  unknown={!q.required}
                  value={picked[q.id]}
                  onChange={(next) => {
                    pick({ ...picked, [q.id]: next });
                    change(q.id, next);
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
                            aria-describedby={
                              v === 1 ? "worst" : v === 5 ? "best" : undefined
                            }
                          />
                          {typeof v === "number" && <Face index={v - 1} />}
                          {v}
                        </label>
                      ),
                    )}
                  </div>
                  {q.type === "rating" && (
                    <div className="ends">
                      <span id="worst">Muy insatisfecho</span>
                      <span id="best">Muy satisfecho</span>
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
              {step > 0 && !sent && (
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
                    : optional && !answers[q.id]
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
