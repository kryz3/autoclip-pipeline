// Job "collect-stats" : récupère un snapshot de stats + commentaires pour une
// publication, l'historise, puis se replanifie (collecte récurrente).
import { prisma } from "../../lib/db";
import { logger } from "../../lib/log";
import { enqueue } from "../../lib/queue";
import { collectStats } from "../../lib/stats/collector";

const log = logger("job:stats");

export async function handleCollectStats(payload: Record<string, unknown>): Promise<void> {
  const publicationId = String(payload.publicationId ?? "");
  const pub = await prisma.publication.findUnique({
    where: { id: publicationId },
    include: { profile: true },
  });
  if (!pub) return;

  const token =
    pub.platform === "instagram"
      ? pub.profile.igAccessToken
      : pub.platform === "youtube"
        ? pub.profile.ytAccessToken
        : pub.profile.ttAccessToken;

  const { stats, comments } = await collectStats({
    platform: pub.platform,
    externalId: pub.externalId,
    accessToken: token,
  });

  // Aucune donnée réelle → on n'enregistre rien (pas de mockup), on replanifie.
  if (!stats) {
    await enqueue(
      "collect-stats",
      { publicationId },
      { runAt: new Date(Date.now() + 6 * 60 * 60_000), dedupeKey: `stats:${publicationId}` },
    );
    return;
  }

  await prisma.stat.create({ data: { publicationId, ...stats } });

  for (const c of comments) {
    await prisma.comment
      .upsert({
        where: { publicationId_externalId: { publicationId, externalId: c.externalId } },
        update: { likeCount: c.likeCount },
        create: {
          publicationId,
          externalId: c.externalId,
          author: c.author,
          text: c.text,
          likeCount: c.likeCount,
          publishedAt: c.publishedAt ?? null,
        },
      })
      .catch(() => {});
  }

  log.info(`${pub.platform} ${publicationId} → ${stats.views} vues, ${comments.length} comm.`);

  // Replanifie une collecte dans 6h (cadence de rafraîchissement).
  await enqueue(
    "collect-stats",
    { publicationId },
    { runAt: new Date(Date.now() + 6 * 60 * 60_000), dedupeKey: `stats:${publicationId}` },
  );
}
