import { cpSync, writeFileSync, readdirSync } from "node:fs";
import app from "./.output/server/index.mjs";
const output = "vercel-release/sign-sense";
cpSync(".output/public", output, { recursive: true, filter: (path) => !path.endsWith("_headers") });
for (const route of ["/", "/workspace"]) {
  const response = await app.fetch(
    new Request("https://example.org" + route),
    {},
    { waitUntil() {} },
  );
  const html = await response.text();
  if (response.status !== 200 || !html.includes("Sign Sense") || html.includes("example.org"))
    throw Error(route);
  const file = route === "/" ? output + "/index.html" : output + "/workspace.html";
  writeFileSync(file, html);
  console.log(file, html.length);
}

const assets = readdirSync(".output/public/assets");
const stale = readdirSync(output + "/assets").filter((file) => !assets.includes(file));
writeFileSync(output + "/.vercelignore", stale.map((file) => "assets/" + file).join("\n") + "\n");
