"use client";
import { useLayoutEffect, useRef, useState } from "react";

/**
 * Jerarquía: se toca primero lo más valorado y cada cuadrito recibe su puesto.
 * Tocar uno numerado lo libera y los siguientes suben. No hay arrastre, así
 * que nunca compite con el desplazamiento de la página en un teléfono.
 */
export default function Ranking({
  options,
  value,
  onChange,
}: {
  /** Orden en que se muestran (barajado una vez por visita). */
  options: string[];
  /** Opciones ya elegidas, de la más a la menos valorada. */
  value: string[];
  onChange: (next: string[]) => void;
}) {
  const [said, say] = useState("");
  const total = options.length;
  const left = total - value.length;

  // Dos columnas solo si ninguna palabra queda partida dentro de un cuadrito.
  const grid = useRef<HTMLDivElement>(null);
  const [tight, setTight] = useState(false);
  useLayoutEffect(() => {
    const el = grid.current;
    const tile = el?.querySelector<HTMLElement>("button");
    const text = tile?.querySelector<HTMLElement>("span:last-child");
    const pen = document.createElement("canvas").getContext("2d");
    if (!el || !tile || !text || !pen) return;
    const check = () => {
      const box = getComputedStyle(tile);
      const room =
        (el.clientWidth - parseFloat(getComputedStyle(el).columnGap)) / 2 -
        parseFloat(box.paddingLeft) -
        parseFloat(box.paddingRight) -
        2;
      pen.font = getComputedStyle(text).font;
      const words = options.flatMap((o) => o.split(/\s+|(?<=-)/));
      setTight(words.some((w) => pen.measureText(w).width > room));
    };
    check();
    document.fonts.ready.then(check);
    const watch = new ResizeObserver(check);
    watch.observe(el);
    return () => watch.disconnect();
  }, [options]);
  const single = tight || options.some((o) => o.length > 44);

  function update(next: string[], message: string) {
    onChange(next);
    say(message);
  }
  function toggle(item: string) {
    if (value.includes(item))
      return update(
        value.filter((x) => x !== item),
        `${item}, sin puesto`,
      );
    update([...value, item], `${item}, puesto ${value.length + 1} de ${total}`);
  }

  return (
    <div className="rank">
      <div ref={grid} className={single ? "tiles single" : "tiles"}>
        {options.map((item) => {
          const place = value.indexOf(item) + 1;
          return (
            <button
              key={item}
              type="button"
              className="tile"
              aria-pressed={place > 0}
              aria-label={
                place
                  ? `${item}, puesto ${place} de ${total}. Toca para quitarlo.`
                  : `${item}, sin puesto. Toca para darle el puesto ${value.length + 1}.`
              }
              onClick={() => toggle(item)}
            >
              <span className="place" aria-hidden="true">
                {place > 0 && <b key={place}>{place}</b>}
              </span>
              <span>{item}</span>
            </button>
          );
        })}
      </div>
      {/* Una sola línea en cualquier estado, para que el botón de abajo no se mueva. */}
      <div className="rank-foot">
        <p>
          {value.length === 0
            ? "Cada toque da el siguiente puesto."
            : left > 0
              ? `Llevas ${value.length} de ${total}`
              : "Listo"}
        </p>
        {value.length > 0 && (
          <button
            type="button"
            className="restart"
            onClick={() => update([], "Orden borrado")}
          >
            Empezar de nuevo
          </button>
        )}
      </div>
      <p className="sr" role="status">
        {said}
      </p>
    </div>
  );
}
