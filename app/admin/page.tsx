import Link from "next/link";
import { requireAdmin } from "./auth";
import Shell, { Olive, SymbolIcon } from "./shell";
import Trend from "./trend";
import { listResponses, listSurveys } from "./store";
import {
  analyze,
  diagnosis,
  fewVisits,
  num,
  pct,
  type Card,
  type Level,
  type Linked,
  type Person,
} from "./analysis";
import type { Question } from "../model";

const levels: Record<Level, string> = {
  prioridad: "Prioridad",
  atencion: "Atención",
  fortaleza: "Fortaleza",
  dato: "Dato",
};
const day = (iso: string) =>
  new Date(iso).toLocaleDateString("es", {
    day: "numeric",
    month: "short",
    timeZone: "America/Lima",
  });
// Para citar una pregunta dentro de una frase.
const inline = (label: string) =>
  /^[¿¡]/.test(label)
    ? "«" + label + "»"
    : label[0].toLowerCase() + label.slice(1);
const change = (delta: number) =>
  Math.abs(delta) < 0.05
    ? "Sin cambios"
    : (delta > 0 ? "Sube " : "Baja ") + num(Math.abs(delta));

function Notes({ c }: { c: Card }) {
  return (
    <p className="muted">
      {c.status === "nueva"
        ? "Pregunta nueva. Sus resultados aparecerán aquí con las próximas respuestas."
        : c.n + " de " + c.offered + " visitas respondieron"}
      {c.status !== "nueva" && !c.q.required && " (opcional)"}
      {c.wordings > 1 &&
        ". Se reescribió " +
          (c.wordings - 1) +
          (c.wordings === 2 ? " vez" : " veces") +
          "; el historial se conserva"}
    </p>
  );
}

function Likert({ cards }: { cards: Card[] }) {
  return (
    <ul className="likert">
      {cards.map((c) => (
        <li key={c.key}>
          <div className="likert-q">
            <h3>{c.q.label}</h3>
            <Notes c={c} />
          </div>
          {c.n ? (
            <>
              <div
                className="stack"
                role="img"
                aria-label={c.dist
                  .map((count, i) => count + " visitas puntuaron " + (i + 1))
                  .join(", ")}
              >
                {c.dist.map(
                  (count, i) =>
                    count > 0 && (
                      <span
                        key={i}
                        className={"s" + (i + 1)}
                        style={{ flexGrow: count }}
                        data-tip={
                          "Nota " +
                          (i + 1) +
                          ": " +
                          count +
                          " (" +
                          pct(count / c.n) +
                          ")"
                        }
                      >
                        <b>{pct(count / c.n)}</b>
                      </span>
                    ),
                )}
              </div>
              <div className="likert-mean">
                <strong>{num(c.mean!)}</strong>
                {c.delta !== null && (
                  <small className={c.delta <= -0.3 ? "down" : ""}>
                    {change(c.delta)}
                  </small>
                )}
              </div>
            </>
          ) : (
            <div className="stack empty" />
          )}
        </li>
      ))}
    </ul>
  );
}

