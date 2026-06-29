// Job "ingest" : télécharge le média source puis aiguille vers segment (vidéo
// longue YouTube) ou directement title (clip déjà court Twitch/Kick).
import { prisma } from "../../lib/db";
import { logger } from "../../lib/log";
import { enqueue } from "../../lib/queue";
import { rel } from "../../lib/storage";
import { downloadMedia } from "../../lib/video/download";

const log = logger("job:ingest");

export async function handleIngest(payload: Record<string, unknown>): Promise<void> {
  const clipId = String(payload.clipId ?? "");
  const clip = await prisma.clip.findUnique({
    where: { id: clipId },
    include: { source: true },
  });
  if (!clip) return;

  await prisma.clip.update({ where: { id: clipId }, data: { status: "downloading" } });

  const { filePath, durationSec } = await downloadMedia(clip.externalUrl, clip.externalId ?? clipId);

  const finalDuration = durationSec ?? clip.durationSec ?? undefined;
  await prisma.clip.update({
    where: { id: clipId },
    data: { sourcePath: rel(filePath), durationSec: finalDuration ?? null },
  });

  // Vidéo YouTube longue (>75s) → segmentation IA. Sinon clip déjà court.
  const isYouTube = clip.source?.type === "youtube";
  const needsSegment = isYouTube && (finalDuration ?? 0) > 75;

  if (needsSegment) {
    await enqueue("segment", { clipId }, { dedupeKey: `segment:${clipId}` });
    log.info(`${clipId} → segmentation`);
  } else {
    // On garde tout le clip (borné à 60s pour le format court).
    const endSec = Math.min(finalDuration ?? 60, 60);
    await prisma.clip.update({
      where: { id: clipId },
      data: { startSec: 0, endSec, durationSec: endSec },
    });
    await enqueue("title", { clipId }, { dedupeKey: `title:${clipId}` });
    log.info(`${clipId} → titre (clip déjà court)`);
  }
}
