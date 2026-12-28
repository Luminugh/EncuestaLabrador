"use client";
import { useEffect, useRef, useState } from "react";
import Face from "../../face";
import { updateSurvey } from "../actions";
import {
  listed,
  nameMark,
  pieces,
  rankingSize,
  staffFor,
  wording,
  type Question,
  type Survey,
} from "../../model";

const types = [
  { type: "rating", name: "Valoración", hint: "Nota del 1 al 5 con caritas" },
  {
    type: "choice",
    name: "Opción única",
    hint: "Elegir una respuesta de una lista",
  },
  {
    type: "ranking",
    name: "Jerarquía",
    hint: "Ordenar opciones de más a menos importante",
  },
  {
    type: "text",
    name: "Texto libre",
    hint: "Comentario escrito por el visitante",
  },
  {
    type: "staff",
    name: "Mozo",
    hint: "Elegir quién atendió; las preguntas que siguen pueden nombrarlo",
  },
];
const sizeOf = (type: string) =>
  type === "ranking" ? rankingSize : { min: 2, max: 30 };
const typeName = (type: string) =>
  types.find((t) => t.type === type)?.name ?? type;
const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);
const heading = (q: Question) =>
  wording(q.label.trim()) || "Pregunta sin título";
const newId = () =>
  "p_" + Math.random().toString(36).slice(2, 10).padEnd(8, "0");

/** Problemas de cada pregunta, con el mismo criterio que valida el servidor. */
function review(qs: Question[]) {
  const issues = new Map<string, string[]>();
  for (const q of qs) {
    const list: string[] = [];
    if (!q.label.trim()) list.push("Escribe la pregunta.");
    if (listed(q.type)) {
      const options = (q.options ?? []).map((o) => o.trim());
      const filled = options.filter(Boolean);
      const staff = q.type === "staff";
      if (options.some((o) => !o))
        list.push(
          staff
            ? "Completa o elimina los nombres vacíos."
            : "Completa o elimina las opciones vacías.",
        );
      if (filled.length < sizeOf(q.type).min)
        list.push(
          q.type === "ranking"
            ? "Una jerarquía necesita al menos tres opciones."
            : staff
              ? "Añade al menos dos nombres."
              : "Añade al menos dos opciones.",
        );
      if (options.length > sizeOf(q.type).max)
        list.push(
          "Una jerarquía admite hasta ocho opciones: con más, ordenarlas en el teléfono se hace pesado.",
        );
      if (new Set(filled).size !== filled.length)
        list.push(staff ? "Hay nombres repetidos." : "Hay opciones repetidas.");
    }
    if (list.length) issues.set(q.id, list);
  }
  return issues;
}

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
const icons = {
  up: "M10 15V5m-4 4 4-4 4 4",
  down: "M10 5v10m-4-4 4 4 4-4",
  copy: "M7 7V4h9v9h-3M4 7h9v9H4z",
  trash: "M4 6h12M8 6V4h4v2m-6 0 1 10h6l1-10",
  close: "M5 5l10 10M15 5 5 15",
  plus: "M10 4v12M4 10h12",
};

