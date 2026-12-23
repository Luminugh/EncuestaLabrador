import "./intro.css";
import { boot, settings } from "./boot";
import { layers } from "./layers";
import { sheet } from "./sheet";
import { wordmark } from "./wordmark";

/** Teléfono en vertical: basta la mitad central del dibujo (ver intro.css). */
const TALL = "(max-aspect-ratio: 3/4)";

// decoding="sync": la capa se dibuja una sola vez, ya con su imagen. Con
// "async" el navegador la pinta vacía y la repite al decodificar, justo cuando
// arranca la animación.
const layer = ({ tall, wide }: (typeof layers)["far"]) =>
  `<picture>` +
  `<source media="${TALL}" type="image/avif" srcset="${tall.avif}">` +
  `<source media="${TALL}" type="image/webp" srcset="${tall.webp}">` +
  `<source type="image/avif" srcset="${wide.avif}">` +
  `<img src="${wide.webp}" alt="" decoding="sync" fetchpriority="high" draggable="false">` +
  `</picture>`;

// La hoja de papel de la postal: tapa la escena por debajo del borde de acuarela.
const paper = `<div class="intro-sheet" style="--edge:url(${sheet.mask});--edge-top:${sheet.top};--edge-height:${sheet.height}"></div>`;

// De atrás hacia delante: Florencia, las figuras, el papel que las cubre
// mientras cargan, y la hoja con el rótulo. El guion va al final para
// encontrar todo ya en la página.
const markup =
  `<div aria-hidden="true">` +
  `<div class="intro-plane intro-far">${layer(layers.far)}</div>` +
  `<div class="intro-plane intro-near">${layer(layers.near)}</div>` +
  `<div class="intro-veil"></div>` +
  `<div class="intro-plane intro-card">${paper}${wordmark}</div>` +
  `</div>` +
  `<button type="button" class="intro-skip" aria-label="Saltar la presentación">Saltar</button>` +
  `<noscript><style>.intro{display:none}</style></noscript>` +
  `<script>(${boot})(${JSON.stringify(settings)})</script>`;

/**
 * Presentación de entrada de la encuesta. Va como HTML fijo para que el guion
 * pueda moverla y vaciarla antes de que React tome la página: React no mira
 * dentro de este nodo.
 */
export function Intro() {
  return (
    <div
      id="intro"
      className="intro"
      data-state="idle"
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
}
