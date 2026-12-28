const reply = (body, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const error = (message, status) => reply({ error: message }, status);
async function route(req, { DB, TASKS }) {
  const { pathname, origin } = new URL(req.url);
  if (pathname === "/jobs" && req.method === "POST") {
    if (req.headers.get("Origin") && req.headers.get("Origin") !== origin)
      return error("Недопустимый источник запроса", 403);
    if (req.headers.get("Content-Type")?.split(";")[0] !== "application/json")
      return error("Ожидается JSON", 415);
    const input = await req.json().catch(() => null);
    if (
      typeof input?.url !== "string" ||
      input.url.length > 256 ||
      !URL.canParse(input.url)
    )
      return error("Укажите полный URL страницы", 400);
    const u = new URL(input.url);
    if (
      u.origin !== "https://quotes.toscrape.com" ||
      u.username ||
      u.password ||
      u.search ||
      u.hash ||
      !/^\/(?:scroll\/?|page\/[1-9]\d{0,3}\/?)?$/.test(u.pathname)
    )
      return error(
        "Поддерживаются только https://quotes.toscrape.com/, /scroll и /page/номер/",
        400,
      );
    const id = crypto.randomUUID();
    await DB.prepare("INSERT INTO jobs(id,url,status) VALUES (?,?,'queued')")
      .bind(id, u.href)
      .run();
    try {
      await TASKS.send({ id });
    } catch {
      await DB.prepare(
        "UPDATE jobs SET status='failed',error=? WHERE id=? AND status='queued'",
      )
        .bind("Очередь недоступна", id)
        .run();
      return error("Не удалось поставить задание в очередь", 503);
    }
    return reply({ job_id: id }, 202);
  }
  const match = pathname.match(/^\/jobs\/([a-f0-9-]{36})(\/result)?$/);
  if (req.method !== "GET" || !match) return error("Адрес не найден", 404);
  const [, id, result] = match;
  const read = () =>
    DB.prepare(
      "SELECT status,error,created" +
        (result ? ",result" : "") +
        " FROM jobs WHERE id=?",
    )
      .bind(id)
      .first();
  let job = await read();
  if (!job) return error("Задание не найдено", 404);
  // Resolve abandoned deliveries even if the queue exhausted its retries.
  if (
    ["queued", "running"].includes(job.status) &&
    Date.now() / 1000 - job.created > 90
  ) {
    await DB.prepare(
      "UPDATE jobs SET status='failed',error=? WHERE id=? AND status IN ('queued','running')",
    )
      .bind("Обработка заняла больше 90 секунд", id)
      .run();
    job = await read();
  }
  if (result)
    return job.status === "done"
      ? reply(JSON.parse(job.result))
      : error(job.error || "Результат ещё не готов", 409);
  return reply({ status: job.status, error: job.error });
}
export default {
  async fetch(req, env) {
    try {
      return await route(req, env);
    } catch (e) {
      console.error(e.message);
      return error("Сервис временно недоступен", 503);
    }
  },
};
