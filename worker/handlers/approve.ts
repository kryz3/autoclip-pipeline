// Logique d'approbation / rejet partagée par le dashboard ET Telegram.
import fs from "node:fs/promises";
import { prisma } from "../../lib/db";
import { abs } from "../../lib/storage";
import { logger } from "../../lib/log";
import { handlePublish } from "./publish";
import { publishYouTube } from "../../lib/publishers/youtube";
import { youtubeQuotaLeft } from "../../lib/quota";

const log = logger("approve");

export interface ApproveResult {
  ok: boolean;
  ytUrl?: string;
  error?: string;
}

/** Approuve un clip "ready" → upload des brouillons. Gère clip ET compilation. */
export async function approveAndPublish(clipId: string): Promise<ApproveResult> {
  const clip = await prisma.clip.findUnique({ where: { id: clipId }, include: { profile: true } });
  if (!clip) return { ok: false, error: "clip introuvable" };
  if (clip.status !== "ready") return { ok: false, error: `clip déjà « ${clip.status} »` };

  if (clip.kind === "compilation") {
    if (!clip.renderPath) return { ok: false, error: "pas de rendu" };
    if ((await youtubeQuotaLeft()) <= 0) return { ok: false, error: "quota YouTube du jour atteint" };

    const pub = await publishYouTube(
      {
        profile: { id: clip.profile.id, name: clip.profile.name, ytChannelId: clip.profile.ytChannelId, ytAccessToken: clip.profile.ytAccessToken },
        clip: {
          id: clip.id,
          title: clip.title ?? "Compilation",
          caption: clip.caption ?? "",
          hashtags: (clip.hashtags ?? "").split(/\s+/).filter(Boolean),
          renderPath: abs(clip.renderPath),
        },
      },
      { isCompilation: true, videoPath: abs(clip.renderPath) },
    );
    await prisma.publication.create({
      data: {
        clipId: clip.id,
        profileId: clip.profileId,
        platform: "youtube",
        mode: pub.mode,
        status: pub.status,
        externalId: pub.externalId ?? null,
        postUrl: pub.postUrl ?? null,
        error: pub.error ?? null,
        uploadedAt: pub.status === "uploaded" ? new Date() : null,
      },
    });
    await prisma.clip.update({ where: { id: clipId }, data: { status: "done" } });
    log.info(`Compilation ${clipId} approuvée (YouTube:${pub.status})`);
    return { ok: pub.status !== "failed", ytUrl: pub.postUrl, error: pub.error };
  }

  // Clip court → publication multi-plateformes (quota géré dans handlePublish).
  await handlePublish({ clipId });
  const yt = await prisma.publication.findFirst({ where: { clipId, platform: "youtube" } });
  return { ok: true, ytUrl: yt?.postUrl ?? undefined };
}

/** Rejette un clip → supprime les fichiers + la ligne. */
export async function rejectAndDelete(clipId: string): Promise<void> {
  const clip = await prisma.clip.findUnique({ where: { id: clipId } });
  if (!clip) return;
  for (const p of [clip.renderPath, clip.thumbnailPath, clip.sourcePath]) {
    if (p) await fs.rm(abs(p), { force: true }).catch(() => {});
  }
  await prisma.clip.delete({ where: { id: clipId } });
  log.info(`Clip ${clipId} rejeté et supprimé`);
}
