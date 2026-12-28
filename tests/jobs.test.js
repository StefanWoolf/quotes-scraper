import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import api from "../src/api.js";
import { processJob, scrape } from "../src/consumer.js";
function setup() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync("schema.sql", "utf8"));
  const DB = {
    prepare(sql) {
      const stmt = sqlite.prepare(sql);
      return {
        bind(...args) {
          return {
            first: () => stmt.get(...args),
            run: () => ({ meta: stmt.run(...args) }),
          };
        },
      };
    },
  };
  const messages = [];
  const TASKS = { send: (msg) => messages.push(msg) };
  const call = (path, url, origin = "https://lab.test") =>
    api.fetch(
      new Request(
        "https://lab.test/jobs" + path,
        url
          ? {
              method: "POST",
              headers: { "Content-Type": "application/json", Origin: origin },
              body: JSON.stringify({ url }),
            }
          : {},
      ),
      { DB, TASKS },
    );
  return { DB, TASKS, messages, call, sqlite };
}
const url = "https://quotes.toscrape.com/scroll";
test("POST queues only, first completion wins across racing and late deliveries", async () => {
  const { DB, call, messages } = setup();
  const r = await call("", url);
  assert.equal(r.status, 202);
  const { job_id: id } = await r.json();
  assert.deepEqual(messages, [{ id }]);
  const path = "/" + id;
  const state = async () => (await (await call(path)).json()).status;
  assert.equal(await state(), "queued");
  assert.equal((await call(path + "/result")).status, 409);
  const gate = Promise.withResolvers();
  const slow = processJob(DB, id, () => gate.promise);
  assert.equal(await state(), "running");
  await processJob(DB, id, () => ({ quotes: [1] }));
  gate.resolve({ quotes: [2] });
  await slow;
  let ran = false;
  await processJob(DB, id, () => {
    ran = true;
  });
  assert.equal(ran, false);
  assert.equal(await state(), "done");
  assert.deepEqual(await (await call(path + "/result")).json(), {
    quotes: [1],
  });
});
test("invalid inputs and cross-origin posts never reach the queue", async () => {
  const { call, messages } = setup();
  assert.equal((await call("", url, "https://other.example")).status, 403);
  for (const input of [
    "foo",
    "http://localhost",
    "https://quotes.toscrape.com/scroll?admin=true",
    "https://example.com@quotes.toscrape.com/",
    "https://quotes.toscrape.com.example/",
    "https://quotes.toscrape.com:123/",
  ])
    assert.equal((await call("", input)).status, 400);
  assert.equal(messages.length, 0);
});
test("failure and timeout are terminal", async () => {
  const { DB, call, sqlite, TASKS } = setup();
  for (const abandoned of [true, false]) {
    const { job_id: id } = await (await call("", url)).json();
    if (abandoned) sqlite.exec("UPDATE jobs SET created=0,status='running'");
    else
      await processJob(DB, id, () => {
        throw Error("offline");
      });
    assert.equal((await (await call("/" + id)).json()).status, "failed");
    assert.equal((await call("/" + id + "/result")).status, 409);
  }
  TASKS.send = () => {
    throw Error("unavailable");
  };
  assert.equal((await call("", url)).status, 503);
});
test("scroll paginates, single page stops, empty pages fail", async () => {
  let n = 0;
  const get = async () =>
    Response.json({
      has_next: ++n < 2,
      quotes: [{ text: "quote", author: { name: "Alice" }, tags: ["tag"] }],
    });
  assert.equal((await scrape(url, get)).quotes.length, 2);
  n = 0;
  assert.equal(
    (await scrape("https://quotes.toscrape.com/page/1/", get)).quotes.length,
    1,
  );
  await assert.rejects(
    scrape(url, async () => Response.json({ quotes: [], has_next: false })),
    /нет цитат/,
  );
});
test("scroll fails if the source omits the pagination flag", async () => {
  const page = {
    quotes: [{ text: "quote", author: { name: "Alice" }, tags: [] }],
  };
  await assert.rejects(
    scrape(url, async () => Response.json(page)),
    /формат ответа/,
  );
});
