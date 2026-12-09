import { createServer } from "node:http";
import { test } from "node:test";
import assert from "node:assert/strict";
import { smoke } from "./smoke.mjs";

test("la recette publique détecte un backend indisponible au lieu de valider CORS par erreur", async () => {
  let down = false;
  const server = createServer((req, res) => {
    if (down && req.url.startsWith("/api")) {
      res.writeHead(503);
      res.end();
      return;
    }
    if (req.method === "OPTIONS") {
      if (req.headers.origin === origin) {
        res.setHeader("access-control-allow-origin", origin);
        res.setHeader(
          "access-control-allow-headers",
          "authorization,content-type,idempotency-key",
        );
      }
      res.writeHead(204);
      res.end();
      return;
    }
    if (req.url.startsWith("/api/health")) {
      res.setHeader("content-type", "application/json");
      res.end('{"status":"ok"}');
      return;
    }
    if (req.url === "/api/v1/eleves") {
      res.writeHead(401);
      res.end();
      return;
    }
    if (req.url === "/api/docs") {
      res.writeHead(404);
      res.end();
      return;
    }
    res.end("<html><app-root></app-root></html>");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.equal((await smoke(origin, origin + "/api/v1", true)).ok, true);
    down = true;
    const result = await smoke(origin, origin + "/api/v1", true);
    assert.equal(result.ok, false);
    assert.equal(
      result.checks.find(
        (check) => check.name === "CORS origine étrangère refusée",
      ).ok,
      false,
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
