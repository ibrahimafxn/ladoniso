import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { productionConfigErrors } from "../backend/src/config/production-config.ts";

const path = resolve(process.argv[2] ?? ".env");
if (!existsSync(path)) {
  console.error("Fichier de configuration absent.");
  process.exit(1);
}
const env: Record<string, string> = {};
for (const raw of readFileSync(path, "utf8").split(/\r?\n/)) {
  const line = raw.trim();
  if (!line || line.startsWith("#")) continue;
  const match = /^(?:export\s+)?([A-Za-z_][A-Za-z_0-9]*)=(.*)$/.exec(line);
  if (match) env[match[1]] = match[2].trim().replace(/^(['"])(.*)\1$/, "$2");
}
const errors = productionConfigErrors(env);
if (env.NODE_ENV !== "production")
  errors.push("NODE_ENV: production obligatoire pour ce contrôle");
if (errors.length) {
  for (const error of errors) console.error(error);
  process.exit(1);
}
console.log(
  "Configuration production vérifiée (valeurs et secrets non affichés).",
);
