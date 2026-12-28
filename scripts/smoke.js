import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
const base = process.env.BASE_URL || "http://127.0.0.1:8787";
const failure = process.argv.includes("--failure");
const url = failure
  ? "https://quotes.toscrape.com/page/999/"
  : process.env.SMOKE_URL || "https://quotes.toscrape.com/scroll";
const signal = AbortSignal.timeout(105000);
async function call(path, options) {
  const r = await fetch(new URL(path, base), { signal, ...options });
  if (!r.ok) throw Error(path + " HTTP " + r.status + " " + (await r.text()));
  assert.equal(r.status, options?.method === "POST" ? 202 : 200);
  return r.json();
}
const { job_id } = await call("/jobs", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ url }),
});
assert.match(job_id, /^[a-f0-9-]{36}$/);
const path = "/jobs/" + job_id;
console.log(new URL(path, base).href);
while (true) {
  const job = await call(path);
  console.log(job.status, job.error || "");
  if (job.status === "failed" && failure) {
    assert.match(job.error, /нет цитат/);
    break;
  }
  if (job.status === "done") {
    assert.ok(!failure);
    const result = await call(path + "/result");
    assert.equal(result.url, new URL(url).href);
    assert.ok(
      result.quotes.length &&
        result.quotes.every((q) => q.text && q.author && Array.isArray(q.tags)),
    );
    console.log(result.quotes.length, "quotes", result.quotes[0].author);
    break;
  }
  assert.ok(
    ["queued", "running"].includes(job.status),
    job.error || job.status,
  );
  await wait(2000, undefined, { signal });
}
