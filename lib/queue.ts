// File de jobs minimaliste, sans infra externe : la table `Job` (SQLite) sert
// de file, le worker la "claim" en transaction. Remplaçable par BullMQ/Redis
// plus tard sans toucher aux handlers (mêmes signatures enqueue/claim/complete).

import { prisma } from "./db";
import type { JobType } from "./enums";

export interface EnqueueOptions {
  runAt?: Date; // planifier dans le futur (retry, cron...)
  maxAttempts?: number;
  dedupeKey?: string; // évite les doublons en file (ex: "discover:sourceId")
}

/** Ajoute un job en file. Si `dedupeKey` existe déjà, le job est ignoré. */
export async function enqueue(
  type: JobType,
  payload: Record<string, unknown> = {},
  opts: EnqueueOptions = {},
): Promise<{ id: string; deduped: boolean }> {
  const data = {
    type,
    payloadJson: JSON.stringify(payload),
    runAt: opts.runAt ?? new Date(),
    maxAttempts: opts.maxAttempts ?? 3,
    dedupeKey: opts.dedupeKey ?? null,
  };

  if (opts.dedupeKey) {
    const existing = await prisma.job.findUnique({
      where: { dedupeKey: opts.dedupeKey },
    });
    if (existing && (existing.status === "queued" || existing.status === "running")) {
      return { id: existing.id, deduped: true };
    }
    // Réutilise la clé : upsert pour respecter la contrainte unique.
    const job = await prisma.job.upsert({
      where: { dedupeKey: opts.dedupeKey },
      update: { ...data, status: "queued", attempts: 0, error: null, lockedAt: null },
      create: data,
    });
    return { id: job.id, deduped: false };
  }

  const job = await prisma.job.create({ data });
  return { id: job.id, deduped: false };
}

export interface ClaimedJob {
  id: string;
  type: JobType;
  payload: Record<string, unknown>;
  attempts: number;
  maxAttempts: number;
}

/**
 * Réserve le prochain job exécutable (status queued, runAt <= maintenant).
 * Pose un verrou via update conditionnel pour rester correct même si plusieurs
 * workers tournent. Retourne null si rien à faire.
 */
export async function claimNext(): Promise<ClaimedJob | null> {
  const now = new Date();
  const candidate = await prisma.job.findFirst({
    where: { status: "queued", runAt: { lte: now } },
    orderBy: { runAt: "asc" },
  });
  if (!candidate) return null;

  // Verrou optimiste : on ne prend que si toujours "queued".
  const res = await prisma.job.updateMany({
    where: { id: candidate.id, status: "queued" },
    data: { status: "running", lockedAt: now, attempts: { increment: 1 } },
  });
  if (res.count === 0) return null; // pris par un autre worker, on réessaiera

  const job = await prisma.job.findUniqueOrThrow({ where: { id: candidate.id } });
  return {
    id: job.id,
    type: job.type as JobType,
    payload: safeParse(job.payloadJson),
    attempts: job.attempts,
    maxAttempts: job.maxAttempts,
  };
}

export async function completeJob(id: string): Promise<void> {
  // On purge la dedupeKey pour libérer la contrainte unique au prochain enqueue.
  await prisma.job.update({
    where: { id },
    data: { status: "done", error: null, dedupeKey: null },
  });
}

/** Échec : replanifie avec backoff si des tentatives restent, sinon "failed". */
export async function failJob(id: string, error: unknown): Promise<void> {
  const job = await prisma.job.findUniqueOrThrow({ where: { id } });
  const message = error instanceof Error ? error.message : String(error);

  if (job.attempts < job.maxAttempts) {
    const backoffMs = Math.min(60_000, 2 ** job.attempts * 1000);
    await prisma.job.update({
      where: { id },
      data: {
        status: "queued",
        error: message,
        runAt: new Date(Date.now() + backoffMs),
        lockedAt: null,
      },
    });
  } else {
    await prisma.job.update({
      where: { id },
      data: { status: "failed", error: message, dedupeKey: null },
    });
  }
}

function safeParse(json: string): Record<string, unknown> {
  try {
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return {};
  }
}
