// Job "render" : ffmpeg coupe + 9:16 + bulle caption, puis enchaîne la publication.
import { prisma } from "../../lib/db";
import { config } from "../../lib/config";
import { logger } from "../../lib/log";
import { enqueue } from "../../lib/queue";
import { abs, rel } from "../../lib/storage";
import { renderClip, type CaptionStyle } from "../../lib/video/render";
import { computeFingerprint } from "../../lib/video/fingerprint";
import { findDuplicate } from "../../lib/dedup";
import { sendApprovalRequest } from "../../lib/notify/telegram";

const log = logger("job:render");

export async function handleRender(payload: Record<string, unknown>): Promise<void> {
  const clipId = String(payload.clipId ?? "");
  const clip = await prisma.clip.findUnique({
    where: { id: clipId },
    include: { profile: true },
  });
  if (!clip || !clip.sourcePath) return;

  await prisma.clip.update({ where: { id: clipId }, data: { status: "rendering" } });

  const style = safeStyle(clip.profile.captionStyleJson);
  const { renderPath, thumbnailPath, durationSec } = await renderClip({
    sourcePath: abs(clip.sourcePath),
    externalId: clip.externalId ?? clipId,
    startSec: clip.startSec ?? 0,
    endSec: clip.endSec ?? (clip.startSec ?? 0) + 30,
    caption: clip.caption,
    style,
  });

  // Empreinte perceptuelle (hors dry-run, où le fichier est simulé).
  const fingerprint = config.dryRun ? null : await computeFingerprint(renderPath, durationSec);

  await prisma.clip.update({
    where: { id: clipId },
    data: {
      renderPath: rel(renderPath),
      thumbnailPath: rel(thumbnailPath),
      durationSec,
      fingerprint,
      status: "ready",
    },
  });

  // Déduplication niveau 2 : même moment déjà retenu pour ce profil ?
  const dup = await findDuplicate({
    profileId: clip.profileId,
    excludeClipId: clipId,
    fingerprint,
    sourceVideoId: clip.sourceVideoId,
    startSec: clip.startSec,
    endSec: clip.endSec,
  });

  if (dup) {
    await prisma.clip.update({
      where: { id: clipId },
      data: { status: "duplicate", error: `doublon de ${dup.clipId} (${dup.reason}: ${dup.detail})` },
    });
    log.info(`${clipId} → DOUBLON écarté (${dup.reason}: ${dup.detail})`);
    return; // on ne publie pas un doublon
  }

  // Gate d'approbation : si le profil n'est pas en auto-publish, on s'arrête à
  // "ready" et on attend l'approbation manuelle dans le dashboard.
  if (clip.profile.autoPublish) {
    log.info(`${clipId} → rendu prêt, publication auto`);
    await enqueue("publish", { clipId }, { dedupeKey: `publish:${clipId}` });
  } else {
    log.info(`${clipId} → rendu prêt, EN ATTENTE D'APPROBATION`);
    // Ping Telegram avec boutons Approuver/Rejeter + la description à copier.
    if (clip.profile.telegramChatId) {
      const hashtags = (clip.hashtags ?? "").split(/\s+/).filter(Boolean);
      const description = [clip.caption ?? "", hashtags.join(" ")].filter(Boolean).join("\n\n");
      await sendApprovalRequest({
        chatId: clip.profile.telegramChatId,
        clipId,
        profileName: clip.profile.name,
        kind: "clip",
        title: clip.title ?? clip.sourceTitle ?? "Clip",
        description,
        durationSec,
        videoPath: renderPath,
        dashboardUrl: `${config.appUrl}/clips/${clipId}`,
      });
    }
  }
}

function safeStyle(json: string | null): CaptionStyle | undefined {
  if (!json) return undefined;
  try {
    return JSON.parse(json) as CaptionStyle;
  } catch {
    return undefined;
  }
}
