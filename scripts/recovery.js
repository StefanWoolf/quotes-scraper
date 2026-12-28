import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
const { BASE_URL, JOB_ID } = process.env;
assert.ok(
  BASE_URL?.startsWith("https://") && /^[a-f0-9-]{36}$/.test(JOB_ID),
  "Set HTTPS BASE_URL and JOB_ID of a completed job",
);
async function load() {
  const path = new URL("/jobs/" + JOB_ID, BASE_URL);
  const status = await fetch(path, { signal: AbortSignal.timeout(15000) });
  assert.equal((await status.json()).status, "done");
  const result = await fetch(path + "/result", {
    signal: AbortSignal.timeout(15000),
  });
  assert.equal(result.status, 200);
  const data = await result.json();
  assert.ok(data.quotes.length);
  return data;
}
const before = await load();
execFileSync(process.execPath, ["scripts/deploy.js"], { stdio: "inherit" });
const after = await load();
assert.deepEqual(after, before);
console.log(
  "Recovered",
  JOB_ID,
  "done, identical result:",
  after.quotes.length,
  "quotes",
);
