import { linkedTo, wording, type Answers, type Question } from "../model";

export type Entry = {
  survey_id: string;
  revision: number | null;
  created_at: string;
  answers: Answers | null;
  question_snapshot: Question[] | null;
  ratings?: number[];
  comment?: string;
};

/** Convierte las respuestas del formato original (solo valoraciones y comentario). */
export function normalize(row: Entry, legacy?: string[]): Entry {
  if (
    row.question_snapshot ||
    !row.ratings ||
    !Array.isArray(legacy) ||
    !legacy.every((label) => typeof label === "string")
  )
    return row;
  const ratings = row.ratings;
  const questions = legacy.map((label, i) => ({
    id: "legacy_" + i,
    type: i < ratings.length ? "rating" : "text",
    label,
    required: i < ratings.length,
  }));
  return {
    ...row,
    revision: 0,
    question_snapshot: questions,
    answers: Object.fromEntries(
      questions.map((q, i) => [q.id, ratings[i] ?? row.comment ?? ""]),
    ),
  };
}

export type Level = "prioridad" | "atencion" | "fortaleza" | "dato";
export type Recommendation = {
  level: Level;
  title: string;
  evidence: string;
  action: string;
};
/** Lo que una persona recibió en una de las preguntas que la nombran. */
export type Linked = {
  n: number;
  mean: number | null;
  options: { label: string; count: number }[];
};
export type Person = {
  name: string;
  visits: number;
  /** Media de todas las valoraciones que la nombran: cada visita cuenta una vez. */
  mean: number | null;
  scored: number;
  retired: boolean;
  /** En el mismo orden que las preguntas de `Team`. */
  linked: Linked[];
};
export type Team = {
  questions: { key: string; q: Question; retired: boolean }[];
  people: Person[];
};
/** Con menos visitas, la lectura de una persona es solo orientativa. */
export const fewVisits = 5;
export type Card = {
  key: string;
  q: Question;
  /** active: en la encuesta vigente · nueva: vigente y sin respuestas · retirada: solo en el historial. */
  status: "active" | "nueva" | "retirada";
  wordings: number;
  offered: number;
  n: number;
  mean: number | null;
  dist: number[];
  satisfied: number;
  low: number;
  delta: number | null;
  weight: number | null;
  bars: {
    label: string;
    count: number;
    share: number;
    overall: number | null;
    retired: boolean;
  }[];
  /** Jerarquías: una fila por opción, de la más a la menos valorada. */
  ranks: {
    label: string;
    count: number;
    /** Puesto medio (1 = siempre primera). */
    mean: number | null;
    /** Parte de las respuestas que la pusieron en primer lugar. */
    first: number;
    /** De 0 (siempre última) a 1 (siempre primera), para la barra. */
    score: number;
    retired: boolean;
  }[];
  comments: {
    text: string;
    at: string;
    overall: number | null;
    /** A quién nombraba la pregunta en esa visita. */
    about?: string;
  }[];
  terms: { term: string; count: number }[];
  /** Preguntas de mozo: una lectura por persona. */
  team: Team | null;
};
export type Bucket = { date: string; count: number; mean: number | null };

