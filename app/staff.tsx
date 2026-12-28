import { useEffect, useRef, type CSSProperties } from "react";

/**
 * Quién atendió: una hoja como la de una comanda, con un nombre por casilla.
 * El valor "" es «No sé su nombre» y undefined, que aún no se ha elegido.
 */
export default function Staff({
  name,
  options,
  unknown,
  value,
  onChange,
}: {
  name: string;
  options: string[];
  /** Ofrece «No sé su nombre» al final. */
  unknown: boolean;
  value?: string;
  onChange: (next: string) => void;
}) {
  // Con una conexión lenta se puede tocar un nombre antes de que React tome la
  // página: queda marcado en pantalla y aquí se recoge.
  const sheet = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const early =
      sheet.current?.querySelector<HTMLInputElement>("input:checked");
    if (early && value === undefined) onChange(early.value);
    // Solo al aparecer: después ya manda onChange.
  }, []);
  // La palabra más larga fija el cuerpo de letra de todos los nombres. La eme
  // y la uve doble ocupan bastante más que las demás letras.
  const longest = Math.max(
    ...options.flatMap((o) =>
      o
        .split(/\s+/)
        .map((word) => word.length + 0.7 * (word.match(/[mw]/gi)?.length ?? 0)),
    ),
  );
  const cell = (label: string, option: string) => (
    <label key={option} className={option ? "" : "unknown"}>
      <input
        type="radio"
        name={name}
        value={option}
        required
        checked={value === option}
        onChange={() => onChange(option)}
      />
      <span className="who">
        <span className="ring" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <path d="M5 12.5l4.6 4.6L19 7.5" />
          </svg>
        </span>
        <span className="name">{label}</span>
      </span>
    </label>
  );
  return (
    <div
      className={longest > 11 ? "staff wide" : "staff"}
      style={{ "--longest": longest } as CSSProperties}
    >
      <div className="sheet" ref={sheet}>
        {options.map((option) => cell(option, option))}
        {unknown && cell("No sé su nombre", "")}
      </div>
    </div>
  );
}
