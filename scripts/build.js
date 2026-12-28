import { build } from "esbuild";
import { copyFileSync } from "node:fs";
await build({
  entryPoints: ["web/app.jsx"],
  bundle: true,
  minify: true,
  jsx: "automatic",
  outfile: "dist/app.js",
});
copyFileSync("web/index.html", "dist/index.html");
