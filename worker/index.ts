// Worker : boucle de polling de la file de jobs + scheduler interne.
// Lancé via `npm run worker` (tsx watch).
import { loadEnv } from "../lib/loadEnv";
loadEnv();

import { config } from "../lib/config";
import { logger } from "../lib/log";
import { claimNext, completeJob, failJob } from "../lib/queue";
import { scheduleDailyCompilations, scheduleDueScans } from "../lib/scheduler";
import { ensureStorage } from "../lib/storage";
import { handlers } from "./handlers";
import { startTelegramListener, stopTelegramListener } from "./telegram-listener";

const log = logger("worker");

const SCAN_INTERVAL_MIN = Number.parseInt(process.env.SCAN_INTERVAL_MIN ?? "60", 10);
const SCHEDULE_EVERY_MS = 60_000; // re-planifie les scans toutes les minutes

let running = true;
let lastSchedule = 0;

async function tick(): Promise<boolean> {
  // 1) Planification périodique des scans de sources.
  if (Date.now() - lastSchedule > SCHEDULE_EVERY_MS) {
    lastSchedule = Date.now();
    await scheduleDueScans(SCAN_INTERVAL_MIN).catch((e) => log.error("scheduler", e));
    await scheduleDailyCompilations().catch((e) => log.error("scheduler:compile", e));
  }

  // 2) Traite un job s'il y en a un.
  const job = await claimNext();
  if (!job) return false;

  const handler = handlers[job.type];
  if (!handler) {
    await failJob(job.id, new Error(`Type de job inconnu: ${job.type}`));
    return true;
  }

  log.info(`▶ ${job.type} (#${job.id.slice(0, 8)}, tentative ${job.attempts})`);
  try {
    await handler(job.payload);
    await completeJob(job.id);
    log.info(`✔ ${job.type} (#${job.id.slice(0, 8)})`);
  } catch (err) {
    log.error(`✗ ${job.type} (#${job.id.slice(0, 8)}) échoué`, err);
    await failJob(job.id, err);
  }
  return true;
}

async function main() {
  await ensureStorage();
  log.info(
    `Démarrage worker — DRY_RUN=${config.dryRun}, poll=${config.worker.pollMs}ms, scan/${SCAN_INTERVAL_MIN}min`,
  );

  // Écoute Telegram (approbation par boutons) en parallèle de la boucle de jobs.
  startTelegramListener().catch((e) => log.error("telegram-listener", e));

  while (running) {
    let didWork = false;
    try {
      didWork = await tick();
    } catch (err) {
      log.error("tick", err);
    }
    // S'il y avait du travail, on enchaîne ; sinon on respire.
    if (!didWork) await sleep(config.worker.pollMs);
  }
  log.info("Worker arrêté.");
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    log.info(`Signal ${sig} reçu, arrêt en cours…`);
    running = false;
    stopTelegramListener();
    setTimeout(() => process.exit(0), 1500);
  });
}

main().catch((err) => {
  log.error("Fatal", err);
  process.exit(1);
});
