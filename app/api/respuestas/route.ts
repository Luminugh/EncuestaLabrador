import { validAnswers } from "../../model";
import { survey, save } from "../../data";

export async function POST(request: Request) {
  const fail = (status: number) => Response.json({ ok: false }, { status });
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json")
    return fail(415);
  if (request.headers.get("sec-fetch-site") === "cross-site") return fail(403);
  try {
    const reader = request.body?.getReader();
    if (!reader) return fail(400);
    const buffer = new Uint8Array(262144);
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (size + value.length > buffer.length) return fail(413);
      buffer.set(value, size);
      size += value.length;
    }
    const body = JSON.parse(new TextDecoder().decode(buffer.subarray(0, size)));
    const { id, survey_id, revision, answers } = body ?? {};
    if (
      typeof id !== "string" ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
        id,
      ) ||
      typeof survey_id !== "string" ||
      !Number.isInteger(revision)
    )
      return fail(400);
    const current = await survey();
    if (!current || current.id !== survey_id || current.revision !== revision)
      return fail(409);
    if (!validAnswers(current.questions, answers)) return fail(400);
    await save({ id, survey_id, revision, answers });
    return Response.json({ ok: true });
  } catch (e) {
    return fail(e instanceof SyntaxError ? 400 : 503);
  }
}
