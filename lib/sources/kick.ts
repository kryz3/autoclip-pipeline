// Source Kick : pas d'API publique officielle stable. On utilise l'endpoint
// public non-documenté v2 pour lister les clips d'une chaîne. yt-dlp sait
// télécharger les URLs de clips Kick.
//
// handle = slug de la chaîne (ex: "adin"). À surveiller : endpoint non garanti.

import { logger } from "../log";
import type { DiscoveredItem, ScanContext } from "./types";

const log = logger("src:kick");

export async function scanKick(ctx: ScanContext): Promise<DiscoveredItem[]> {
  try {
    const res = await fetch(
      `https://kick.com/api/v2/channels/${encodeURIComponent(ctx.handle)}/clips?sort=date&time=week`,
      {
        headers: {
          Accept: "application/json",
          // Kick filtre par User-Agent ; on en met un réaliste.
          "User-Agent":
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36",
        },
      },
    );
    if (!res.ok) {
      log.warn(`Kick ${ctx.handle} → HTTP ${res.status} (endpoint instable)`);
      return [];
    }
    const data = (await res.json()) as { clips?: any[] };
    const items: DiscoveredItem[] = (data.clips ?? [])
      .slice(0, ctx.limit ?? 10)
      .map((c: any) => ({
        sourceType: "kick" as const,
        externalId: String(c.id),
        externalUrl: `https://kick.com/${ctx.handle}/clips/${c.id}`,
        title: c.title ?? "Clip Kick",
        durationSec: c.duration,
        isAlreadyShort: true,
        publishedAt: c.created_at ? new Date(c.created_at) : undefined,
        viewCount: c.views,
      }));
    log.info(`${items.length} clips trouvés pour ${ctx.handle}`);
    return items;
  } catch (err) {
    log.error(`Scan Kick échoué (${ctx.handle})`, err);
    return [];
  }
}
