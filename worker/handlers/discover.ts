// Job "discover" : scanne une source, crée les clips candidats, enchaîne l'ingest.
import { prisma } from "../../lib/db";
import { logger } from "../../lib/log";
import { enqueue } from "../../lib/queue";
import { scanSource } from "../../lib/sources";
import type { SourceType } from "../../lib/enums";

const log = logger("job:discover");

export async function handleDiscover(payload: Record<string, unknown>): Promise<void> {
  const sourceId = String(payload.sourceId ?? "");
  const source = await prisma.source.findUnique({ where: { id: sourceId } });
  if (!source || !source.active) {
    log.warn(`Source absente/inactive: ${sourceId}`);
    return;
  }

  const cfg = safeParse(source.configJson);
  const items = await scanSource(source.type as SourceType, {
    handle: source.handle,
    config: cfg,
    since: source.lastScannedAt ?? undefined,
    limit: (cfg.limit as number) ?? 5,
  });

  let created = 0;
  for (const item of items) {
    // Évite les doublons : un clip par (profil, externalId).
    const exists = await prisma.clip.findFirst({
      where: { profileId: source.profileId, externalId: item.externalId },
      select: { id: true },
    });
    if (exists) continue;

    const clip = await prisma.clip.create({
      data: {
        profileId: source.profileId,
        sourceId: source.id,
        externalUrl: item.externalUrl,
        externalId: item.externalId,
        // Pour une vidéo YouTube, l'item EST la vidéo source → sert au
        // chevauchement intra-source. Les clips Twitch/Kick n'exposent pas
        // la diffusion sous-jacente (null).
        sourceVideoId: source.type === "youtube" ? item.externalId : null,
        sourceTitle: item.title,
        durationSec: item.durationSec ?? null,
        status: "discovered",
      },
    });
    await enqueue("ingest", { clipId: clip.id }, { dedupeKey: `ingest:${clip.id}` });
    created++;
  }

  await prisma.source.update({
    where: { id: source.id },
    data: { lastScannedAt: new Date() },
  });
  log.info(`${source.type}/${source.handle} → ${created} nouveaux clips`);
}

function safeParse(json: string | null): Record<string, unknown> {
  if (!json) return {};
  try {
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return {};
  }
}