function Preview({ qs, index }: { qs: Question[]; index: number }) {
  const q = qs[index];
  const total = qs.length;
  // Se lee con el primer nombre de la lista, a modo de ejemplo.
  const name = staffFor(qs, index)
    ?.options?.find((o) => o.trim())
    ?.trim();
  const parts = pieces(q.label.trim() || "Escribe la pregunta", name);
  const title = parts.join("");
  const cut = title.lastIndexOf(" ") + 1;
  return (
    <div className="preview" aria-hidden="true">
      <div className="preview-track">
        {Array.from({ length: total }, (_, i) => (
          <i key={i} className={i <= index ? "on" : ""} />
        ))}
      </div>
      <small>
        Pregunta {String(index + 1).padStart(2, "0")} de{" "}
        {String(total).padStart(2, "0")}
        {!q.required && q.type !== "staff" && " · Opcional"}
      </small>
      <p className="preview-title">
        {parts.length > 1 ? (
          parts.map((part, i) => (i % 2 ? <em key={i}>{part}</em> : part))
        ) : (
          <>
            {title.slice(0, cut)}
            <em>{title.slice(cut)}</em>
          </>
        )}
      </p>
      {q.type === "rating" && (
        <>
          <div className="preview-scale">
            {[1, 2, 3, 4, 5].map((n) => (
              <span key={n}>
                <Face index={n - 1} />
                {n}
              </span>
            ))}
          </div>
          <div className="preview-ends">
            <span>Muy insatisfecho</span>
            <span>Muy satisfecho</span>
          </div>
        </>
      )}
      {q.type === "choice" && (
        <div className="preview-choices">
          {(q.options ?? []).map((o, i) => (
            <span key={i}>{o.trim() || "Opción " + (i + 1)}</span>
          ))}
        </div>
      )}
      {q.type === "staff" && (
        <div className="preview-names">
          {(q.options ?? []).map((o, i) => (
            <span key={i}>
              <i />
              {o.trim() || "Nombre " + (i + 1)}
            </span>
          ))}
          {!q.required && (
            <span className="unknown">
              <i />
              No sé su nombre
            </span>
          )}
        </div>
      )}
      {q.type === "ranking" && (
        <div className="preview-tiles">
          {(q.options ?? []).map((o, i) => (
            <span key={i}>
              <i />
              {o.trim() || "Opción " + (i + 1)}
            </span>
          ))}
        </div>
      )}
      {q.type === "text" && (
        <div className="preview-text">Cuéntanos con tus palabras</div>
      )}
      <div className="preview-next">
        {index === total - 1 ? "Enviar opinión" : "Continuar"}
      </div>
    </div>
  );
}

