import type { Plugin } from "vite";
import { readLibrary } from "./src/lib/library";
import { writeFileSync, renameSync } from "node:fs";
import { resolve } from "node:path";

export function publishLibrary(): Plugin {
  return {
    name: "publish-signsense-library",
    apply: "serve",
    configureServer(server) {
      const file = resolve(server.config.root, "src/signsense-data.json");
      server.middlewares.use("/__publish-signs", async (req, res) => {
        const host = req.headers.host ?? "";
        if (
          req.method !== "POST" ||
          !["::1", "127.0.0.1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress ?? "") ||
          !/^(localhost|127\.0\.0\.1):[0-9]+$/.test(host) ||
          req.headers.origin !== "http://" + host ||
          req.headers["content-type"] !== "application/json"
        ) {
          res.writeHead(403).end();
          return;
        }
        try {
          const chunks: Buffer[] = [];
          let bytes = 0;
          for await (const chunk of req) {
            bytes += chunk.length;
            if (bytes > 32 * 1024 * 1024) {
              res.writeHead(413).end();
              return;
            }
            chunks.push(chunk);
          }
          const { dataset, model, motion } = readLibrary(
            JSON.parse(Buffer.concat(chunks).toString()),
          );
          if (
            (Object.keys(dataset).some((k) => k !== "__none__") && !model) ||
            (!model && !Object.values(motion).some((t) => t.length))
          ) {
            res.writeHead(422).end();
            return;
          }
          writeFileSync(file + ".tmp", JSON.stringify({ dataset, model, motion }));
          renameSync(file + ".tmp", file);
          res.writeHead(204).end();
        } catch {
          res.writeHead(400).end();
        }
      });
    },
  };
}
