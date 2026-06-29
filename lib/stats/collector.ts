// Récupération des statistiques et commentaires d'une publication.
// - TikTok : Display API (video/list, video/query) selon scopes accordés.
// - Instagram : Graph API insights (plays, likes, comments, reach...).
// Aucune donnée simulée : sans token / hors-ligne, on ne remonte RIEN (stats
// null), pour ne garder que des chiffres réels dans le dashboard.

import { config } from "../config";
import { logger } from "../log";

const log = logger("stats");

export interface StatSnapshot {
  views: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  reach: number;
}

export interface FetchedComment {
  externalId: string;
  author: string;
  text: string;
  likeCount: number;
  publishedAt?: Date;
}

export interface CollectResult {
  stats: StatSnapshot | null; // null = aucune donnée réelle à enregistrer
  comments: FetchedComment[];
}

export async function collectStats(pub: {
  platform: string;
  externalId?: string | null;
  accessToken?: string | null;
}): Promise<CollectResult> {
  // Sans token / hors-ligne : rien à remonter (plus de données simulées).
  if (config.dryRun || !pub.externalId || !pub.accessToken) {
    return { stats: null, comments: [] };
  }
  try {
    if (pub.platform === "instagram") return await collectInstagram(pub.externalId, pub.accessToken);
    if (pub.platform === "tiktok") return await collectTikTok(pub.externalId, pub.accessToken);
  } catch (err) {
    log.error(`Collecte ${pub.platform} échouée`, err);
  }
  return { stats: null, comments: [] };
}

async function collectInstagram(mediaId: string, token: string): Promise<CollectResult> {
  const fields = "plays,likes,comments,reach,saved,shares";
  const res = await fetch(
    `https://graph.facebook.com/v21.0/${mediaId}/insights?metric=${fields}&access_token=${token}`,
  );
  const data = (await res.json()) as any;
  const m: Record<string, number> = {};
  for (const item of data.data ?? []) m[item.name] = item.values?.[0]?.value ?? 0;
  return {
    stats: {
      views: m.plays ?? 0,
      likes: m.likes ?? 0,
      comments: m.comments ?? 0,
      shares: m.shares ?? 0,
      saves: m.saved ?? 0,
      reach: m.reach ?? 0,
    },
    comments: [], // commentaires : endpoint /{media-id}/comments (à brancher)
  };
}

async function collectTikTok(videoId: string, token: string): Promise<CollectResult> {
  const res = await fetch(
    "https://open.tiktokapis.com/v2/video/query/?fields=like_count,comment_count,share_count,view_count",
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ filters: { video_ids: [videoId] } }),
    },
  );
  const data = (await res.json()) as any;
  const v = data.data?.videos?.[0] ?? {};
  return {
    stats: {
      views: v.view_count ?? 0,
      likes: v.like_count ?? 0,
      comments: v.comment_count ?? 0,
      shares: v.share_count ?? 0,
      saves: 0,
      reach: v.view_count ?? 0,
    },
    comments: [],
  };
}
