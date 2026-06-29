"use server";

import { revalidatePath } from "next/cache";
import { claimNext, completeJob, enqueue, failJob } from "@/lib/queue";
import { scheduleDueScans } from "@/lib/scheduler";
import { handlers } from "@/worker/handlers";

/** Déclenche la génération d'une compilation pour un profil (traitée par le worker). */
export async function triggerCompile(profileId: string) {
  await enqueue("compile", { profileId }, { dedupeKey: `compile-now:${profileId}` });
  revalidatePath(`/profiles/${profileId}`);
  return { ok: true };
}

/** Planifie un scan immédiat de toutes les sources actives. */
export async function triggerScan() {
  const n = await scheduleDueScans(0);
  revalidatePath("/");
  return { scheduled: n };
}

/**
 * Draine la file de jobs en local (pratique sans worker séparé). Plafonné pour
 * ne pas bloquer la requête. En prod, c'est le worker qui fait ce travail.
 */
export async function processQueue(max = 50) {
  let processed = 0;
  for (let i = 0; i < max; i++) {
    const job = await claimNext();
    if (!job) break;
    try {
      const handler = handlers[job.type];
      if (!handler) throw new Error(`Type inconnu: ${job.type}`);
      await handler(job.payload);
      await completeJob(job.id);
    } catch (err) {
      await failJob(job.id, err);
    }
    processed++;
  }
  revalidatePath("/");
  return { processed };
}
