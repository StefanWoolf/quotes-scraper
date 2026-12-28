import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

function wrangler(...args) {
  return execFileSync(
    process.execPath,
    ["node_modules/wrangler/bin/wrangler.js", ...args],
    {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, WRANGLER_HIDE_BANNER: "true" },
    },
  );
}

const api = JSON.parse(readFileSync("api.json", "utf8"));
if (process.env.CUSTOM_DOMAIN) {
  api.routes = [{ pattern: process.env.CUSTOM_DOMAIN, custom_domain: true }];
  api.preview_urls = true;
}
const consumer = JSON.parse(readFileSync("consumer.json", "utf8"));
const name = api.d1_databases[0].database_name;
const findDB = () =>
  JSON.parse(wrangler("d1", "list", "--json")).find((db) => db.name === name);

let db = findDB();
if (!db) {
  wrangler("d1", "create", name);
  db = findDB();
}

const { queue, dead_letter_queue } = consumer.queues.consumers[0];
for (const q of [dead_letter_queue, queue]) {
  try {
    wrangler("queues", "info", q);
  } catch (e) {
    if (!e.stderr?.includes('Queue "' + q + '" does not exist')) throw e;
    wrangler("queues", "create", q);
  }
}

// CREATE TABLE IF NOT EXISTS is safe to retry after an interrupted first deploy.
wrangler(
  "d1",
  "execute",
  name,
  "--remote",
  "--command",
  readFileSync("schema.sql", "utf8"),
);
for (const [service, config] of Object.entries({ api, consumer })) {
  config.d1_databases[0].database_id = db.uuid;
  const file = service + ".local.json";
  writeFileSync(file, JSON.stringify(config));
  console.log(wrangler("deploy", "-c", file));
}
