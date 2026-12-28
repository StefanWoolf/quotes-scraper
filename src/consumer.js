class ScrapeError extends Error {}

export async function scrape(url, get = fetch) {
  const [, route, number] = new URL(url).pathname.split("/");
  const start = Number(number || 1);
  const quotes = [];
  for (let page = start; page < start + 15; page++) {
    const response = await get(
      "https://quotes.toscrape.com/api/quotes?page=" + page,
      { redirect: "manual", signal: AbortSignal.timeout(4500) },
    );
    if (!response.ok)
      throw new ScrapeError("Источник вернул HTTP " + response.status);
    const data = await response.json();
    if (!Array.isArray(data?.quotes) || typeof data.has_next !== "boolean")
      throw new ScrapeError("Источник изменил формат ответа");
    if (!data.quotes.length)
      throw new ScrapeError("На странице нет цитат. Проверьте номер страницы.");
    for (const { text, author, tags } of data.quotes) {
      if (
        typeof text !== "string" ||
        typeof author?.name !== "string" ||
        !Array.isArray(tags) ||
        !tags.every((t) => typeof t === "string")
      )
        throw new ScrapeError("Источник изменил формат цитат");
      quotes.push({ text, author: author.name, tags });
    }
    if (route !== "scroll" || !data.has_next) return { url, quotes };
  }
  throw new ScrapeError("Превышен лимит страниц");
}

export async function processJob(db, id, run = scrape) {
  // A redelivery can resume a job left running by a crashed worker.
  const row = await db
    .prepare(
      "UPDATE jobs SET status='running' WHERE id=? AND status IN ('queued','running') RETURNING url",
    )
    .bind(id)
    .first();
  if (!row) return;

  let result = null;
  let error = null;
  try {
    result = JSON.stringify(await run(row.url));
  } catch (e) {
    console.error(id, e.message);
    error =
      e instanceof ScrapeError
        ? e.message
        : "Не удалось загрузить цитаты. Повторите запрос позже.";
  }

  // A concurrent delivery cannot overwrite a terminal status.
  const status = error ? "failed" : "done";
  const saved = await db
    .prepare(
      "UPDATE jobs SET status=?,result=?,error=? WHERE id=? AND status='running'",
    )
    .bind(status, result, error, id)
    .run();
  console.log(id, saved.meta.changes ? status : "duplicate");
}

export default {
  async queue(batch, { DB }) {
    for (const msg of batch.messages) {
      await processJob(DB, msg.body.id);
      msg.ack();
    }
  },
};
