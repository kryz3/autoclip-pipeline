// Job "publish" : prépare les brouillons (TikTok inbox + Instagram container),
// crée les Publications, notifie sur Telegram, puis planifie la collecte de stats.
import { prisma } from "../../lib/db";
import { logger } from "../../lib/log";
import { enqueue } from "../../lib/queue";
import { abs } from "../../lib/storage";
import { publishTikTokDraft } from "../../lib/publishers/tiktok";
import { publishInstagramDraft } from "../../lib/publishers/instagram";
import { publishYouTube } from "../../lib/publishers/youtube";
import { notifyDraftReady } from "../../lib/notify/telegram";
import { youtubeQuotaLeft } from "../../lib/quota";
import type { PublishInput, PublishResult } from "../../lib/publishers/types";

const log = logger("job:publish");

export async function handlePublish(payload: Record<string, unknown>): Promise<void> {
  const clipId = String(payload.clipId ?? "");
  const clip = await prisma.clip.findUnique({
    where: { id: clipId },
    include: { profile: true },
  });
  if (!clip || !clip.renderPath) return;

  await prisma.clip.update({ where: { id: clipId }, data: { status: "publishing" } });

  const hashtags = (clip.hashtags ?? "").split(/\s+/).filter(Boolean);
  const input: PublishInput = {
    profile: {
      id: clip.profile.id,
      name: clip.profile.name,
      igUserId: clip.profile.igUserId,
      igAccessToken: clip.profile.igAccessToken,
      ttOpenId: clip.profile.ttOpenId,
      ttAccessToken: clip.profile.ttAccessToken,
      ytChannelId: clip.profile.ytChannelId,
      ytAccessToken: clip.profile.ytAccessToken,
      telegramChatId: clip.profile.telegramChatId,
    },
    clip: {
      id: clip.id,
      title: clip.title ?? clip.sourceTitle ?? "Clip",
      caption: clip.caption ?? "",
      hashtags,
      renderPath: abs(clip.renderPath),
      thumbnailPath: clip.thumbnailPath ? abs(clip.thumbnailPath) : undefined,
    },
    publicVideoUrl: undefined, // local : pas d'URL publique (post manuel via Telegram)
  };

  // Prépare uniquement les destinations activées sur le profil.
  const results: PublishResult[] = [];
  if (clip.profile.publishTiktok) results.push(await publishTikTokDraft(input));
  if (clip.profile.publishInstagram) results.push(await publishInstagramDraft(input));
  if (clip.profile.publishYoutube) {
    // Respecte le quota YouTube du jour.
    if ((await youtubeQuotaLeft()) <= 0) {
      results.push({
        platform: "youtube",
        mode: "draft",
        status: "pending",
        error: "quota YouTube du jour atteint",
        needsManualPublish: true,
      });
    } else {
      results.push(await publishYouTube(input, { isShort: true }));
    }
  }

  for (const r of results) {
    await prisma.publication.create({
      data: {
        clipId: clip.id,
        profileId: clip.profileId,
        platform: r.platform,
        mode: r.mode,
        status: r.status,
        externalId: r.externalId ?? null,
        postUrl: r.postUrl ?? null,
        error: r.error ?? null,
        uploadedAt: r.status === "uploaded" ? new Date() : null,
      },
    });
  }

  // Notif Telegram : brouillon prêt, à publier manuellement.
  if (clip.profile.telegramChatId) {
    await notifyDraftReady({
      chatId: clip.profile.telegramChatId,
      profileName: clip.profile.name,
      title: input.clip.title,
      caption: input.clip.caption,
      hashtags,
      platforms: results
        .filter((r) => r.status !== "failed")
        .map((r) => r.platform),
      videoPath: input.clip.renderPath,
    });
  }

  await prisma.clip.update({ where: { id: clipId }, data: { status: "done" } });
  log.info(`${clipId} → brouillons prêts (${results.map((r) => `${r.platform}:${r.status}`).join(", ")})`);

  // Planifie une première collecte de stats dans 1h pour chaque publication.
  const pubs = await prisma.publication.findMany({ where: { clipId: clip.id } });
  for (const p of pubs) {
    await enqueue(
      "collect-stats",
      { publicationId: p.id },
      { runAt: new Date(Date.now() + 60 * 60_000), dedupeKey: `stats:${p.id}` },
    );
  }
}
