export type Question = {
  id: string;
  /**
   * rating · choice · ranking · text · staff.
   * En `staff` las opciones son los nombres del personal: se elige a quien
   * atendió y las preguntas que siguen pueden nombrarlo con {nombre}.
   */
  type: string;
  label: string;
  required: boolean;
  options?: string[];
};
export type Survey = { id: string; revision: number; questions: Question[] };
/** Una jerarquía se guarda como la lista de sus opciones, de la más a la menos valorada. */
export type Answers = Record<string, string | number | string[]>;
export const rankingSize = { min: 3, max: 8 };
/** Tipos de pregunta que llevan una lista de opciones. */
export const listed = (type: string) =>
  type === "choice" || type === "ranking" || type === "staff";

/** Lugar que ocupa, en el texto de una pregunta, el nombre de quien atendió. */
export const nameMark = "{nombre}";
const sentenceStart = /(^|[.!?]\s+)[¿¡«]*$/;

/**
 * Texto de una pregunta en trozos alternos: los pares son texto fijo y los
 * impares, el nombre. Si no se eligió a nadie se lee en neutro («quien te
 * atendió»), que es también como la muestra el panel al sumar a todo el equipo.
 */
export function pieces(label: string, name?: string) {
  const text = label.split(nameMark);
  return text.flatMap((part, i) =>
    i === text.length - 1
      ? [part]
      : [
          part,
          name ??
            (sentenceStart.test(part)
              ? "Quien te atendió"
              : "quien te atendió"),
        ],
  );
}
export const wording = (label: string, name?: string) =>
  pieces(label, name).join("");

/** La pregunta de personal que da nombre a la pregunta `index`: la más cercana de las anteriores. */
export function staffFor(qs: Question[], index: number) {
  return qs[index]?.label.includes(nameMark)
    ? qs.slice(0, index).findLast((q) => q.type === "staff")
    : undefined;
}
/** El nombre que toca decir en la pregunta `index`, si el visitante lo eligió. */
export function nameFor(qs: Question[], index: number, answers: Answers) {
  const staff = staffFor(qs, index);
  const name = staff && answers[staff.id];
  return typeof name === "string" ? name : undefined;
}
/** Las preguntas que nombran a la persona elegida en la pregunta de personal `id`. */
export const linkedTo = (qs: Question[], id: string) =>
  qs.filter((_, i) => staffFor(qs, i)?.id === id);

export function validQuestions(qs: Question[]) {
  return (
    Array.isArray(qs) &&
    qs.length > 0 &&
    qs.length <= 40 &&
    qs.some((q) => q.required) &&
    new Set(qs.map((q) => q.id)).size === qs.length &&
    qs.every(
      (q) =>
        typeof q.id === "string" &&
        /^[a-z][a-z0-9_]{0,49}$/.test(q.id) &&
        q.id !== "constructor" &&
        typeof q.label === "string" &&
        q.label.trim() &&
        typeof q.required === "boolean" &&
        (q.type === "rating" ||
          q.type === "text" ||
          (listed(q.type) &&
            Array.isArray(q.options) &&
            q.options.length >= (q.type === "ranking" ? rankingSize.min : 2) &&
            (q.type !== "ranking" || q.options.length <= rankingSize.max) &&
            new Set(q.options).size === q.options.length &&
            q.options.every(
              (x) => typeof x === "string" && x.trim() && x.length <= 200,
            ))),
    )
  );
}

export function validAnswers(qs: Question[], answers: Answers) {
  if (
    !answers ||
    typeof answers !== "object" ||
    Array.isArray(answers) ||
    Object.keys(answers).some((k) => !qs.some((q) => q.id === k))
  )
    return false;
  return qs.every((q) => {
    if (!Object.hasOwn(answers, q.id)) return !q.required;
    const value = answers[q.id];
    if (q.type === "rating")
      return (
        typeof value === "number" &&
        Number.isInteger(value) &&
        value >= 1 &&
        value <= 5
      );
    if (q.type === "ranking")
      return (
        Array.isArray(value) &&
        value.length === q.options!.length &&
        value.every((x) => typeof x === "string") &&
        q.options!.every((o) => value.includes(o))
      );
    if (typeof value !== "string" || value.includes("\0")) return false;
    return q.type === "text"
      ? value.length <= 1000 && (!q.required || !!value.trim())
      : q.options!.includes(value);
  });
}