export const num = (n: number, digits = 1) =>
  n.toLocaleString("es", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
export const pct = (share: number) => Math.round(share * 100) + " %";

const average = (xs: number[]) =>
  xs.length ? xs.reduce((s, n) => s + n, 0) / xs.length : null;

function correlation(pairs: [number, number][]) {
  const mx = average(pairs.map((p) => p[0]))!,
    my = average(pairs.map((p) => p[1]))!;
  let xy = 0,
    xx = 0,
    yy = 0;
  for (const [x, y] of pairs) {
    xy += (x - mx) * (y - my);
    xx += (x - mx) ** 2;
    yy += (y - my) ** 2;
  }
  return xx && yy ? xy / Math.sqrt(xx * yy) : null;
}

const stop = new Set(
  "para pero como este esta esto esos esas estos estas porque cuando donde desde hasta sobre entre tiene tienen había habia fuera sería seria podría podria muy mucho mucha muchos muchas poco poca todo toda todos todas más mas menos algo nada casi solo sólo también tambien ellos ellas nosotros ustedes usted aunque mientras cada otro otra otros otras bien mejor estaba estaban están estan está ser fue fueron que los las una unos unas del con por sin hay les nos mis sus son era han así asi aquí aqui cuesta hace hacen gustaría gustaria".split(
    " ",
  ),
);

/** Hora de Perú (UTC−5, sin horario de verano) para agrupar por día local. */
const localDay = (iso: string) =>
  new Date(+new Date(iso) - 5 * 3600000).toISOString().slice(0, 10);

// Acciones sugeridas según el tema que nombra la pregunta; sirven también para preguntas nuevas.
const playbook: [RegExp, string][] = [
  [
    /espera|(?<!todo el )tiempo|demor|rapidez|tard/i,
    "Cronometra esa etapa durante una semana en las horas de mayor afluencia y acuerda con el equipo un tiempo objetivo visible.",
  ],
  [
    /amabil|trato|atenci|pendiente|equipo|personal|servicio/i,
    "Repasa con el equipo el saludo y el seguimiento en mesa, y revisa en qué turnos se concentran las notas bajas.",
  ],
  [
    /variedad|surtido|\bcarta\b|men[uú]/i,
    "Anota durante dos semanas qué piden que no tienes y qué casi no sale, y prueba con uno o dos cambios en la carta antes de ampliarla.",
  ],
  [
    /sabor|comida|caf[eé]|bebida|plato|calidad|temperatura|porci/i,
    "Revisa receta, temperatura y presentación de lo más pedido con una degustación interna antes del próximo fin de semana.",
  ],
  [
    /ambiente|limpi|m[uú]sica|ruido|espacio|mesa|local|decor/i,
    "Recorre el local en hora punta como lo haría un cliente: ruido, limpieza, temperatura y espacio entre mesas.",
  ],
  [
    /precio|valor|costo|cuenta|pag(?:ar|as|aste|o|ó)(?!\p{L})/iu,
    "Compara porciones y precios de los productos más pedidos y comunica mejor lo que incluye cada uno.",
  ],
];
const actionFor = (label: string) =>
  playbook.find(([pattern]) => pattern.test(label))?.[1] ??
  "Lee los comentarios de quienes puntuaron 1 o 2 y acuerda un cambio concreto para probar durante dos semanas.";

/**
 * Resume las respuestas por pregunta. Las preguntas se identifican por id y tipo,
 * de modo que una pregunta reescrita conserva su historial y una pregunta nueva
 * aparece en el panel en cuanto se publica.
 */
export function analyze(rows: Entry[], current: Question[], showEmpty = true) {
  const sorted = [...rows].sort((a, b) =>
    a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0,
  );
  const half = Math.floor(sorted.length / 2);
  const keyOf = (q: Question) => q.id + "|" + q.type;
  const live = new Map(current.map((q) => [keyOf(q), q]));
  // Redacción vigente de una pregunta, en neutro porque suma a todo el equipo.
  const shown = (q: Question): Question => {
    const now = live.get(keyOf(q)) ?? q;
    return { ...now, label: wording(now.label) };
  };

  type Group = {
    q: Question;
    labels: Set<string>;
    seen: Set<string>;
    offered: number;
    values: {
      v: string | number | string[];
      i: number;
      overall: number | null;
      at: string;
      about?: string;
    }[];
  };
  const groups = new Map<string, Group>();
  const group = (q: Question) => {
    const key = keyOf(q);
    let g = groups.get(key);
    if (!g) {
      g = {
        q: shown(q),
        labels: new Set(),
        seen: new Set(),
        offered: 0,
        values: [],
      };
      groups.set(key, g);
    }
    return g;
  };
  if (showEmpty) current.forEach(group);

  // Lo ligado a cada persona, por pregunta de mozo.
  type Tally = {
    questions: Map<string, Question>;
    people: Map<string, { visits: number; means: number[]; got: Got }>;
  };
  type Got = Map<string, (string | number)[]>;
  const teams = new Map<string, Tally>();
  const team = (q: Question) => {
    const key = keyOf(q);
    let t = teams.get(key);
    if (!t) teams.set(key, (t = { questions: new Map(), people: new Map() }));
    return t;
  };
  const measured = (q: Question) => q.type === "rating" || q.type === "choice";
  if (showEmpty)
    for (const s of current.filter((q) => q.type === "staff"))
      for (const q of linkedTo(current, s.id).filter(measured))
        team(s).questions.set(keyOf(q), shown(q));

  const overalls: (number | null)[] = [];
  sorted.forEach((row, i) => {
    const snapshot = row.question_snapshot ?? [];
    const scores = snapshot
      .filter((q) => q.type === "rating")
      .map((q) => row.answers?.[q.id])
      .filter((v): v is number => typeof v === "number");
    const overall = average(scores);
    overalls.push(overall);
    // Qué preguntas nombraban a quién se lee en la versión que respondió cada visita.
    const about = new Map<string, string>();
    for (const s of snapshot.filter((q) => q.type === "staff")) {
      const linked = linkedTo(snapshot, s.id);
      const t = team(s);
      for (const q of linked.filter(measured))
        t.questions.set(keyOf(q), shown(q));
      const name = row.answers?.[s.id];
      if (typeof name !== "string" || !name) continue;
      let person = t.people.get(name);
      if (!person)
        t.people.set(name, (person = { visits: 0, means: [], got: new Map() }));
      person.visits++;
      const notes: number[] = [];
      for (const q of linked) {
        about.set(q.id, name);
        const v = row.answers?.[q.id];
        if (!measured(q) || v === undefined || v === "" || Array.isArray(v))
          continue;
        const got = person.got.get(keyOf(q));
        if (got) got.push(v);
        else person.got.set(keyOf(q), [v]);
        if (q.type === "rating" && typeof v === "number") notes.push(v);
      }
      const mean = average(notes);
      if (mean !== null) person.means.push(mean);
    }
    for (const q of snapshot) {
      const g = group(q);
      // La redacción vigente manda; si la pregunta se retiró, vale la última conocida.
      g.q = shown(q);
      g.labels.add(q.label);
      q.options?.forEach((o) => g.seen.add(o));
      g.offered++;
      const v = row.answers?.[q.id];
      if (v !== undefined && v !== "")
        g.values.push({
          v,
          i,
          overall,
          at: row.created_at,
          about: about.get(q.id),
        });
    }
  });

  const cards: Card[] = Array.from(groups, ([key, g]) => {
    const { q, values } = g;
    const n = values.length;
    const card: Card = {
      key,
      q,
      status: !live.has(key) ? "retirada" : n ? "active" : "nueva",
      wordings: g.labels.size,
      offered: g.offered,
      n,
      mean: null,
      dist: [],
      satisfied: 0,
      low: 0,
      delta: null,
      weight: null,
      bars: [],
      ranks: [],
      comments: [],
      terms: [],
      team: null,
    };
    if (q.type === "rating") {
      const nums = values.filter(
        (x): x is typeof x & { v: number } => typeof x.v === "number",
      );
      card.mean = average(nums.map((x) => x.v));
      card.dist = [1, 2, 3, 4, 5].map(
        (score) => nums.filter((x) => x.v === score).length,
      );
      if (nums.length) {
        card.satisfied = (card.dist[3] + card.dist[4]) / nums.length;
        card.low = (card.dist[0] + card.dist[1]) / nums.length;
      }
      const early = nums.filter((x) => x.i < half).map((x) => x.v);
      const recent = nums.filter((x) => x.i >= half).map((x) => x.v);
      if (early.length >= 5 && recent.length >= 5)
        card.delta = average(recent)! - average(early)!;
      // Peso: cuánto acompaña esta nota al resto de valoraciones de la misma visita.
      const pairs: [number, number][] = [];
      for (const x of nums) {
        const snapshot = sorted[x.i].question_snapshot ?? [];
        const others = snapshot
          .filter((o) => o.type === "rating" && o.id !== q.id)
          .map((o) => sorted[x.i].answers?.[o.id])
          .filter((v): v is number => typeof v === "number");
        if (others.length) pairs.push([x.v, average(others)!]);
      }
      if (pairs.length >= 10) card.weight = correlation(pairs);
    } else if (q.type === "choice") {
      const options = [...(q.options ?? [])];
      for (const o of [...g.seen, ...values.map((x) => String(x.v))])
        if (!options.includes(o)) options.push(o);
      card.bars = options.map((label) => {
        const chosen = values.filter((x) => x.v === label);
        return {
          label,
          count: chosen.length,
          share: n ? chosen.length / n : 0,
          overall: average(
            chosen.map((x) => x.overall).filter((v): v is number => v !== null),
          ),
          retired: !(q.options ?? []).includes(label),
        };
      });
    } else if (q.type === "ranking") {
      const lists = values
        .map((x) => x.v)
        .filter((v): v is string[] => Array.isArray(v));
      const options = [...(q.options ?? [])];
      for (const o of [...g.seen, ...lists.flat()])
        if (!options.includes(o)) options.push(o);
      card.ranks = options
        .map((label) => {
          // Solo cuentan las respuestas que tuvieron esa opción delante.
          const with_ = lists.filter((list) => list.includes(label));
          const places = with_.map((list) => list.indexOf(label) + 1);
          return {
            label,
            count: with_.length,
            mean: average(places),
            first: with_.length
              ? places.filter((p) => p === 1).length / with_.length
              : 0,
            score:
              average(
                with_.map((list) =>
                  list.length > 1
                    ? 1 - list.indexOf(label) / (list.length - 1)
                    : 1,
                ),
              ) ?? 0,
            retired: !(q.options ?? []).includes(label),
          };
        })
        .sort((a, b) => (a.mean ?? 99) - (b.mean ?? 99));
    } else if (q.type === "staff") {
      const t = team(q);
      const order = current.map(keyOf);
      const place = (k: string) =>
        order.includes(k) ? order.indexOf(k) : order.length;
      const questions = Array.from(t.questions, ([key, q]) => ({
        key,
        q,
        retired: !live.has(key),
      })).sort((a, b) => place(a.key) - place(b.key));
      // El orden es el de la encuesta, nunca el de las notas.
      const names = [...(q.options ?? [])];
      for (const o of [...g.seen, ...t.people.keys()])
        if (!names.includes(o)) names.push(o);
      card.team = {
        questions,
        people: names.map((name) => {
          const person = t.people.get(name);
          return {
            name,
            visits: person?.visits ?? 0,
            mean: average(person?.means ?? []),
            scored: person?.means.length ?? 0,
            retired: !(q.options ?? []).includes(name),
            linked: questions.map(({ key, q }) => {
              const got = person?.got.get(key) ?? [];
              const options = [...(q.options ?? [])];
              for (const o of got.map(String))
                if (q.type === "choice" && !options.includes(o))
                  options.push(o);
              return {
                n: got.length,
                mean: average(got.filter((v) => typeof v === "number")),
                options: options.map((label) => ({
                  label,
                  count: got.filter((v) => v === label).length,
                })),
              };
            }),
          };
        }),
      };
    } else {
      card.comments = values
        .map((x) => ({
          text: String(x.v).trim(),
          at: x.at,
          overall: x.overall,
          about: x.about,
        }))
        .filter((c) => c.text)
        .sort(
          (a, b) =>
            (a.overall ?? 9) - (b.overall ?? 9) || (a.at < b.at ? 1 : -1),
        );
      const counts = new Map<string, number>();
      for (const c of card.comments) {
        const words = c.text.toLowerCase().match(/\p{L}{4,}/gu) ?? [];
        for (const w of new Set(words))
          if (!stop.has(w)) counts.set(w, (counts.get(w) ?? 0) + 1);
      }
      card.terms = Array.from(counts, ([term, count]) => ({ term, count }))
        .filter((t) => t.count >= 2)
        .sort((a, b) => b.count - a.count)
        .slice(0, 8);
    }
    return card;
  });

  // Serie temporal: por día hasta 45 días de recorrido, después por semana.
  const buckets: Bucket[] = [];
  let weekly = false;
  if (sorted.length) {
    const first = localDay(sorted[0].created_at);
    const last = localDay(sorted[sorted.length - 1].created_at);
    const span = (+new Date(last) - +new Date(first)) / 86400000;
    weekly = span > 45;
    const step = weekly ? 7 : 1;
    const slot = (day: string) =>
      Math.floor((+new Date(day) - +new Date(first)) / 86400000 / step);
    const sums: { count: number; scores: number[] }[] = Array.from(
      { length: slot(last) + 1 },
      () => ({ count: 0, scores: [] }),
    );
    sorted.forEach((row, i) => {
      const s = sums[slot(localDay(row.created_at))];
      s.count++;
      if (overalls[i] !== null) s.scores.push(overalls[i]!);
    });
    sums.forEach((s, i) =>
      buckets.push({
        date: new Date(+new Date(first) + i * step * 86400000)
          .toISOString()
          .slice(0, 10),
        count: s.count,
        mean: average(s.scores),
      }),
    );
  }

  const scored = overalls.filter((v): v is number => v !== null);
  const earlyAll = overalls
    .slice(0, half)
    .filter((v): v is number => v !== null);
  const recentAll = overalls.slice(half).filter((v): v is number => v !== null);
  const totals = {
    responses: sorted.length,
    mean: average(scored),
    satisfied: scored.length
      ? scored.filter((v) => v >= 4).length / scored.length
      : null,
    delta:
      earlyAll.length >= 5 && recentAll.length >= 5
        ? average(recentAll)! - average(earlyAll)!
        : null,
    weekly,
  };
  return { cards, buckets, totals, recs: recommend(cards, sorted.length) };
}

const rank: Record<Level, number> = {
  prioridad: 0,
  atencion: 1,
  fortaleza: 2,
  dato: 3,
};

function recommend(cards: Card[], total: number): Recommendation[] {
  const out: (Recommendation & { score: number; person?: true })[] = [];
  const name = (c: Card) => "«" + c.q.label + "»";
  const ratings = cards.filter(
    (c) => c.status === "active" && c.mean !== null && c.n >= 5,
  );

  for (const c of ratings) {
    const mean = c.mean!;
    const impact = 5 - mean + Math.max(0, c.weight ?? 0);
    const basis =
      "Media de " +
      num(mean) +
      " sobre 5 en " +
      c.n +
      " valoraciones; " +
      pct(c.low) +
      " puntuó 1 o 2.";
    if (mean < 3.5 || c.low >= 0.25)
      out.push({
        level: "prioridad",
        title: name(c) + " es lo que más resta",
        evidence:
          basis +
          (c.delta !== null && c.delta <= -0.3
            ? " Además bajó " +
              num(-c.delta) +
              " puntos en la segunda mitad del periodo."
            : ""),
        action: actionFor(c.q.label),
        score: impact + 2,
      });
    else if (c.delta !== null && c.delta <= -0.3)
      out.push({
        level: "atencion",
        title: name(c) + " está bajando",
        evidence:
          "Pasó de " +
          num(mean - c.delta / 2) +
          " a " +
          num(mean + c.delta / 2) +
          " entre la primera y la segunda mitad del periodo.",
        action:
          "Averigua qué cambió en esas fechas (turnos, carta, proveedores) antes de que la caída se consolide. " +
          actionFor(c.q.label),
        score: impact + 1,
      });
    else if (mean < 4)
      out.push({
        level: "atencion",
        title: name(c) + " tiene margen de mejora",
        evidence: basis,
        action: actionFor(c.q.label),
        score: impact,
      });
    if (c.delta !== null && c.delta >= 0.3)
      out.push({
        level: "fortaleza",
        title: name(c) + " está mejorando",
        evidence:
          "Subió " +
          num(c.delta) +
          " puntos entre la primera y la segunda mitad del periodo.",
        action:
          "Identifica qué cambió y conviértelo en práctica habitual del equipo.",
        score: c.delta,
      });
  }

  const best = [...ratings].sort((a, b) => b.mean! - a.mean!)[0];
  if (best && best.mean! >= 4.3)
    out.push({
      level: "fortaleza",
      title: name(best) + " sostiene la experiencia",
      evidence:
        "Media de " +
        num(best.mean!) +
        " sobre 5; " +
        pct(best.satisfied) +
        " la puntuó con 4 o 5.",
      action:
        "Cuida lo que la hace funcionar y úsala como referencia al formar al equipo.",
      score: best.mean!,
    });

  const driver = [...ratings]
    .filter((c) => c.weight !== null)
    .sort((a, b) => b.weight! - a.weight!)[0];
  if (driver && driver.weight! >= 0.45 && ratings.length >= 3)
    out.push({
      level: "dato",
      title: name(driver) + " es la que más pesa en la visita",
      evidence:
        "Es la valoración que más se mueve junto con el resto: cuando sube o baja, la visita completa suele acompañarla.",
      action:
        driver.mean! < 4
          ? "Mejorarla debería rendir más que cualquier otro cambio: empieza por aquí."
          : "Protégela: un tropiezo aquí arrastra la percepción de todo lo demás.",
      score: driver.weight!,
    });

  for (const c of cards.filter(
    (c) => c.status === "active" && c.q.type === "choice" && c.n >= 5,
  )) {
    const rest = (label: string) => {
      const others = c.bars.filter(
        (b) => b.label !== label && b.overall !== null,
      );
      const weight = others.reduce((s, b) => s + b.count, 0);
      return weight
        ? others.reduce((s, b) => s + b.overall! * b.count, 0) / weight
        : null;
    };
    const unhappy = c.bars
      .filter(
        (b) => b.count >= 3 && b.overall !== null && rest(b.label) !== null,
      )
      .map((b) => ({ b, gap: rest(b.label)! - b.overall! }))
      .sort((a, b) => b.gap - a.gap)[0];
    if (unhappy && unhappy.gap >= 0.5)
      out.push({
        level: unhappy.gap >= 1 ? "prioridad" : "atencion",
        title:
          "Quienes eligen «" + unhappy.b.label + "» salen menos satisfechos",
        evidence:
          "En " +
          name(c) +
          ", esas " +
          unhappy.b.count +
          " visitas valoran la experiencia con " +
          num(unhappy.b.overall!) +
          " frente a " +
          num(unhappy.b.overall! + unhappy.gap) +
          " del resto.",
        action:
          "Revisa caso por caso qué ocurrió en esas visitas y define cómo debe responder el equipo cuando se repita.",
        score: unhappy.gap + 1,
      });
    const leader = [...c.bars].sort((a, b) => b.count - a.count)[0];
    const second = [...c.bars].sort((a, b) => b.count - a.count)[1];
    if (
      leader &&
      leader.share >= 0.3 &&
      leader.count > (second?.count ?? 0) &&
      leader !== unhappy?.b
    )
      out.push({
        level: "dato",
        title: "«" + leader.label + "» es la respuesta más frecuente",
        evidence:
          "En " +
          name(c) +
          ", la eligieron " +
          leader.count +
          " de " +
          c.n +
          " (" +
          pct(leader.share) +
          ").",
        action: playbook.some(([p]) => p.test(leader.label))
          ? actionFor(leader.label)
          : "Comenta el resultado con el equipo y decide si pide un cambio o confirma lo que ya funciona.",
        score: leader.share,
      });
  }

  // Personas: solo se avisa con suficientes visitas a ambos lados, y sin culpar.
  for (const c of cards) {
    if (c.status !== "active" || !c.team) continue;
    for (const p of c.team.people) {
      const others = c.team.people.filter((o) => o !== p && o.mean !== null);
      const scored = others.reduce((s, o) => s + o.scored, 0);
      if (p.retired || p.scored < fewVisits || scored < fewVisits) continue;
      const rest = others.reduce((s, o) => s + o.mean! * o.scored, 0) / scored;
      const gap = p.mean! - rest;
      if (Math.abs(gap) < 0.5 - 1e-9) continue;
      const below = gap < 0;
      out.push({
        level: below ? "atencion" : "fortaleza",
        title:
          "Las visitas que atendió " +
          p.name +
          " puntúan " +
          (below ? "más bajo" : "más alto") +
          " que las del resto",
        evidence:
          "En las valoraciones que nombran a quien atendió, la media es " +
          num(p.mean!) +
          " en " +
          p.scored +
          " visitas suyas, frente a " +
          num(rest) +
          " en " +
          scored +
          " del resto del equipo.",
        action: below
          ? "Antes de sacar conclusiones, conversa con " +
            p.name +
            " y mira en qué turnos trabajó y cuántas mesas tuvo a la vez: la diferencia puede venir de la carga y no de la persona."
          : "Pregunta a " +
            p.name +
            " qué le funciona en la mesa y compártelo con el equipo. Mira también sus turnos y su carga de mesas: pueden explicar parte de la diferencia.",
        score: Math.abs(gap),
        person: true,
      });
    }
  }

  for (const c of cards.filter(
    (c) => c.status === "active" && c.q.type === "ranking" && c.n >= 5,
  )) {
    const live = c.ranks.filter((r) => !r.retired && r.mean !== null);
    const top = live[0],
      second = live[1],
      bottom = live[live.length - 1];
    if (top && second && top.mean! < second.mean!)
      out.push({
        level: "dato",
        title: "Lo que más valoran tus visitantes: «" + top.label + "»",
        evidence:
          "En " +
          name(c) +
          ", " +
          pct(top.first) +
          " de " +
          top.count +
          " respuestas la pusieron en primer lugar; su puesto medio es " +
          num(top.mean!) +
          " de " +
          live.length +
          ". Al final quedó «" +
          bottom.label +
          "», con " +
          num(bottom.mean!) +
          ".",
        action:
          "Cuida «" +
          top.label +
          "» antes que nada cuando hagas cambios: es lo que tus visitantes ponen primero. Conversa con el equipo si «" +
          bottom.label +
          "» necesita mejorar o simplemente importa menos.",
        score: top.first,
      });
  }

  for (const c of cards.filter(
    (c) => c.status === "active" && c.q.type === "text" && c.terms.length,
  )) {
    const top = c.terms.filter((t) => t.count >= 3).slice(0, 4);
    if (top.length)
      out.push({
        level: "dato",
        title: "Los comentarios repiten: " + top.map((t) => t.term).join(", "),
        evidence:
          top.map((t) => "«" + t.term + "» aparece en " + t.count).join("; ") +
          " de " +
          c.comments.length +
          " comentarios.",
        action:
          "Lee esos comentarios completos: suelen explicar el porqué de las notas bajas.",
        score: top[0].count / c.comments.length,
      });
  }

  for (const c of cards.filter(
    (c) => c.status === "active" && !c.q.required && c.offered >= 10,
  ))
    if (c.n / c.offered < 0.25)
      out.push({
        level: "dato",
        title:
          c.q.type === "staff"
            ? "Pocas visitas dicen quién las atendió"
            : "Pocas personas responden " + name(c),
        evidence:
          "Solo " +
          c.n +
          " de " +
          c.offered +
          " visitas (" +
          pct(c.n / c.offered) +
          ") la contestaron.",
        action:
          c.q.type === "staff"
            ? "Pide al equipo que diga su nombre al recibir la mesa o que lo lleve a la vista: así las opiniones llegan a quien corresponde."
            : "Acórtala, hazla más concreta o cámbiala por una pregunta de opciones desde el editor.",
        score: 0,
      });

  out.sort((a, b) => rank[a.level] - rank[b.level] || b.score - a.score);
  const seen = new Set<string>();
  return (
    out
      .filter((r) => !seen.has(r.title) && seen.add(r.title))
      // El tope no calla lo que se sabe de una persona.
      .filter((r, i) => i < 7 || r.person)
      .map(({ score: _score, person: _person, ...r }) => r)
      .concat(
        total > 0 && total < 15
          ? [
              {
                level: "dato" as const,
                title: "Todavía hay pocas respuestas",
                evidence:
                  "Con " +
                  total +
                  " encuestas, las conclusiones son orientativas.",
                action:
                  "Invita a responder al entregar la cuenta; con unas 30 respuestas las tendencias empiezan a ser fiables.",
              },
            ]
          : [],
      )
  );
}

/** Frase de diagnóstico que encabeza el panel. */
export function diagnosis(cards: Card[]) {
  const ratings = cards
    .filter((c) => c.status === "active" && c.mean !== null && c.n >= 3)
    .sort((a, b) => b.mean! - a.mean!);
  if (!ratings.length) return null;
  const best = ratings[0],
    worst = ratings[ratings.length - 1];
  if (ratings.length === 1 || best.mean! - worst.mean! < 0.3)
    return { best, worst: null };
  return { best, worst };
}
