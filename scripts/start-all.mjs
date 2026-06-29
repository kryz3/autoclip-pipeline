// Lance le dashboard (Next) + le worker (moteur) ensemble.
// Tu ouvres http://localhost:3000 et tu pilotes tout depuis le navigateur ;
// le worker exécute en fond (production, cron, écoute Telegram).
import { spawn } from "node:child_process";

const log = (name, color) => (data) =>
  process.stdout.write(`\x1b[${color}m[${name}]\x1b[0m ${data}`);

function start(name, color, cmd, args) {
  const p = spawn(cmd, args, { env: process.env });
  p.stdout.on("data", log(name, color));
  p.stderr.on("data", log(name, color));
  p.on("exit", (code) => console.log(`[${name}] arrêté (code ${code})`));
  return p;
}

console.log("▶ Démarrage Clip — dashboard + worker. Ouvre http://localhost:3000");
const web = start("web", 36, "npm", ["run", "dev"]); // cyan
const worker = start("worker", 32, "npm", ["run", "worker"]); // vert

function shutdown() {
  console.log("\n▶ Arrêt…");
  web.kill("SIGTERM");
  worker.kill("SIGTERM");
  setTimeout(() => process.exit(0), 1500);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
