export type Question = {
  id: string;
  type: string;
  label: string;
  required: boolean;
  options?: string[];
};
export type Survey = { id: string; revision: number; questions: Question[] };
export type Answers = Record<string, string | number>;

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
          (q.type === "choice" &&
            Array.isArray(q.options) &&
            q.options.length >= 2 &&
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
    if (typeof value !== "string" || value.includes("\0")) return false;
    return q.type === "choice"
      ? q.options!.includes(value)
      : value.length <= 1000 && (!q.required || !!value.trim());
  });
}
