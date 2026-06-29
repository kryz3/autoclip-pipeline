// "Cron" interne : planifie un job discover pour chaque source dont le dernier
// scan dépasse l'intervalle. Le dedupeKey empêche les doublons en file.
import { prisma } from "./db";
import { enqueue } from "./queue";
import { logger } from "./log";

const log = logger("scheduler");

export async function scheduleDueScans(intervalMin = 60): Promise<number> {
  const threshold = new Date(Date.now() - intervalMin * 60_000);
  const sources = await prisma.source.findMany({
    where: {
      active: true,
      profile: { active: true },
      OR: [{ lastScannedAt: null }, { lastScannedAt: { lt: threshold } }],
    },
    select: { id: true, type: true, handle: true },
  });

  for (const s of sources) {
    await enqueue("discover", { sourceId: s.id }, { dedupeKey: `discover:${s.id}` });
  }
  if (sources.length) log.info(`${sources.length} source(s) planifiée(s) pour scan`);
  return sources.length;
}

/** Planifie une compilation quotidienne pour les profils concernés. */
export async function scheduleDailyCompilations(): Promise<number> {
  const dayAgo = new Date(Date.now() - 24 * 60 * 60_000);
  const day = new Date().toISOString().slice(0, 10);
  const profiles = await prisma.profile.findMany({
    where: {
      active: true,
      makeCompilation: true,
      OR: [{ lastCompileAt: null }, { lastCompileAt: { lt: dayAgo } }],
    },
    select: { id: true, name: true },
  });

  for (const p of profiles) {
    await enqueue("compile", { profileId: p.id }, { dedupeKey: `compile:${p.id}:${day}` });
  }
  if (profiles.length) log.info(`${profiles.length} compilation(s) planifiée(s)`);
  return profiles.length;
}
