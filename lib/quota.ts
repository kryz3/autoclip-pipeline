// Quota d'uploads YouTube par jour (Data API ~6/jour).
import { prisma } from "./db";
import { config } from "./config";

function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

/** Nombre d'uploads YouTube réussis aujourd'hui. */
export async function youtubeUploadsToday(): Promise<number> {
  return prisma.publication.count({
    where: { platform: "youtube", status: "uploaded", uploadedAt: { gte: startOfToday() } },
  });
}

/** Uploads YouTube restants aujourd'hui (>= 0). */
export async function youtubeQuotaLeft(): Promise<number> {
  return Math.max(0, config.youtube.dailyUploads - (await youtubeUploadsToday()));
}
