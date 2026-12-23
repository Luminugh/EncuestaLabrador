// Guion de la presentación de entrada.
//
// `boot` se incrusta tal cual en el HTML (ver intro.tsx) y corre mientras el
// navegador lee la página, antes de que cargue React. Por eso:
//   - solo puede usar lo que recibe como argumento: nada de imports ni de
//     constantes de este archivo;
//   - no debe escribir `typeof window`: el compilador lo resuelve en el servidor.

/** Tiempos en milisegundos, contados desde que asoma la escena. */
export const settings = {
  /** Duración total: al terminar, la encuesta está quieta y libre. */
  total: 2400,
  /** La escena asoma sobre el papel. */
  bloom: 320,
  /** Tramo en que avanza la cámara y su curva (cubic-bezier). */
  push: [240, 2140],
  ease: [0.6, 0.02, 0.3, 1],
  /** Parte del camino hasta el chico y el perro que recorre la cámara. */
  travel: 0.86,
  /**
   * Cuántas veces más lejos que ellos queda Florencia, como poco y como mucho.
   * Dentro de ese margen se acerca lo justo para llenar la pantalla cuando
   * ellos empiezan a desvanecerse.
   */
  depth: [1.5, 4],
  /** Muestras de la curva donde la cámara se anima como escala (Safari, Firefox). */
  steps: 32,
  /** Tamaños (×) entre los que el plano cercano se desvanece al pasar. */
  pass: [2.6, 4.2],
  /** «Saltar» se retira cuando la cámara ya pasó entre los dos. */
  button: [1250, 1450],
  /** Florencia se disuelve en el papel. */
  dissolve: [1700, 2120],
  /** Desde aquí la encuesta sale del papel: la capa se retira y cada bloque aparece. */
  reveal: 1960,
  clear: 200,
  rise: 400,
  stagger: 40,
  out: "cubic-bezier(0.23, 1, 0.32, 1)",
  /** Espera máxima por las imágenes antes de entrar sin animación. */
  patience: 3000,
  /** Fotogramas con la postal ya dibujada bajo el velo antes de moverla. */
  warmup: 3,
  /** Salida al saltar. */
  exit: 200,
  /**
   * Con movimiento reducido: la postal quieta hasta `hold`; antes se disuelve
   * en el papel (`dissolve`) y de él sale la encuesta (`fade`).
   */
  still: { hold: 1100, dissolve: 300, fade: 450 },
};

export type Settings = typeof settings;

