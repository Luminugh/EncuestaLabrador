"use client";
import { useState } from "react";
import type { Bucket } from "./analysis";

const day = (date: string, long = false) =>
  new Date(date + "T12:00:00Z").toLocaleDateString("es", {
    day: "numeric",
    month: long ? "long" : "short",
    timeZone: "UTC",
  });
const score = (n: number) =>
  n.toLocaleString("es", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });

export default function Trend({
  buckets,
  weekly,
}: {
  buckets: Bucket[];
  weekly: boolean;
}) {
  const [active, setActive] = useState<number | null>(null);
  const n = buckets.length;
  const x = (i: number) => ((i + 0.5) / n) * 100;
  const y = (mean: number) => ((5 - mean) / 4) * 100;
  const peak = Math.max(1, ...buckets.map((b) => b.count));
  // Los tramos sin respuestas cortan la línea en lugar de inventar un valor.
  const runs: string[] = [];
  let run: string[] = [];
  buckets.forEach((b, i) => {
    if (b.mean === null) {
      if (run.length) runs.push(run.join(" "));
      run = [];
    } else run.push(x(i) + "," + y(b.mean));
  });
  if (run.length) runs.push(run.join(" "));
  const label = (b: Bucket) =>
    (weekly ? "Semana del " : "") + day(b.date, true);
  const current = active === null ? null : buckets[active];
  const move = (clientX: number, target: HTMLElement) => {
    const box = target.getBoundingClientRect();
    const i = Math.floor(((clientX - box.left) / box.width) * n);
    setActive(Math.min(n - 1, Math.max(0, i)));
  };
  return (
    <figure className="trend">
      <div className="trend-body">
        <div className="trend-axis" aria-hidden="true">
          {[5, 4, 3, 2, 1].map((v) => (
            <span key={v}>{v}</span>
          ))}
        </div>
        <div
          className="trend-plot"
          tabIndex={0}
          role="group"
          aria-label="Evolución de la satisfacción media y del número de respuestas. Usa las flechas para recorrer las fechas."
          onPointerMove={(e) => move(e.clientX, e.currentTarget)}
          onPointerDown={(e) => move(e.clientX, e.currentTarget)}
          onPointerLeave={() => setActive(null)}
          onBlur={() => setActive(null)}
          onKeyDown={(e) => {
            const step =
              e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
            if (!step) return;
            e.preventDefault();
            setActive((i) =>
              Math.min(n - 1, Math.max(0, (i ?? (step > 0 ? -1 : n)) + step)),
            );
          }}
        >
          <div className="trend-score">
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              {[0, 25, 50, 75, 100].map((v) => (
                <line key={v} x1="0" x2="100" y1={v} y2={v} />
              ))}
              {runs.map((points, i) => (
                <polyline key={i} points={points} />
              ))}
            </svg>
            {buckets.map(
              (b, i) =>
                b.mean !== null &&
                (n <= 14 || i === active) && (
                  <i
                    key={b.date}
                    className={i === active ? "dot on" : "dot"}
                    style={{ left: x(i) + "%", top: y(b.mean) + "%" }}
                  />
                ),
            )}
          </div>
          <div className="trend-count" aria-hidden="true">
            {buckets.map((b, i) => (
              <span key={b.date} className={i === active ? "on" : ""}>
                <i style={{ height: (b.count / peak) * 100 + "%" }} />
              </span>
            ))}
          </div>
          {current && (
            <>
              <div className="crosshair" style={{ left: x(active!) + "%" }} />
              <div
                className="tip"
                role="status"
                style={
                  x(active!) > 60
                    ? { right: 100 - x(active!) + 2 + "%" }
                    : { left: x(active!) + 2 + "%" }
                }
              >
                <strong>{label(current)}</strong>
                <span>
                  {current.mean === null
                    ? "Sin valoraciones"
                    : "Satisfacción media " + score(current.mean)}
                </span>
                <span>
                  {current.count}{" "}
                  {current.count === 1 ? "respuesta" : "respuestas"}
                </span>
              </div>
            </>
          )}
        </div>
      </div>
      <div className="trend-dates" aria-hidden="true">
        <span>{day(buckets[0].date)}</span>
        {n > 2 && <span>{day(buckets[Math.floor(n / 2)].date)}</span>}
        {n > 1 && <span>{day(buckets[n - 1].date)}</span>}
      </div>
      <figcaption>
        Arriba, satisfacción media de cada {weekly ? "semana" : "día"} (escala
        de 1 a 5). Abajo, respuestas recibidas; el máximo fue {peak}.
      </figcaption>
      <details>
        <summary>Ver los datos en una tabla</summary>
        <table>
          <thead>
            <tr>
              <th scope="col">{weekly ? "Semana" : "Día"}</th>
              <th scope="col">Satisfacción media</th>
              <th scope="col">Respuestas</th>
            </tr>
          </thead>
          <tbody>
            {buckets
              .filter((b) => b.count)
              .map((b) => (
                <tr key={b.date}>
                  <th scope="row">{label(b)}</th>
                  <td>{b.mean === null ? "—" : score(b.mean)}</td>
                  <td>{b.count}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
