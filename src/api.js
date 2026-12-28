const headers = {
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};
const reply = (data, status = 200) => Response.json(data, { status, headers });
const error = (message, status) => reply({ error: message }, status);
const source =
  /^https:\/\/quotes\.toscrape\.com\/(?:scroll\/?|page\/[1-9]\d{0,3}\/?)?$/;

async function createJob(req, { DB, TASKS }) {
  const origin = req.headers.get("Origin");
  if (origin && origin !== new URL(req.url).origin)
    return error("Недопустимый источник запроса", 403);
  if (req.headers.get("Content-Type")?.split(";")[0] !== "application/json")
    return error("Ожидается JSON", 415);

  const input = await req.json().catch(() => null);
  const url = typeof input?.url === "string" && URL.parse(input.url)?.href;
  if (!url || !source.test(url))
    return error(
      "Укажите https://quotes.toscrape.com/, /scroll или /page/номер/",
      400,
    );

  const id = crypto.randomUUID();
  await DB.prepare("INSERT INTO jobs(id,url,status) VALUES (?,?,'queued')")
    .bind(id, url)
    .run();
  try {
    await TASKS.send({ id });
  } catch {
    const message = "Очередь недоступна. Повторите запрос позже.";
    await DB.prepare(
      "UPDATE jobs SET status='failed',error=? WHERE id=? AND status='queued'",
    )
      .bind(message, id)
      .run();
    return error(message, 503);
  }
  return reply({ job_id: id }, 202);
}

async function getJob(db, id, result) {
  // Polling only needs the status. Leave the full JSON in D1 until /result.
  const query = result
    ? "SELECT status, error, created, result FROM jobs WHERE id=?"
    : "SELECT status, error, created FROM jobs WHERE id=?";
  const read = () => db.prepare(query).bind(id).first();
  let job = await read();
  if (!job) return error("Задание не найдено", 404);

  if (
    ["queued", "running"].includes(job.status) &&
    Date.now() / 1000 - job.created > 90
  ) {
    await db
      .prepare(
        "UPDATE jobs SET status='failed',error=? WHERE id=? AND status IN ('queued','running')",
      )
      .bind("Обработка заняла больше 90 секунд", id)
      .run();
    job = await read();
  }

  if (!result) return reply({ status: job.status, error: job.error });
  if (job.status !== "done")
    return error(job.error || "Результат ещё не готов", 409);
  return new Response(job.result, { headers });
}

export default {
  async fetch(req, env) {
    const { pathname } = new URL(req.url);
    try {
      if (req.method === "POST" && pathname === "/jobs")
        return await createJob(req, env);
      const match = pathname.match(/^\/jobs\/([a-f0-9-]{36})(\/result)?$/);
      if (req.method === "GET" && match)
        return await getJob(env.DB, match[1], match[2]);
      return error("Адрес не найден", 404);
    } catch (e) {
      console.error(e.message);
      return error("Сервис временно недоступен", 503);
    }
  },
};