export default function Editor(props: Survey) {
  const [saved, setSaved] = useState(props.questions);
  const [revision, setRevision] = useState(props.revision);
  const [qs, setQs] = useState(props.questions);
  const [open, setOpen] = useState<string | null>(
    props.questions[0]?.id ?? null,
  );
  const [drag, setDrag] = useState<{ id: string; to: number } | null>(null);
  const [removed, setRemoved] = useState<{ q: Question; index: number } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [said, say] = useState("");
  const [checked, setChecked] = useState(false);
  const list = useRef<HTMLOListElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  const dirty = !same(qs, saved);
  const issues = review(qs);
  const noRequired = !qs.some((q) => q.required);
  const selected = qs.find((q) => q.id === open) ?? qs[0];

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [dirty]);

  const focusIn = (id: string, selector: string) =>
    requestAnimationFrame(() =>
      list.current
        ?.querySelector<HTMLElement>(`[data-id="${id}"] ${selector}`)
        ?.focus(),
    );
  const edit = (id: string, patch: Partial<Question>) => {
    setNotice("");
    setError("");
    setQs((all) => all.map((q) => (q.id === id ? { ...q, ...patch } : q)));
  };
  const setType = (id: string, type: string) => {
    setNotice("");
    setQs((all) =>
      all.map((x) => {
        if (x.id !== id) return x;
        const { options, ...other } = x;
        // Quien no sepa el nombre debe poder seguir. Al dejar de ser de mozo, la
        // pregunta vuelve a ser obligatoria o no como estaba publicada.
        const required =
          type === "staff"
            ? false
            : x.type === "staff"
              ? (saved.find((s) => s.id === id)?.required ?? type !== "text")
              : x.required;
        const rest = { ...other, required };
        if (!listed(type)) return { ...rest, type };
        // Se conservan las opciones escritas y se completan hasta el mínimo del tipo.
        const next = [...(options ?? [])];
        while (next.length < sizeOf(type).min) next.push("");
        return { ...rest, type, options: next };
      }),
    );
  };
  const add = (type: string) => {
    const q: Question = {
      id: newId(),
      type,
      label: "",
      // Quien no sepa el nombre debe poder seguir.
      required: type !== "text" && type !== "staff",
      ...(listed(type)
        ? { options: Array<string>(sizeOf(type).min).fill("") }
        : {}),
    };
    setNotice("");
    setQs((all) => [...all, q]);
    setOpen(q.id);
    focusIn(q.id, "textarea");
  };
  const move = (from: number, to: number) => {
    if (to === from || to === from + 1 || to < 0 || to > qs.length) return;
    const next = [...qs];
    const [item] = next.splice(from, 1);
    const at = to > from ? to - 1 : to;
    next.splice(at, 0, item);
    setNotice("");
    setQs(next);
    say(`«${heading(item)}» ahora es la pregunta ${at + 1} de ${next.length}.`);
  };
  const remove = (index: number) => {
    const q = qs[index];
    setRemoved({ q, index });
    setQs(qs.filter((x) => x.id !== q.id));
    setOpen(qs[index + 1]?.id ?? qs[index - 1]?.id ?? null);
    say("Pregunta eliminada.");
  };
  // Escribe {nombre} donde esté el cursor, con los espacios que falten.
  const insertName = (q: Question) => {
    const field = list.current?.querySelector<HTMLTextAreaElement>(
      `[data-id="${q.id}"] textarea`,
    );
    if (!field) return;
    const before = q.label.slice(0, field.selectionStart);
    const after = q.label.slice(field.selectionEnd);
    const start =
      before + (/[\p{L}\d,;:.]$/u.test(before) ? " " : "") + nameMark;
    const label = start + (/^[\p{L}\d]/u.test(after) ? " " : "") + after;
    if (label.length > 400) return;
    edit(q.id, { label });
    requestAnimationFrame(() => {
      field.focus();
      field.setSelectionRange(start.length, start.length);
    });
  };
  const options = (q: Question, next: string[], focus?: number) => {
    edit(q.id, { options: next });
    if (focus !== undefined) focusIn(q.id, `[data-option="${focus}"]`);
  };

  // Arrastre vertical: el destino se calcula con el punto medio de cada tarjeta.
  const target = (clientY: number) => {
    const items = Array.from(list.current?.children ?? []) as HTMLElement[];
    const index = items.findIndex((el) => {
      const box = el.getBoundingClientRect();
      return clientY < box.top + box.height / 2;
    });
    return index < 0 ? items.length : index;
  };

  const added = qs.filter((q) => !saved.some((s) => s.id === q.id)).length;
  const deleted = saved.filter((s) => !qs.some((q) => q.id === s.id)).length;
  const changed = qs.filter((q) => {
    const before = saved.find((s) => s.id === q.id);
    return before && !same(before, q);
  }).length;
  const retyped = qs.some((q) => {
    const before = saved.find((s) => s.id === q.id);
    return before && before.type !== q.type;
  });
  const reordered = !same(
    qs.filter((q) => saved.some((s) => s.id === q.id)).map((q) => q.id),
    saved.filter((s) => qs.some((q) => q.id === s.id)).map((s) => s.id),
  );

  // Preguntas con {nombre} que se han quedado sin una de mozo delante.
  const unnamed = qs.filter(
    (q, i) => q.label.includes(nameMark) && !staffFor(qs, i),
  ).length;

  const ask = () => {
    setChecked(true);
    setError("");
    const first = qs.find((q) => issues.has(q.id));
    if (first) {
      setOpen(first.id);
      focusIn(first.id, "textarea");
      return setError(
        "Hay preguntas incompletas. Revisa las marcadas antes de publicar.",
      );
    }
    if (noRequired)
      return setError("Marca al menos una pregunta como obligatoria.");
    dialog.current?.showModal();
  };
  const publish = async () => {
    setBusy(true);
    setError("");
    const clean = qs.map((q) => ({
      ...q,
      label: q.label.trim(),
      ...(q.options ? { options: q.options.map((o) => o.trim()) } : {}),
    }));
    try {
      const result = await updateSurvey(props.id, revision, clean);
      if ("error" in result) return setError(result.error);
      setQs(clean);
      setSaved(clean);
      setRevision(result.revision);
      setRemoved(null);
      setChecked(false);
      setNotice(
        `Publicado. Los visitantes ya responden la revisión ${result.revision}.`,
      );
    } catch {
      setError(
        "No se pudieron publicar los cambios. Revisa tu conexión e inténtalo de nuevo.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={drag ? "editor dragging" : "editor"}>
      <div className="page-head">
        <div>
          <p className="eyebrow">
            Revisión {revision} publicada · {qs.length}{" "}
            {qs.length === 1 ? "pregunta" : "preguntas"}
          </p>
          <h1>
            Editar <em>la encuesta</em>
          </h1>
        </div>
      </div>
      <p className="muted lead">
        Los cambios se aplican al publicar. Se conservan las respuestas de todas
        las versiones.
      </p>

      <div className="editor-grid">
        <div>
          <ol
            className={
              drag?.to === qs.length ? "questions drop-end" : "questions"
            }
            ref={list}
          >
            {qs.map((q, i) => {
              const expanded = q.id === selected?.id;
              const problems =
                checked || !expanded ? issues.get(q.id) : undefined;
              const size = sizeOf(q.type);
              const staff = q.type === "staff";
              // Solo se puede nombrar a alguien si antes se preguntó quién atendió.
              const source = qs.slice(0, i).findLast((x) => x.type === "staff");
              const marked = q.label.includes(nameMark);
              const sample = source?.options?.find((o) => o.trim())?.trim();
              return (
                <li
                  key={q.id}
                  data-id={q.id}
                  className={[
                    "question",
                    expanded ? "open" : "",
                    drag?.id === q.id ? "lifted" : "",
                    drag &&
                    drag.to === i &&
                    qs[drag.to]?.id !== drag.id &&
                    qs[drag.to - 1]?.id !== drag.id
                      ? "drop-here"
                      : "",
                    checked && issues.has(q.id) ? "invalid" : "",
                  ].join(" ")}
                >
                  <div className="q-head">
                    <button
                      type="button"
                      className="handle"
                      aria-label={`Arrastrar para reordenar la pregunta ${i + 1}. También puedes usar los botones Subir y Bajar.`}
                      onPointerDown={(e) => {
                        if (e.button !== 0) return;
                        e.currentTarget.setPointerCapture(e.pointerId);
                        setDrag({ id: q.id, to: i });
                      }}
                      onPointerMove={(e) =>
                        drag && setDrag({ id: drag.id, to: target(e.clientY) })
                      }
                      onPointerUp={() => {
                        if (drag) move(i, drag.to);
                        setDrag(null);
                      }}
                      onLostPointerCapture={() => setDrag(null)}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") setDrag(null);
                        if (e.altKey && e.key === "ArrowUp")
                          (e.preventDefault(),
                            move(i, i - 1),
                            focusIn(q.id, ".handle"));
                        if (e.altKey && e.key === "ArrowDown")
                          (e.preventDefault(),
                            move(i, i + 2),
                            focusIn(q.id, ".handle"));
                      }}
                    >
                      <svg viewBox="0 0 12 20" aria-hidden="true">
                        {[4, 10, 16].map((y) => (
                          <g key={y}>
                            <circle cx="3" cy={y} r="1.3" />
                            <circle cx="9" cy={y} r="1.3" />
                          </g>
                        ))}
                      </svg>
                    </button>
                    <button
                      type="button"
                      className="q-summary"
                      aria-expanded={expanded}
                      onClick={() => setOpen(q.id)}
                    >
                      <span className="q-number">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      <span className="q-label">
                        {source && marked
                          ? pieces(q.label.trim(), "nombre").map((part, k) =>
                              k % 2 ? (
                                <span key={k} className="name-mark">
                                  {part}
                                </span>
                              ) : (
                                part
                              ),
                            )
                          : heading(q)}
                      </span>
                      <span className="q-meta">
                        {typeName(q.type)} ·{" "}
                        {q.required ? "Obligatoria" : "Opcional"}
                        {!saved.some((s) => s.id === q.id) && " · Nueva"}
                      </span>
                    </button>
                  </div>

                  {expanded && (
                    <div className="q-body">
                      <label htmlFor={"label-" + q.id}>Pregunta</label>
                      <textarea
                        id={"label-" + q.id}
                        rows={1}
                        maxLength={400}
                        value={q.label}
                        placeholder={
                          staff
                            ? "Por ejemplo: ¿Quién te atendió hoy?"
                            : "Por ejemplo: La rapidez con la que te atendimos"
                        }
                        aria-invalid={checked && !q.label.trim()}
                        aria-describedby={
                          (source && !staff) || marked
                            ? "name-" + q.id
                            : undefined
                        }
                        onChange={(e) => edit(q.id, { label: e.target.value })}
                      />
                      {((source && !staff) || marked) && (
                        <div className="name-help">
                          {source && !staff && !marked && (
                            <button type="button" onClick={() => insertName(q)}>
                              <Icon d={icons.plus} /> Insertar el nombre
                            </button>
                          )}
                          <p className="hint" id={"name-" + q.id}>
                            {!source ? (
                              <>
                                {nameMark} solo se cambia por un nombre si antes
                                hay una pregunta de tipo Mozo. Ahora se leerá: «
                                {heading(q)}».
                              </>
                            ) : marked ? (
                              <>
                                {nameMark} es el lugar del nombre de quien
                                atendió.{" "}
                                {sample && (
                                  <>
                                    Si eligen a {sample}: «
                                    {wording(q.label.trim(), sample)}».{" "}
                                  </>
                                )}
                                Si no eligen a nadie: «{heading(q)}».
                              </>
                            ) : (
                              <>
                                Añade {nameMark} al texto y la encuesta dirá ahí
                                el nombre de quien atendió. Así sabrás qué
                                opinan de cada persona.
                              </>
                            )}
                          </p>
                        </div>
                      )}

                      <fieldset className="types">
                        <legend>Tipo de respuesta</legend>
                        {types.map((t) => (
                          <label key={t.type}>
                            <input
                              type="radio"
                              name={"type-" + q.id}
                              checked={q.type === t.type}
                              onChange={() => setType(q.id, t.type)}
                            />
                            <b>{t.name}</b>
                            <small>{t.hint}</small>
                          </label>
                        ))}
                      </fieldset>
                      {saved.some(
                        (s) => s.id === q.id && s.type !== q.type,
                      ) && (
                        <p className="hint">
                          Al cambiar el tipo, las respuestas anteriores pasan a
                          «Preguntas retiradas» en los resultados y esta empieza
                          de cero.
                        </p>
                      )}

                      {listed(q.type) && (
                        <fieldset className="options">
                          <legend>{staff ? "Nombres" : "Opciones"}</legend>
                          {(q.options ?? []).map((o, k) => (
                            <div key={k}>
                              <i aria-hidden="true" />
                              <input
                                data-option={k}
                                value={o}
                                maxLength={200}
                                aria-label={
                                  (staff ? "Nombre " : "Opción ") + (k + 1)
                                }
                                placeholder={
                                  (staff ? "Nombre " : "Opción ") + (k + 1)
                                }
                                enterKeyHint="next"
                                onChange={(e) =>
                                  options(
                                    q,
                                    q.options!.map((x, j) =>
                                      j === k ? e.target.value : x,
                                    ),
                                  )
                                }
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    if ((q.options?.length ?? 0) < size.max)
                                      options(
                                        q,
                                        [
                                          ...q.options!.slice(0, k + 1),
                                          "",
                                          ...q.options!.slice(k + 1),
                                        ],
                                        k + 1,
                                      );
                                  }
                                  if (
                                    e.key === "Backspace" &&
                                    !o &&
                                    q.options!.length > size.min
                                  ) {
                                    e.preventDefault();
                                    options(
                                      q,
                                      q.options!.filter((_, j) => j !== k),
                                      Math.max(0, k - 1),
                                    );
                                  }
                                }}
                              />
                              <button
                                type="button"
                                className="icon"
                                aria-label={
                                  (staff
                                    ? "Eliminar el nombre "
                                    : "Eliminar la opción ") +
                                  (k + 1)
                                }
                                disabled={q.options!.length <= size.min}
                                onClick={() =>
                                  options(
                                    q,
                                    q.options!.filter((_, j) => j !== k),
                                  )
                                }
                              >
                                <Icon d={icons.close} />
                              </button>
                            </div>
                          ))}
                          <button
                            type="button"
                            className="add-option"
                            disabled={(q.options?.length ?? 0) >= size.max}
                            onClick={() =>
                              options(
                                q,
                                [...(q.options ?? []), ""],
                                q.options?.length ?? 0,
                              )
                            }
                          >
                            <Icon d={icons.plus} />{" "}
                            {staff ? "Añadir nombre" : "Añadir opción"}
                          </button>
                          <p className="hint">
                            {q.type === "ranking" &&
                              "Entre tres y ocho opciones del mismo tema. Cada visitante las ve en un orden distinto y toca primero la que más valora. "}
                            {staff
                              ? "Pulsa Intro para añadir el siguiente nombre. Si quitas o cambias uno, sus visitas se conservan en los resultados con el nombre anterior."
                              : "Pulsa Intro para añadir la siguiente opción."}
                          </p>
                        </fieldset>
                      )}

                      {staff && !q.required && (
                        <p className="hint">
                          Como no es obligatoria, la encuesta ofrecerá al final
                          «No sé su nombre». Esa visita queda sin nombre y las
                          preguntas que lo usan se leen en neutro.
                        </p>
                      )}
                      {staff && q.required && (
                        <p className="hint">
                          Al ser obligatoria, la encuesta no ofrece «No sé su
                          nombre»: quien no lo sepa tendrá que elegir a alguien
                          al azar.
                        </p>
                      )}

                      {problems && (
                        <ul className="problems" role="alert">
                          {problems.map((p) => (
                            <li key={p}>{p}</li>
                          ))}
                        </ul>
                      )}

                      <div className="q-foot">
                        <label className="switch">
                          <input
                            type="checkbox"
                            checked={q.required}
                            onChange={(e) =>
                              edit(q.id, { required: e.target.checked })
                            }
                          />
                          Obligatoria
                        </label>
                        <div className="q-tools">
                          <button
                            type="button"
                            disabled={i === 0}
                            onClick={() => move(i, i - 1)}
                          >
                            <Icon d={icons.up} /> Subir
                          </button>
                          <button
                            type="button"
                            disabled={i === qs.length - 1}
                            onClick={() => move(i, i + 2)}
                          >
                            <Icon d={icons.down} /> Bajar
                          </button>
                          <button
                            type="button"
                            disabled={qs.length >= 40}
                            onClick={() => {
                              const copy = {
                                ...q,
                                id: newId(),
                                ...(q.options
                                  ? { options: [...q.options] }
                                  : {}),
                              };
                              setQs([
                                ...qs.slice(0, i + 1),
                                copy,
                                ...qs.slice(i + 1),
                              ]);
                              setOpen(copy.id);
                              focusIn(copy.id, "textarea");
                            }}
                          >
                            <Icon d={icons.copy} /> Duplicar
                          </button>
                          <button
                            type="button"
                            className="danger"
                            disabled={qs.length <= 1}
                            onClick={() => remove(i)}
                          >
                            <Icon d={icons.trash} /> Eliminar
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                  {!expanded && problems && (
                    <p className="problems inline">{problems[0]}</p>
                  )}
                </li>
              );
            })}
          </ol>

          {removed && (
            <p className="undo" role="status">
              Eliminaste «{heading(removed.q)}».
              <button
                type="button"
                onClick={() => {
                  const next = [...qs];
                  next.splice(
                    Math.min(removed.index, next.length),
                    0,
                    removed.q,
                  );
                  setQs(next);
                  setOpen(removed.q.id);
                  setRemoved(null);
                }}
              >
                Deshacer
              </button>
            </p>
          )}

          <div className="adders">
            <h2>Añadir una pregunta</h2>
            <div>
              {types.map((t) => (
                <button
                  key={t.type}
                  type="button"
                  disabled={qs.length >= 40}
                  onClick={() => add(t.type)}
                >
                  <b>{t.name}</b>
                  <small>{t.hint}</small>
                </button>
              ))}
            </div>
          </div>
        </div>

        {selected && (
          <aside className="preview-pane" aria-label="Vista previa">
            <h2>Así la verá el visitante</h2>
            <Preview qs={qs} index={qs.indexOf(selected)} />
          </aside>
        )}
      </div>

      <div className={dirty || error || notice ? "publish show" : "publish"}>
        <div className="publish-inner">
          <p role={error ? "alert" : "status"} className={error ? "bad" : ""}>
            {error || notice || (dirty ? "Tienes cambios sin publicar." : "")}
          </p>
          {dirty && (
            <>
              <button
                type="button"
                className="quiet"
                disabled={busy}
                onClick={() => {
                  setQs(saved);
                  setOpen(saved[0]?.id ?? null);
                  setRemoved(null);
                  setError("");
                  setChecked(false);
                }}
              >
                Descartar cambios
              </button>
              <button
                type="button"
                className="primary"
                disabled={busy}
                onClick={ask}
              >
                {busy ? "Publicando…" : "Publicar cambios"}
              </button>
            </>
          )}
        </div>
      </div>

      <dialog
        ref={dialog}
        aria-labelledby="publish-title"
        onClose={(e) => {
          const choice = e.currentTarget.returnValue;
          e.currentTarget.returnValue = "";
          if (choice === "publish") publish();
        }}
      >
        <h1 id="publish-title">¿Publicar la nueva versión?</h1>
        <ul>
          {added > 0 && (
            <li>
              {added === 1 ? "1 pregunta nueva" : added + " preguntas nuevas"}
            </li>
          )}
          {changed > 0 && (
            <li>
              {changed === 1
                ? "1 pregunta modificada"
                : changed + " preguntas modificadas"}
            </li>
          )}
          {deleted > 0 && (
            <li>
              {deleted === 1
                ? "1 pregunta eliminada"
                : deleted + " preguntas eliminadas"}
            </li>
          )}
          {reordered && <li>Orden de las preguntas cambiado</li>}
        </ul>
        <p>
          Los visitantes verán la revisión {revision + 1} de inmediato. Las
          respuestas ya recibidas se conservan
          {deleted > 0 || retyped
            ? "; las de preguntas eliminadas o con otro tipo quedan en «Preguntas retiradas» del panel."
            : " y los resultados siguen acumulándose pregunta por pregunta."}
        </p>
        {unnamed > 0 && (
          <p>
            {unnamed === 1 ? "1 pregunta usa " : unnamed + " preguntas usan "}
            {nameMark} sin una de tipo Mozo antes. Se leerá «quien te atendió» y
            lo que respondan no contará por persona.
          </p>
        )}
        <form method="dialog">
          <button value="cancel" className="secondary" autoFocus>
            Seguir editando
          </button>
          <button value="publish" className="primary">
            Publicar cambios
          </button>
        </form>
      </dialog>
      <div className="sr-only" aria-live="polite">
        {said}
      </div>
    </div>
  );
}
