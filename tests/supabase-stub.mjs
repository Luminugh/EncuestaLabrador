// Supabase simulado para medir el build de producción sin tocar la base real.
// Responde lo que consulta app/data.ts: la encuesta activa y el alta de respuestas.
//   STUB_PORT   puerto (3261 por defecto)
//   STUB_DELAY  milisegundos de espera por petición, para imitar la latencia de red
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";

const port = Number(process.env.STUB_PORT ?? 3261);
const delay = Number(process.env.STUB_DELAY ?? 0);
const questions = JSON.parse(
  await readFile(new URL("../app/questions.json", import.meta.url), "utf8"),
);
const survey = { id: "visita-v2", revision: 1, questions };

createServer(async (req, res) => {
  const { pathname } = new URL(req.url, "http://stub");
  for await (const _ of req); // descarta el cuerpo
  if (delay) await new Promise((done) => setTimeout(done, delay));
  const send = (status, body) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(body === undefined ? "" : JSON.stringify(body));
  };
  if (req.method === "GET" && pathname === "/rest/v1/surveys")
    return send(200, [survey]);
  if (req.method === "POST" && pathname === "/rest/v1/responses")
    return send(201);
  send(404, { message: "Ruta no simulada: " + req.method + " " + pathname });
}).listen(port, "127.0.0.1", () =>
  console.log("Supabase simulado en http://127.0.0.1:" + port),
);
