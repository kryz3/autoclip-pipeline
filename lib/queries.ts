// Couche de lecture pour le dashboard (agrégats à partir du dernier snapshot
// de stats de chaque publication). Server-only.
import "server-only";
import { prisma } from "./db";
import { NICHES } from "./enums";

export interface Totals {
  views: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  reach: number;
}

const EMPTY: Totals = { views: 0, likes: 0, comments: 0, shares: 0, saves: 0, reach: 0 };

function add(a: Totals, b: Partial<Totals>): Totals {
  return {
    views: a.views + (b.views ?? 0),
    likes: a.likes + (b.likes ?? 0),
    comments: a.comments + (b.comments ?? 0),
    shares: a.shares + (b.shares ?? 0),
    saves: a.saves + (b.saves ?? 0),
    reach: a.reach + (b.reach ?? 0),
  };
}

/** Dernier snapshot de stats par publication, agrégé. Filtrable par profil/plateforme. */
async function aggregate(where: { profileId?: string; platform?: string }): Promise<Totals> {
  const pubs = await prisma.publication.findMany({
    where,
    select: { stats: { orderBy: { fetchedAt: "desc" }, take: 1 } },
  });
  return pubs.reduce((acc, p) => (p.stats[0] ? add(acc, p.stats[0]) : acc), EMPTY);
}

export interface GlobalOverview {
  profileCount: number;
  clipCount: number;
  publishedCount: number;
  pendingDrafts: number;
  totals: Totals;
  byPlatform: { tiktok: Totals; instagram: Totals; youtube: Totals };
}

export async function getGlobalOverview(): Promise<GlobalOverview> {
  const [profileCount, clipCount, publishedCount, pendingDrafts, totals, tiktok, instagram, youtube] =
    await Promise.all([
      prisma.profile.count(),
      prisma.clip.count(),
      prisma.publication.count({ where: { status: "published" } }),
      prisma.publication.count({ where: { status: { in: ["pending", "uploaded"] } } }),
      aggregate({}),
      aggregate({ platform: "tiktok" }),
      aggregate({ platform: "instagram" }),
      aggregate({ platform: "youtube" }),
    ]);
  return {
    profileCount,
    clipCount,
    publishedCount,
    pendingDrafts,
    totals,
    byPlatform: { tiktok, instagram, youtube },
  };
}

export interface ProfileCard {
  id: string;
  name: string;
  niche: string;
  nicheLabel: string;
  active: boolean;
  clipCount: number;
  draftCount: number;
  totals: Totals;
}

export async function getProfileCards(): Promise<ProfileCard[]> {
  const profiles = await prisma.profile.findMany({ orderBy: { createdAt: "asc" } });
  return Promise.all(
    profiles.map(async (p) => {
      const [clipCount, draftCount, totals] = await Promise.all([
        prisma.clip.count({ where: { profileId: p.id } }),
        prisma.publication.count({
          where: { profileId: p.id, status: { in: ["pending", "uploaded"] } },
        }),
        aggregate({ profileId: p.id }),
      ]);
      return {
        id: p.id,
        name: p.name,
        niche: p.niche,
        nicheLabel: NICHES.find((n) => n.key === p.niche)?.label ?? p.niche,
        active: p.active,
        clipCount,
        draftCount,
        totals,
      };
    }),
  );
}

export async function getProfileDetail(profileId: string) {
  const profile = await prisma.profile.findUnique({
    where: { id: profileId },
    include: { sources: true },
  });
  if (!profile) return null;

  const clips = await prisma.clip.findMany({
    where: { profileId },
    orderBy: { createdAt: "desc" },
    take: 50,
    include: {
      publications: {
        include: {
          stats: { orderBy: { fetchedAt: "desc" }, take: 1 },
          comments: { orderBy: { fetchedAt: "desc" }, take: 5 },
        },
      },
    },
  });

  const [tiktok, instagram, youtube] = await Promise.all([
    aggregate({ profileId, platform: "tiktok" }),
    aggregate({ profileId, platform: "instagram" }),
    aggregate({ profileId, platform: "youtube" }),
  ]);

  return {
    profile,
    nicheLabel: NICHES.find((n) => n.key === profile.niche)?.label ?? profile.niche,
    clips,
    byPlatform: { tiktok, instagram, youtube },
  };
}

/** Clips générés en attente de validation (status "ready"), tous profils. */
export async function getReadyClips(take = 12) {
  return prisma.clip.findMany({
    where: { status: "ready" },
    orderBy: { createdAt: "desc" },
    take,
    select: {
      id: true,
      title: true,
      sourceTitle: true,
      thumbnailPath: true,
      kind: true,
      durationSec: true,
      profile: { select: { name: true } },
    },
  });
}

export async function getRecentComments(profileId: string, take = 15) {
  return prisma.comment.findMany({
    where: { publication: { profileId } },
    orderBy: { fetchedAt: "desc" },
    take,
    include: { publication: { select: { platform: true, clip: { select: { title: true } } } } },
  });
}
