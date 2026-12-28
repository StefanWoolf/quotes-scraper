export async function scrape(url, get = fetch) {
  const path = new URL(url).pathname;
  const all = path.startsWith("/scroll");
  const start = Number(path.split("/")[2] || 1);
  const quotes = [];
  for (let page = start; page < start + 15; page++) {
    const response = await get(
      "https://quotes.toscrape.com/api/quotes?page=" + page,
      { redirect: "manual", signal: AbortSignal.timeout(4500) },
    );
    if (!response.ok) throw Error("Источник вернул HTTP " + response.status);
    const data = await response.json();
    if (!Array.isArray(data.quotes) || data.quotes.length === 0)
      throw Error("На странице нет цитат. Проверьте номер страницы.");
    for (const item of data.quotes) {
      if (
        typeof item.text !== "string" ||
        typeof item.author?.name !== "string" ||
        !Array.isArray(item.tags) ||
        !item.tags.every((t) => typeof t === "string")
      )
        throw Error("Источник изменил формат цитат");
      quotes.push({
        text: item.text,
        author: item.author.name,
        tags: item.tags,
      });
    }
    if (!all || !data.has_next) return { url, quotes };
  }
  throw Error("Превышен лимит страниц");
}
export async function processJob(db, id, run = scrape) {
  const row = await db
    .prepare(
      "UPDATE jobs SET status='running' WHERE id=? AND status IN ('queued','running') RETURNING url",
    )
    .bind(id)
    .first();
  if (!row) return;
  let result = null,
    error = null;
  try {
    result = JSON.stringify(await run(row.url));
  } catch (e) {
    console.error(id, e.message);
    error = /^(На странице|Источник |Превышен)/.test(e.message)
      ? e.message
      : "Не удалось загрузить цитаты. Повторите запрос позже.";
  }
  // Only the first delivery to finish may publish a result.
  const saved = await db
    .prepare(
      "UPDATE jobs SET status=?,result=?,error=? WHERE id=? AND status='running'",
    )
    .bind(error ? "failed" : "done", result, error, id)
    .run();
  console.log(
    id,
    saved.meta.changes ? (error ? "failed" : "done") : "duplicate",
  );
}
export default {
  async queue(batch, { DB }) {
    for (const msg of batch.messages) {
      await processJob(DB, msg.body.id);
      msg.ack();
    }
  },
};
