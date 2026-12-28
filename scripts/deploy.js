import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
function cli(args, quiet = false) {
  const r = spawnSync(
    process.execPath,
    ["node_modules/wrangler/bin/wrangler.js", ...args.split(" ")],
    {
      stdio: quiet ? ["ignore", "pipe", "pipe"] : "inherit",
      encoding: "utf8",
      env: { ...process.env, WRANGLER_HIDE_BANNER: "true" },
    },
  );
  if (r.status !== 0)
    throw Error(r.stderr || r.stdout || "Wrangler failed: " + args);
  return r.stdout;
}
const database = () =>
  JSON.parse(cli("d1 list --json", true)).find((d) => d.name === "quotes-lab4");
if (!database()) cli("d1 create quotes-lab4");
const db = database();
for (const name of ["quotes-lab4-dead", "quotes-lab4-tasks"]) {
  try {
    cli("queues info " + name, true);
  } catch {
    cli("queues create " + name);
  }
}
for (const name of ["consumer", "api"]) {
  const config = JSON.parse(readFileSync(name + ".json", "utf8"));
  config.d1_databases[0].database_id = db.uuid;
  writeFileSync(name + ".local.json", JSON.stringify(config));
}
cli(
  "d1 execute quotes-lab4 --remote -c api.local.json --file schema.sql --yes",
);

cli("deploy -c api.local.json");
cli("deploy -c consumer.local.json");