function Choice({ c }: { c: Card }) {
  return (
    <article className="card">
      <h3>{c.q.label}</h3>
      <Notes c={c} />
      <table className="bars">
        <thead>
          <tr>
            <th scope="col">Opción</th>
            <th scope="col">Respuestas</th>
            <th
              scope="col"
              title="Satisfacción media de quienes eligieron la opción"
            >
              Satisf.
            </th>
          </tr>
        </thead>
        <tbody>
          {c.bars.map((b) => (
            <tr key={b.label}>
              <th scope="row">
                {b.label}
                {b.retired && <small> (opción retirada)</small>}
                <i style={{ width: b.share * 100 + "%" }} />
              </th>
              <td>
                {b.count}
                <small> · {pct(b.share)}</small>
              </td>
              <td>{b.overall === null ? "—" : num(b.overall)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </article>
  );
}

function Ranking({ c }: { c: Card }) {
  const size = c.q.options?.length ?? c.ranks.length;
  return (
    <article className="card">
      <h3>{c.q.label}</h3>
      <Notes c={c} />
      <table className="bars">
        <thead>
          <tr>
            <th scope="col">De más a menos valorada</th>
            <th
              scope="col"
              title="Respuestas que pusieron la opción en primer lugar"
            >
              1.er lugar
            </th>
            <th
              scope="col"
              title={
                "Puesto medio: 1 es siempre primera y " +
                size +
                " siempre última"
              }
            >
              Puesto
            </th>
          </tr>
        </thead>
        <tbody>
          {c.ranks.map((r) => (
            <tr key={r.label}>
              <th scope="row">
                {r.label}
                {r.retired && <small> (opción retirada)</small>}
                <i style={{ width: r.score * 100 + "%" }} />
              </th>
              <td>{r.count ? pct(r.first) : "—"}</td>
              <td>
                {r.mean === null ? "—" : num(r.mean)}
                {r.mean !== null && <small> de {size}</small>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </article>
  );
}

const visits = (n: number) => n + (n === 1 ? " visita" : " visitas");

function Measure({ q, got, of }: { q: Question; got: Linked; of: Person }) {
  if (!got.n) return <span className="muted">Sin respuestas</span>;
  // Solo se aclara cuántas respondieron si no fueron todas sus visitas.
  const partial = got.n !== of.visits && (
    <small className="muted">
      {got.n} de {visits(of.visits)}
    </small>
  );
  if (q.type === "rating")
    return (
      <div className="person-mean">
        <strong>{num(got.mean!)}</strong>
        <small> de 5</small>
        <span className="track" aria-hidden="true">
          <i style={{ width: ((got.mean! - 1) / 4) * 100 + "%" }} />
        </span>
        {partial}
      </div>
    );
  return (
    <>
      <ul className="split">
        {got.options.map((o) => (
          <li key={o.label}>
            <span>{o.label}</span>
            <b>{o.count}</b>
            <span className="track" aria-hidden="true">
              <i style={{ width: (o.count / got.n) * 100 + "%" }} />
            </span>
          </li>
        ))}
      </ul>
      {partial}
    </>
  );
}

function Team({ c }: { c: Card }) {
  const { questions, people } = c.team!;
  const unnamed = c.offered - c.n;
  const title = (x: (typeof questions)[number]) => (
    <>
      {x.q.label}
      {x.retired && <small> (pregunta retirada)</small>}
    </>
  );
  return (
    <article className="card team">
      <h3>{c.q.label}</h3>
      <Notes c={c} />
      {c.n > 0 && (
        // En el teléfono cada fila pasa a ser un bloque; los roles conservan la tabla.
        <table role="table" className="people">
          <thead role="rowgroup">
            <tr role="row">
              <th role="columnheader" scope="col">
                Persona
              </th>
              {questions.map((x) => (
                <th
                  key={x.key}
                  role="columnheader"
                  scope="col"
                  className={x.q.type}
                >
                  {title(x)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody role="rowgroup">
            {people.map((p) => (
              <tr
                key={p.name}
                role="row"
                className={p.visits < fewVisits ? "few" : undefined}
              >
                <th role="rowheader" scope="row">
                  <span className="person">{p.name}</span>
                  {p.retired && <small> (ya no está en la lista)</small>}
                  <span className="muted">
                    {p.visits ? visits(p.visits) : "Aún sin visitas"}
                    {p.visits > 0 &&
                      p.visits < fewVisits &&
                      ". Son pocas para sacar conclusiones"}
                  </span>
                </th>
                {questions.map((x, i) => (
                  <td key={x.key} role="cell" className={x.q.type}>
                    {p.visits > 0 && (
                      <>
                        <span className="cell-q" aria-hidden="true">
                          {title(x)}
                        </span>
                        <Measure q={x.q} got={p.linked[i]} of={p} />
                      </>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {c.n > 0 && (
        <p className="muted method">
          {questions.length === 0 &&
            "Ninguna pregunta nombra a quien atendió. Desde el editor puedes ligarlas con {nombre}. "}
          {unnamed > 0 &&
            (unnamed === 1
              ? "La visita sin nombre cuenta en el resto de los resultados, pero no aquí. "
              : "Las " +
                unnamed +
                " visitas sin nombre cuentan en el resto de los resultados, pero no aquí. ")}
          Las personas van en el orden de la encuesta. Una diferencia pequeña
          puede deberse al turno o a la carga de mesas.
        </p>
      )}
    </article>
  );
}

function Comments({ c }: { c: Card }) {
  const quote = (m: Card["comments"][number], i: number) => (
    <blockquote key={i}>
      <p>{m.text}</p>
      <footer>
        {day(m.at)}
        {m.about && ". Sobre " + m.about}
        {m.overall !== null && ". Valoró la visita con " + num(m.overall)}
      </footer>
    </blockquote>
  );
  return (
    <article className="card comments">
      <h3>{c.q.label}</h3>
      <Notes c={c} />
      {c.terms.length > 0 && (
        <p className="terms">
          Lo que más se repite:{" "}
          {c.terms.map((t) => (
            <span key={t.term}>
              {t.term} <b>{t.count}</b>
            </span>
          ))}
        </p>
      )}
      {c.comments.length > 0 && (
        <>
          <p className="muted">
            Primero, los comentarios de las visitas peor valoradas.
          </p>
          <div className="quotes">{c.comments.slice(0, 6).map(quote)}</div>
          {c.comments.length > 6 && (
            <details>
              <summary>
                Ver los otros {c.comments.length - 6} comentarios
              </summary>
              <div className="quotes">{c.comments.slice(6).map(quote)}</div>
            </details>
          )}
        </>
      )}
    </article>
  );
}

function Detail({ cards }: { cards: Card[] }) {
  const ratings = cards.filter((c) => c.q.type === "rating");
  const teams = cards.filter((c) => c.team);
  const choices = cards.filter((c) => c.q.type === "choice");
  const rankings = cards.filter((c) => c.q.type === "ranking");
  const texts = cards.filter((c) => c.q.type === "text");
  return (
    <>
      {ratings.length > 0 && (
        <section>
          <div className="section-head">
            <h2>Valoraciones</h2>
            <ol className="legend" aria-label="Escala de notas">
              {["Muy insatisfecho", "", "", "", "Muy satisfecho"].map(
                (text, i) => (
                  <li key={i}>
                    <i className={"s" + (i + 1)} />
                    {i + 1}
                    {text && " " + text}
                  </li>
                ),
              )}
            </ol>
          </div>
          <Likert
            cards={[...ratings].sort((a, b) => (a.mean ?? 9) - (b.mean ?? 9))}
          />
        </section>
      )}
      {teams.length > 0 && (
        <section>
          <h2>Atención por persona</h2>
          <div className="teams">
            {teams.map((c) => (
              <Team key={c.key} c={c} />
            ))}
          </div>
        </section>
      )}
      {choices.length > 0 && (
        <section>
          <h2>Preguntas de opción</h2>
          <div className="cards">
            {choices.map((c) => (
              <Choice key={c.key} c={c} />
            ))}
          </div>
        </section>
      )}
      {rankings.length > 0 && (
        <section>
          <h2>Jerarquías</h2>
          <div className="cards">
            {rankings.map((c) => (
              <Ranking key={c.key} c={c} />
            ))}
          </div>
        </section>
      )}
      {texts.length > 0 && (
        <section>
          <h2>Comentarios</h2>
          {texts.map((c) => (
            <Comments key={c.key} c={c} />
          ))}
        </section>
      )}
    </>
  );
}

export default async function Dashboard({
  searchParams,
}: {
  searchParams: Promise<{ survey?: string; rev?: string; days?: string }>;
}) {
  const db = await requireAdmin();
  const params = await searchParams;
  const surveys = await listSurveys(db);
  const selected =
    surveys.find((s) => s.id === params.survey) ??
    surveys.find((s) => s.active) ??
    surveys[0];
  if (!selected)
    return (
      <Shell section="resultados">
        <h1>Resultados</h1>
        <p>
          Todavía no hay ninguna encuesta en la base de datos. Ejecuta
          supabase/setup.sql para crearla.
        </p>
      </Shell>
    );
  const days = ["7", "30", "90"].includes(params.days ?? "")
    ? Number(params.days)
    : 0;
  const all = await listResponses(db, selected, days);
  const revisions = Array.from(
    new Set([selected.revision, ...all.map((r) => r.revision ?? 0)]),
  ).sort((a, b) => b - a);
  const rev =
    params.rev && params.rev !== "all" && revisions.includes(Number(params.rev))
      ? Number(params.rev)
      : null;
  const rows = all.filter((r) => rev === null || (r.revision ?? 0) === rev);
  const current =
    Array.isArray(selected.questions) &&
    typeof selected.questions[0] === "object"
      ? selected.questions
      : [];
  const { cards, buckets, totals, recs } = analyze(
    rows,
    current,
    rev === null || rev === selected.revision,
  );
  const active = cards.filter((c) => c.status !== "retirada");
  const retired = cards.filter((c) => c.status === "retirada");
  const summary = diagnosis(cards);

  return (
    <Shell section="resultados">
      <div className="page-head">
        <div>
          <p className="eyebrow">Experiencia de visita</p>
          <h1>
            Resultados de <em>las encuestas</em>
          </h1>
        </div>
      </div>
      <form className="filters" action="/admin">
        {surveys.length > 1 && (
          <label>
            Encuesta
            <select name="survey" defaultValue={selected.id}>
              {surveys.map((s) => (
                <option key={s.id}>{s.id}</option>
              ))}
            </select>
          </label>
        )}
        <label>
          Periodo
          <select name="days" defaultValue={days}>
            <option value="0">Todo el historial</option>
            {[7, 30, 90].map((n) => (
              <option key={n} value={n}>
                Últimos {n} días
              </option>
            ))}
          </select>
        </label>
        <label>
          Versión
          <select name="rev" defaultValue={rev ?? "all"}>
            <option value="all">Todas</option>
            {revisions.map((n) => (
              <option key={n} value={n}>
                {n === 0 ? "Original" : "Revisión " + n}
                {n === selected.revision ? " (vigente)" : ""}
              </option>
            ))}
          </select>
        </label>
        <button className="primary">
          <SymbolIcon name="filter" />
          Aplicar
        </button>
      </form>

      {rows.length === 0 ? (
        <section className="empty-state">
          <h2>Aún no hay respuestas en esta selección</h2>
          <p>
            Amplía el periodo o comparte la encuesta con tus visitantes. Los
            resultados y las recomendaciones aparecerán aquí en cuanto lleguen.
          </p>
        </section>
      ) : (
        <>
          <section className="lede">
            <dl className="metrics">
              <div>
                <dt>
                  <SymbolIcon name="form" />
                  Encuestas recibidas
                </dt>
                <dd>{rows.length.toLocaleString("es")}</dd>
              </div>
              <div>
                <dt>
                  <SymbolIcon name="star" />
                  Satisfacción media
                </dt>
                <dd>
                  {totals.mean === null ? "—" : num(totals.mean)}
                  <small> de 5</small>
                </dd>
              </div>
              <div>
                <dt>
                  <SymbolIcon name="heart" />
                  Visitas satisfechas
                </dt>
                <dd>
                  {totals.satisfied === null ? "—" : pct(totals.satisfied)}
                </dd>
                <dd className="hint">con media de 4 o más</dd>
              </div>
              <div>
                <dt>
                  <SymbolIcon name="trend" />
                  Evolución
                </dt>
                <dd>{totals.delta === null ? "—" : change(totals.delta)}</dd>
                <dd className="hint">
                  segunda mitad del periodo frente a la primera
                </dd>
              </div>
            </dl>
          </section>

          <div className={buckets.length > 1 ? "overview" : "overview single"}>
            {buckets.length > 1 && (
              <section className="plot-panel">
                <h2>Evolución</h2>
                <div className="series">
                  <span>Satisfacción</span>
                  <span>Respuestas</span>
                </div>
                <Trend buckets={buckets} weekly={totals.weekly} />
              </section>
            )}

            <aside className="reading">
              <Olive />
              <h2>Lectura del periodo</h2>
              <p className="diagnosis">
                {!summary ? (
                  <>Todavía faltan valoraciones para leer una tendencia.</>
                ) : summary.worst ? (
                  <>
                    Lo mejor valorado es <em>{inline(summary.best.q.label)}</em>
                    . Lo que más resta es{" "}
                    <em>{inline(summary.worst.q.label)}</em>.
                  </>
                ) : (
                  <>
                    Las valoraciones son parejas; destaca{" "}
                    <em>{inline(summary.best.q.label)}</em>.
                  </>
                )}
              </p>
              <a href="#recomendaciones">
                Ver recomendaciones <span aria-hidden="true">↓</span>
              </a>
            </aside>
          </div>
          <section id="recomendaciones">
            <h2>Recomendaciones</h2>
            {recs.length ? (
              <ol className="recs">
                {recs.map((r) => (
                  <li key={r.title} className={r.level}>
                    <span className="level">{levels[r.level]}</span>
                    <div>
                      <h3>{r.title}</h3>
                      <p>{r.evidence}</p>
                      <p className="action">
                        <b>Qué hacer.</b> {r.action}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p>
                Todavía faltan respuestas comparables para sugerir un cambio.
              </p>
            )}
            <p className="muted method">
              Las recomendaciones se calculan con las respuestas del periodo
              elegido: medias, reparto de notas, evolución entre la primera y la
              segunda mitad, relación entre preguntas y términos repetidos. Cada
              una exige un mínimo de cinco respuestas y se recalcula sola cuando
              cambias la encuesta.
            </p>
          </section>
        </>
      )}

      <Detail cards={active} />

      {retired.length > 0 && (
        <details className="retired">
          <summary>
            Preguntas retiradas de la encuesta ({retired.length}). Sus
            respuestas se conservan.
          </summary>
          <Detail cards={retired} />
        </details>
      )}

      <p className="next">
        <Link className="secondary" href="/admin/editor">
          Editar la encuesta
        </Link>
      </p>
    </Shell>
  );
}
