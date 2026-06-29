// Mini-chargeur .env pour les process hors-Next (worker, scripts tsx).
// Next.js charge .env automatiquement ; Prisma Client non. On évite une dépendance.
import fs from "node:fs";
import path from "node:path";

let loaded = false;

export function loadEnv(): void {
  if (loaded) return;
  loaded = true;
  const file = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(file)) return;
  for (const raw of fs.readFileSync(file, "utf8").split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = val;
  }
}

// IMPORTANT : on charge .env DÈS l'import de ce module. Comme les entrypoints
// (worker, scripts) importent ce module en PREMIER, l'environnement est peuplé
// avant l'évaluation de `lib/config` (les imports ESM sont évalués dans l'ordre).
// Sans ça, `config` lirait des valeurs vides (ex: DRY_RUN, GROQ_API_KEY).
loadEnv();