export function boot(c: Settings) {
  const root = document.getElementById("intro");
  if (!root) return;
  // Sin soporte, intro.css deja la capa oculta: se vacía para no descargar
  // unas imágenes que nadie va a ver.
  if (!root.animate || getComputedStyle(root).display === "none") {
    root.setAttribute("data-state", "done");
    root.textContent = "";
    return;
  }

  type State = "loading" | "playing" | "done";
  let state: State = "loading";
  let ending = "played";
  let hurried = false;
  let curtain: Animation | null = null;
  const scene: Animation[] = []; // la postal y el telón: se cancelan al terminar
  const rising: Animation[] = []; // la encuesta saliendo del papel
  const timers: number[] = [];

  function mark(name: string) {
    try {
      performance.mark("intro:" + name);
    } catch {
      /* Sin medidas la presentación sigue igual. */
    }
  }

  function set(next: State) {
    state = next;
    root!.setAttribute("data-state", next);
  }

  /** Retira la capa. `settle` deja la encuesta a la vista de inmediato. */
  function finish(how: string, settle: boolean) {
    if (state === "done") return;
    // Quien tenía el foco en «Saltar» sigue en la pregunta, no al inicio.
    const title = root!.contains(document.activeElement)
      ? document.getElementById("title")
      : null;
    set("done");
    root!.setAttribute("data-end", how);
    timers.forEach((id) => clearTimeout(id));
    scene.forEach((a) => a.cancel());
    if (settle) rising.forEach((a) => a.cancel());
    root!.textContent = ""; // suelta las imágenes y sus capas
    document.removeEventListener("keydown", onKey, true);
    document.removeEventListener("visibilitychange", onHide);
    window.removeEventListener("wheel", skip);
    if (title) title.focus({ preventScroll: true });
    mark("end");
  }

  function animate(
    el: Element,
    id: string,
    frames: Keyframe[],
    timing: KeyframeAnimationOptions,
    list: Animation[],
  ) {
    timing.id = "intro-" + id;
    const a = el.animate(frames, timing);
    list.push(a);
    return a;
  }

  /** La curva de la cámara, resuelta por bisección. */
  function ease(x: number) {
    const x1 = c.ease[0];
    const y1 = c.ease[1];
    const x2 = c.ease[2];
    const y2 = c.ease[3];
    const curve = (t: number, a: number, b: number) =>
      ((1 - 3 * b + 3 * a) * t + (3 * b - 6 * a)) * t * t + 3 * a * t;
    let low = 0;
    let high = 1;
    let t = x;
    for (let i = 0; i < 20; i++) {
      if (curve(t, x1, x2) < x) low = t;
      else high = t;
      t = (low + high) / 2;
    }
    return curve(t, y1, y2);
  }

  /** Instante en que el plano cercano se ve `scale` veces más grande. */
  function when(scale: number) {
    const moved = (1 - 1 / scale) / c.travel;
    let low = 0;
    let high = 1;
    for (let i = 0; i < 20; i++) {
      const mid = (low + high) / 2;
      if (ease(mid) < moved) low = mid;
      else high = mid;
    }
    return c.push[0] + ((low + high) / 2) * (c.push[1] - c.push[0]);
  }

  /**
   * La cámara avanza hacia un plano `depth` veces más lejos que el cercano.
   * Con motor Chromium es una perspectiva de verdad: el navegador reparte el
   * tamaño en cada fotograma y no vuelve a dibujar la capa para ampliarla, que
   * es lo que hace con una escala. En Safari y Firefox es esa misma curva como
   * escala 2D, por muestras: WebKit dibuja mal los planos con perspectiva.
   */
  function flight(el: Element, id: string, depth: number) {
    const frames: Keyframe[] = [];
    let easing = "linear";
    // `userAgentData` solo existe en los navegadores con motor Chromium.
    if ("userAgentData" in navigator) {
      const lens = "perspective(" + 1000 * depth + "px) translateZ(";
      frames.push(
        { transform: lens + "0px)" },
        { transform: lens + 1000 * c.travel + "px)" },
      );
      easing = "cubic-bezier(" + c.ease.join(",") + ")";
    } else
      for (let i = 0; i <= c.steps; i++) {
        const near = (c.travel * ease(i / c.steps)) / depth;
        frames.push({ transform: "scale(" + 1 / (1 - near) + ")" });
      }
    animate(
      el,
      id,
      frames,
      {
        delay: c.push[0],
        duration: c.push[1] - c.push[0],
        easing: easing,
        fill: "both",
      },
      scene,
    );
  }

  /**
   * A qué distancia queda Florencia y desde qué punto crece. Parte del punto
   * de la cámara y de la distancia mayor, y cede lo justo para que, cuando las
   * figuras empiezan a desvanecerse, lo pintado tape la pantalla entera (en un
   * teléfono alto el dibujo es más bajo que la pantalla) y para que el
   * campanario y la cúpula sigan dentro al final. Las medidas del dibujo,
   * `--paint` y `--keep`, están en intro.css.
   */
  function reach(far: HTMLElement) {
    const look = getComputedStyle(root!);
    const list = (name: string) =>
      look.getPropertyValue(name).trim().split(/\s+/).map(Number);
    const paint = list("--paint");
    const keep = list("--keep");
    const view = root!.getBoundingClientRect();
    const box = far.getBoundingClientRect();
    const eye = getComputedStyle(far)
      .transformOrigin.split(" ")
      .map(parseFloat);
    // Por eje: dónde empieza el lienzo, cuánto mide y cuánto mide la pantalla.
    const start = [box.left - view.left, box.top - view.top];
    const length = [box.width, box.height];
    const size = [view.width, view.height];
    const spare = 3; // píxeles de dibujo que sobran tras cada borde
    const edge = 8; // aire entre la cúpula y el borde
    // Lo que avanzó la cámara cuando las figuras empiezan a desvanecerse.
    const moved = 1 - 1 / c.pass[0];
    let cover = 1;
    for (let i = 0; i < 2; i++)
      cover = Math.max(
        cover,
        (size[i] + 2 * spare) / ((paint[i + 2] - paint[i]) * length[i]),
      );
    let depth = c.depth[1];
    if (cover > 1)
      depth = Math.min(depth, Math.max(c.depth[0], moved / (1 - 1 / cover)));
    // Tamaño de Florencia en ese instante y al final del recorrido.
    const then = 1 / (1 - moved / depth);
    const last = 1 / (1 - c.travel / depth);
    // En una pantalla tan extrema que no hay margen, lo que falta se reparte
    // entre los dos lados.
    const within = (x: number, low: number, high: number) =>
      low > high ? (low + high) / 2 : Math.max(Math.min(x, high), low);
    const origin: number[] = [];
    for (let i = 0; i < 2; i++) {
      const from = start[i] + paint[i] * length[i];
      const to = start[i] + paint[i + 2] * length[i];
      let point = start[i] + eye[i];
      if (i === 0)
        point = within(
          point,
          (last * (start[0] + keep[1] * length[0]) - size[0] + edge) /
            (last - 1),
          (last * (start[0] + keep[0] * length[0]) - edge) / (last - 1),
        );
      origin.push(
        within(
          point,
          Math.max(from, (spare + then * from) / (then - 1)),
          Math.min(to, (then * to - size[i] - spare) / (then - 1)),
        ) - start[i],
      );
    }
    // Sin esas medidas (una hoja de estilos antigua), como siempre.
    if (isNaN(depth + origin[0] + origin[1])) return c.depth[1];
    far.style.transformOrigin = origin[0] + "px " + origin[1] + "px";
    return depth;
  }

  /**
   * «Saltar» se desvanece y deja de estar: ya no se toca ni recibe el foco.
   * Quien lo tiene lo conserva, y al terminar pasa a la pregunta.
   */
  function retire(at: number, span: number) {
    const button = root!.querySelector<HTMLElement>(".intro-skip");
    if (!button) return;
    animate(
      button,
      "button",
      [{ opacity: 1 }, { opacity: 0 }],
      { delay: at, duration: span, fill: "forwards" },
      scene,
    ).onfinish = () => {
      if (document.activeElement !== button) button.style.visibility = "hidden";
    };
  }

  /**
   * La encuesta sale del papel desde `at` y la capa se retira en `clear`.
   * Solo cambia la opacidad: bajo la capa que se aclara, un desplazamiento de
   * los bloques no llega a verse, y moverlos agranda el documento y obliga al
   * navegador a dibujar otra vez todas las capas en plena animación.
   */
  function uncover(at: number, clear: number) {
    const page = document.querySelectorAll("body > aside, body > main");
    for (let i = 0; i < page.length; i++)
      animate(
        page[i],
        "page",
        [{ opacity: 0 }, { opacity: 1 }],
        {
          delay: at + i * c.stagger,
          duration: c.rise,
          easing: c.out,
          fill: "backwards",
        },
        rising,
      );
    curtain = animate(
      root!,
      "curtain",
      [{ opacity: 1 }, { opacity: 0 }],
      { delay: at, duration: clear, fill: "forwards" },
      scene,
    );
    // La encuesta ya responde aunque sus bloques terminen de asentarse.
    curtain.onfinish = () => finish(ending, false);
  }

  function play(far: HTMLElement, near: Element, card: Element, veil: Element) {
    set("playing");
    mark("start");
    const bloom = animate(
      veil,
      "veil",
      [{ opacity: 1 }, { opacity: 0 }],
      { duration: c.bloom, easing: c.out, fill: "forwards" },
      scene,
    );
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      // Sin recorrido. La postal se disuelve en el papel antes de que asome la
      // encuesta: fundidas a la vez, sus textos se pisarían un instante. A la
      // imagen la tapa otra vez el velo: fundir sus dos planos por separado
      // dejaría ver la ciudad a través del chico y del perro.
      const fade = (el: Element | null, to: number) => {
        if (el)
          animate(
            el,
            "still",
            [{ opacity: 1 - to }, { opacity: to }],
            {
              delay: c.still.hold - c.still.dissolve,
              duration: c.still.dissolve,
              easing: "ease-in-out",
              fill: "forwards",
            },
            scene,
          );
      };
      fade(veil, 1);
      fade(card.querySelector(".intro-mark"), 0);
      retire(c.still.hold - c.still.dissolve, c.button[1] - c.button[0]);
      uncover(c.still.hold, c.still.fade);
      return;
    }
    // Durante el recorrido el velo ya no hace falta: una capa menos.
    bloom.onfinish = () => veil.remove();
    retire(c.button[0], c.button[1] - c.button[0]);
    flight(far, "far", reach(far));
    animate(
      far,
      "dissolve",
      [{ opacity: 1 }, { opacity: 0 }],
      {
        delay: c.dissolve[0],
        duration: c.dissolve[1] - c.dissolve[0],
        easing: "ease-in-out",
        fill: "forwards",
      },
      scene,
    );
    flight(near, "near", 1);
    flight(card, "card", 1);
    // El chico y el perro se desvanecen al pasar junto a la cámara.
    const pass = [when(c.pass[0]), when(c.pass[1])];
    animate(
      near,
      "pass",
      [{ opacity: 1 }, { opacity: 0 }],
      {
        delay: pass[0],
        duration: pass[1] - pass[0],
        easing: "ease-in-out",
        fill: "forwards",
      },
      scene,
    );
    uncover(c.reveal, c.clear);
  }

  /** Entra a la encuesta sin recorrido: imágenes lentas o rotas. */
  function leave(how: string) {
    ending = how;
    set("playing");
    uncover(0, c.clear);
  }

  /** Lleva una animación a su tramo activo y la termina en `exit`. */
  function hurry(a: Animation) {
    const timing = a.effect ? a.effect.getComputedTiming() : null;
    if (!timing) return;
    const start = Number(timing.delay) || 0;
    let now = Number(a.currentTime) || 0;
    if (now < start) {
      now = start;
      a.currentTime = now;
    }
    const left = Number(timing.endTime) - now;
    if (left > c.exit) a.updatePlaybackRate(left / c.exit);
  }

  function skip() {
    if (state === "done" || hurried) return;
    hurried = true;
    if (state === "loading") leave("skipped");
    ending = "skipped";
    rising.forEach(hurry);
    if (curtain) hurry(curtain);
  }

  function onKey(event: KeyboardEvent) {
    // Los atajos del navegador y las teclas sueltas de modificación no cuentan.
    if (event.ctrlKey || event.metaKey || event.altKey || event.key === "Shift")
      return;
    skip();
  }

  function onHide() {
    if (document.hidden) finish("hidden", true);
  }

  function ready(img: HTMLImageElement) {
    return new Promise<void>((done, fail) => {
      const loaded = () => img.complete && img.naturalWidth > 0;
      const decode = () => {
        if (!img.decode) return done();
        // Si la decodificación previa falla pero la imagen cargó, vale igual.
        img.decode().then(
          () => done(),
          () => (loaded() ? done() : fail()),
        );
      };
      if (!img.complete) {
        img.addEventListener("load", decode);
        img.addEventListener("error", fail);
      } else if (img.naturalWidth) decode();
      else fail();
    });
  }

  /** Deja pasar `count` fotogramas y sigue. */
  function after(count: number, then: () => void) {
    if (count > 0) requestAnimationFrame(() => after(count - 1, then));
    else then();
  }

  function begin() {
    const far = root!.querySelector<HTMLElement>(".intro-far");
    const near = root!.querySelector(".intro-near");
    const card = root!.querySelector(".intro-card");
    const veil = root!.querySelector(".intro-veil");
    if (!far || !near || !card || !veil) return finish("error", true);
    document.addEventListener("visibilitychange", onHide);
    timers.push(
      window.setTimeout(() => {
        if (state === "loading") leave("slow");
      }, c.patience),
      // Por si algo se queda a medias: la encuesta nunca queda tapada.
      window.setTimeout(
        () => finish("timeout", true),
        c.patience + c.total + 2000,
      ),
    );
    Promise.all(Array.from(root!.querySelectorAll("img")).map(ready)).then(
      () =>
        // El navegador no entrega fotogramas nuevos mientras no termina de
        // dibujar el anterior: al esperarlos, la postal ya está pintada (bajo
        // el velo) cuando empieza a moverse.
        after(c.warmup, () => {
          if (state !== "loading") return;
          try {
            play(far, near, card, veil);
          } catch {
            finish("error", true);
          }
        }),
      () => {
        if (state === "loading") leave("broken");
      },
    );
  }

  try {
    set("loading");
    mark("boot");
    root.addEventListener("pointerdown", skip);
    root.addEventListener("click", skip);
    document.addEventListener("keydown", onKey, true);
    window.addEventListener("wheel", skip, { passive: true });
    if (!document.hidden) begin();
    else {
      // Página abierta en segundo plano: la presentación espera a que se vea.
      const wake = () => {
        if (document.hidden) return;
        document.removeEventListener("visibilitychange", wake);
        begin();
      };
      document.addEventListener("visibilitychange", wake);
    }
  } catch {
    finish("error", true);
  }
}
