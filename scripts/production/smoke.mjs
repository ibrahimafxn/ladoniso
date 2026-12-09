import { pathToFileURL } from "node:url";

export async function smoke(webAddress, apiAddress, allowLocal = false) {
  const web = new URL(webAddress),
    api = new URL(apiAddress);
  for (const url of [web, api]) {
    if (
      url.username ||
      url.password ||
      (url.protocol !== "https:" &&
        !(allowLocal && ["127.0.0.1", "localhost"].includes(url.hostname)))
    )
      throw new Error("Origines HTTPS sans identifiants requises");
  }
  const checks = [];
  async function check(name, url, options, validate) {
    try {
      const response = await fetch(url, {
        ...options,
        signal: AbortSignal.timeout(20000),
        redirect: "manual",
      });
      const body = await response.text();
      checks.push({
        name,
        ok: validate(response, body),
        status: response.status,
      });
    } catch {
      checks.push({ name, ok: false, status: "inaccessible" });
    }
  }
  const base = api.href.replace(/\/$/, "");
  await check(
    "frontend",
    web,
    {},
    (r, body) => r.status === 200 && body.toLowerCase().includes("<app-root"),
  );
  await check(
    "route SPA",
    new URL("/login", web),
    {},
    (r, body) => r.status === 200 && body.toLowerCase().includes("<app-root"),
  );
  for (const endpoint of ["liveness", "readiness"])
    await check(
      endpoint,
      new URL(`/api/health/${endpoint}`, api),
      {},
      (r, body) => {
        try {
          return r.status === 200 && JSON.parse(body).status === "ok";
        } catch {
          return false;
        }
      },
    );
  await check(
    "authentification obligatoire",
    `${base}/eleves`,
    {},
    (r) => r.status === 401,
  );
  await check(
    "Swagger fermé",
    new URL("/api/docs", api),
    {},
    (r) => r.status === 404,
  );
  await check(
    "CORS origine autorisée et rejeu",
    `${base}/auth/login`,
    {
      method: "OPTIONS",
      headers: {
        Origin: web.origin,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers":
          "authorization,content-type,idempotency-key",
      },
    },
    (r) =>
      r.status < 400 &&
      r.headers.get("access-control-allow-origin") === web.origin &&
      r.headers
        .get("access-control-allow-headers")
        ?.toLowerCase()
        .includes("idempotency-key"),
  );
  await check(
    "CORS origine étrangère refusée",
    `${base}/auth/login`,
    {
      method: "OPTIONS",
      headers: {
        Origin: "https://untrusted.invalid",
        "Access-Control-Request-Method": "POST",
      },
    },
    (r) =>
      [200, 204, 400, 403, 404].includes(r.status) &&
      r.headers.get("access-control-allow-origin") !==
        "https://untrusted.invalid",
  );
  return { ok: checks.every((check) => check.ok), checks };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const args = process.argv.slice(2),
    value = (name) => args[args.indexOf(name) + 1];
  if (!args.includes("--web-url") || !args.includes("--api-url")) {
    console.error("--web-url et --api-url sont requis");
    process.exitCode = 1;
  } else {
    try {
      const result = await smoke(
        value("--web-url"),
        value("--api-url"),
        args.includes("--allow-local"),
      );
      console.log(JSON.stringify(result, null, 2));
      if (!result.ok) process.exitCode = 1;
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
  }
}
