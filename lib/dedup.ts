// Déduplication de contenu (niveau 2) : éviter qu'un même MOMENT sorte deux
// fois alors qu'il a été clippé sous deux identifiants différents (deux clips
// Twitch, ou un segment YouTube qui recoupe un clip du même moment).
//
// Deux signaux complémentaires :
//  1) Chevauchement intra-source : même `sourceVideoId` + intervalles
//     [start,end] qui se recouvrent au-delà d'un seuil.
//  2) Empreinte perceptuelle : distance de Hamming faible entre fingerprints.

import { prisma } from "./db";
import { config } from "./config";
import { FINGERPRINT_BITS, hammingDistance } from "./video/fingerprint";

export interface DedupCandidate {
  profileId: string;
  excludeClipId: string;
  fingerprint?: string | null;
  sourceVideoId?: string | null;
  startSec?: number | null;
  endSec?: number | null;
}

export interface DuplicateMatch {
  clipId: string;
  reason: "overlap" | "fingerprint";
  detail: string;
}

/** Retourne le premier doublon trouvé pour ce clip, ou null. */
export async function findDuplicate(c: DedupCandidate): Promise<DuplicateMatch | null> {
  // Statuts d'un clip "retenu" (déjà publié ou en cours), donc qui compte.
  const keptStatus = { in: ["ready", "titling", "rendering", "publishing", "done"] };

  // 1) Chevauchement sur la même vidéo source.
  if (c.sourceVideoId && c.startSec != null && c.endSec != null) {
    const sameVideo = await prisma.clip.findMany({
      where: {
        profileId: c.profileId,
        sourceVideoId: c.sourceVideoId,
        id: { not: c.excludeClipId },
        status: keptStatus,
      },
      select: { id: true, startSec: true, endSec: true },
    });
    for (const o of sameVideo) {
      if (o.startSec == null || o.endSec == null) continue;
      const ratio = overlapRatio([c.startSec, c.endSec], [o.startSec, o.endSec]);
      if (ratio >= config.dedup.overlapRatio) {
        return {
          clipId: o.id,
          reason: "overlap",
          detail: `recouvrement ${(ratio * 100).toFixed(0)}% sur la même vidéo`,
        };
      }
    }
  }

  // 2) Empreinte perceptuelle proche.
  if (c.fingerprint) {
    const maxDistance = Math.round(config.dedup.maxRatio * FINGERPRINT_BITS);
    const withFp = await prisma.clip.findMany({
      where: {
        profileId: c.profileId,
        fingerprint: { not: null },
        id: { not: c.excludeClipId },
        status: keptStatus,
      },
      select: { id: true, fingerprint: true },
    });
    for (const o of withFp) {
      if (!o.fingerprint) continue;
      const d = hammingDistance(c.fingerprint, o.fingerprint);
      if (d <= maxDistance) {
        return {
          clipId: o.id,
          reason: "fingerprint",
          detail: `distance ${d}/${FINGERPRINT_BITS} (seuil ${maxDistance})`,
        };
      }
    }
  }

  return null;
}

/** Fraction de recouvrement de deux intervalles (par rapport au plus court). */
function overlapRatio(a: [number, number], b: [number, number]): number {
  const start = Math.max(a[0], b[0]);
  const end = Math.min(a[1], b[1]);
  const inter = Math.max(0, end - start);
  const shortest = Math.min(a[1] - a[0], b[1] - b[0]);
  return shortest > 0 ? inter / shortest : 0;
}
