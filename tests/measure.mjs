// Mide una visita nueva a la encuesta, con su presentación de entrada.
//
//   BASE_URL=http://localhost:3260 npm run measure
//
// Hay que medir el build de producción (`npm run build` y `npx next start -p
// 3260`), no `npm run dev`: en desarrollo ni el peso ni los tiempos son los que
// recibe un teléfono. tests/supabase-stub.mjs hace de Supabase para no tocar la
// base real.
//
//   RUNS=3  visitas por caso; se informa la mediana
//   CPU=1   freno del hilo principal (4 se acerca a un teléfono modesto)
//
// Son medidas de laboratorio: Chrome de escritorio con la red emulada. Sirven
// para comparar antes y después. Lo que rinde la GPU de un teléfono real, y por
// tanto sus fotogramas por segundo, no se puede medir desde aquí.
import { chromium } from "playwright";
import {
  describeNetwork,
  introReport,
  kb,
  openPage,
  presented,
  trace,
  vitals,
  watchStart,
  weigh,
} from "./metrics.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3260";
const RUNS = Number(process.env.RUNS ?? 3);
const CPU = Number(process.env.CPU ?? 1);
const VIEWPORTS = [
  ["390x844", { width: 390, height: 844 }],
  ["1440x900", { width: 1440, height: 900 }],
];

const launch = () =>
  chromium.launch({ channel: "chrome", args: ["--no-proxy-server"] });

function median(values) {
  const list = values.filter((v) => v !== null && v !== undefined);
  if (!list.length) return null;
  list.sort((a, b) => a - b);
  const mid = list.length >> 1;
  return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
}

const ms = (value) =>
  value === null ? "sin medir" : Math.round(value) + " ms";
const range = (values) => {
  const list = values.map(Math.round);
  const [low, high] = [Math.min(...list), Math.max(...list)];
  return low === high ? `${low}` : `${low}–${high}`;
};

/** Espera a que la presentación termine del todo (si la página la tiene). */
async function settled(page) {
  if (!(await page.locator("#intro").count())) return;
  await page.waitForSelector('#intro[data-state="done"]', {
    state: "attached",
    timeout: 30000,
  });
  await page.waitForFunction(
    () => !document.getAnimations().some((a) => a.id.startsWith("intro")),
  );
}

/** Una visita completa: peso, primeros pintados y tiempos de la intro. */
async function visit(browser, viewport, network) {
  const { context, page, resources } = await openPage(browser, {
    viewport,
    network,
    cpu: CPU,
  });
  await page.addInitScript(watchStart);
  await page.goto(BASE, { waitUntil: "networkidle", timeout: 90000 });
  await settled(page);
  await page.waitForTimeout(1200);
  const result = {
    vitals: await vitals(page),
    weight: weigh(resources),
    intro: await introReport(page),
  };
  await context.close();
  return result;
}

/** Una visita con traza: fotogramas presentados mientras dura la animación. */
async function frames(browser, viewport) {
  const { context, page, cdp } = await openPage(browser, {
    viewport,
    network: "4g",
    cpu: CPU,
  });
  await page.addInitScript(watchStart);
  const events = await trace(cdp, async () => {
    await page.goto(BASE);
    await settled(page);
    await page.waitForTimeout(300);
  });
  const { marks, run, end } = await introReport(page);
  await context.close();
  if (!run || marks.start === undefined) return null;
  return {
    end,
    // Lo que tarda en moverse la postal desde que están listas las imágenes.
    wait: run.began - marks.start,
    ...presented(events, {
      mark: "intro:start",
      offset: run.began - marks.start,
      span: run.ends - run.began,
    }),
  };
}

console.log(`Página: ${BASE} · ${RUNS} visitas por caso · CPU ×${CPU}`);

// 1. Peso y primeros pintados, sin caché, en teléfono y escritorio.
{
  const browser = await launch();
  try {
    for (const [label, viewport] of VIEWPORTS)
      for (const network of ["4g", "4g-lenta"]) {
        const runs = [];
        for (let i = 0; i < RUNS; i++)
          runs.push(await visit(browser, viewport, network));
        const mid = (pick) => median(runs.map(pick));
        const weight = (key) => kb(mid((r) => r.weight[key]));
        const lcp = runs.map((r) => r.vitals.lcp).find(Boolean);
        console.log(`\n${label} · ${describeNetwork(network)}`);
        console.log(
          `  peso ${weight("total")} en ${mid((r) => r.weight.requests)} peticiones` +
            ` · html ${weight("html")} · css ${weight("css")} · js ${weight("js")}` +
            ` · fuentes ${weight("fuentes")} · imágenes ${weight("imagenes")} · otros ${weight("otros")}`,
        );
        console.log(
          `  TTFB ${ms(mid((r) => r.vitals.ttfb))} · FCP ${ms(mid((r) => r.vitals.fcp))}` +
            ` · LCP ${ms(mid((r) => r.vitals.lcp?.ms ?? null))}` +
            (lcp ? ` (${lcp.element}${lcp.url ? " " + lcp.url : ""})` : "") +
            ` · CLS ${mid((r) => r.vitals.cls)}`,
        );
        if (runs[0].intro.end !== null)
          console.log(
            `  intro «${[...new Set(runs.map((r) => r.intro.end))].join("», «")}»` +
              ` · arranca a los ${ms(mid((r) => r.intro.marks.start ?? null))}` +
              ` · encuesta libre a los ${ms(mid((r) => r.intro.marks.end ?? null))}`,
          );
      }
  } finally {
    await browser.close();
  }
}

// 2. Fotogramas durante la animación, con 4G. La primera carga de un navegador
//    recién abierto compila sus sombreadores: se mide aparte de las siguientes.
console.log(
  "\nFotogramas presentados durante la animación (traza de Chrome, 4G)",
);
function report(label, runs) {
  const list = runs.filter(Boolean);
  if (!list.length)
    return console.log(`  ${label}: sin presentación de entrada`);
  console.log(
    `  ${label}: ${list.map((r) => `${r.filled}/${r.slots}`).join(", ")} intervalos de 60 Hz` +
      ` (mediana ${median(list.map((r) => r.fps)).toFixed(1)} fps)` +
      ` · mayor hueco ${range(list.map((r) => r.gap))} ms` +
      ` (a los ${range(list.map((r) => r.gapAt))} ms del arranque)` +
      ` · espera antes de moverse ${range(list.map((r) => r.wait))} ms`,
  );
}
for (const [label, viewport] of VIEWPORTS) {
  const cold = [];
  for (let i = 0; i < RUNS; i++) {
    const browser = await launch();
    try {
      cold.push(await frames(browser, viewport));
    } finally {
      await browser.close();
    }
  }
  report(`${label}, navegador recién abierto`, cold);
  const browser = await launch();
  try {
    await frames(browser, viewport); // la primera no cuenta
    const warm = [];
    for (let i = 0; i < RUNS; i++) warm.push(await frames(browser, viewport));
    report(`${label}, navegador ya en uso`, warm);
  } finally {
    await browser.close();
  }
}
