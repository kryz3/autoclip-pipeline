// Draine la file de jobs une seule fois (utile pour tester/CI). `npm run worker:once`.
import { loadEnv } from "../lib/loadEnv";
loadEnv();

import { logger } from "../lib/log";
import { claimNext, completeJob, failJob } from "../lib/queue";
import { scheduleDailyCompilations, scheduleDueScans } from "../lib/scheduler";
import { ensureStorage } from "../lib/storage";
import { handlers } from "./handlers";

const log = logger("worker:once");

async function main() {
  await ensureStorage();
  await scheduleDueScans(0); // force la planification de toutes les sources
  await scheduleDailyCompilations(); // + compilations éligibles

  let processed = 0;
  // Boucle tant qu'il reste des jobs immédiatement exécutables.
  for (;;) {
    const job = await claimNext();
    if (!job) break;
    const handler = handlers[job.type];
    try {
      if (!handler) throw new Error(`Type inconnu: ${job.type}`);
      await handler(job.payload);
      await completeJob(job.id);
      log.info(`✔ ${job.type}`);
    } catch (err) {
      await failJob(job.id, err);
      log.error(`✗ ${job.type}`, err);
    }
    processed++;
    if (processed > 500) break; // garde-fou
  }
  log.info(`Terminé — ${processed} job(s) traité(s).`);
  process.exit(0);
}

main().catch((err) => {
  log.error("Fatal", err);
  process.exit(1);
});
