// Source YouTube : on liste les vidéos récentes via yt-dlp (pas de clé requise),
// ou via la Data API si YOUTUBE_API_KEY est fournie. Le transcript (sous-titres
// auto) sert à la segmentation IA.
//
// handle peut être : une chaîne (@handle / channel URL), une playlist, ou une
// vidéo unique.

import { config } from "../config";
import { run } from "../exec";
import { logger } from "../log";
import type { TranscriptCue } from "../llm/segment";
import type { DiscoveredItem, ScanContext } from "./types";

const log = logger("src:youtube");

/** Normalise un handle en URL exploitable par yt-dlp. */
function toUrl(handle: string): string {
  if (handle.startsWith("http")) return handle;
  if (handle.startsWith("@")) return `https://www.youtube.com/${handle}/videos`;
  if (handle.startsWith("PL") || handle.startsWith("UU"))
    return `https://www.youtube.com/playlist?list=${handle}`;
  return `https://www.youtube.com/${handle}/videos`;
}

export async function scanYouTube(ctx: ScanContext): Promise<DiscoveredItem[]> {
  const url = toUrl(ctx.handle);
  const limit = ctx.limit ?? 5;

  // yt-dlp en mode "flat playlist" : liste les vidéos sans les télécharger.
  // --print en JSON pour parser proprement.
  try {
    const { stdout } = await run("yt-dlp", [
      "--flat-playlist",
      "--no-warnings",
      "-I",
      `1:${limit}`,
      "--print",
      "%(.{id,title,duration,view_count,upload_date})j",
      url,
    ]);

    const items: DiscoveredItem[] = stdout
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line))
      .map((v: any) => ({
        sourceType: "youtube" as const,
        externalId: v.id,
        externalUrl: `https://www.youtube.com/watch?v=${v.id}`,
        title: v.title ?? "Vidéo YouTube",
        durationSec: v.duration ?? undefined,
        // Une vidéo YouTube est généralement longue → segmentation IA requise.
        isAlreadyShort: (v.duration ?? 999) <= 60,
        viewCount: v.view_count ?? undefined,
        publishedAt: parseUploadDate(v.upload_date),
      }));

    log.info(`${items.length} vidéos trouvées pour ${ctx.handle}`);
    return items;
  } catch (err) {
    log.error(`Scan YouTube échoué (${ctx.handle})`, err);
    return [];
  }
}

function parseUploadDate(d?: string): Date | undefined {
  if (!d || d.length !== 8) return undefined;
  return new Date(`${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`);
}

/**
 * Récupère le transcript (sous-titres auto VTT) d'une vidéo via yt-dlp.
 * Renvoie des cues horodatés pour la segmentation IA. [] si indisponible.
 */
export async function fetchTranscript(videoUrl: string): Promise<TranscriptCue[]> {
  try {
    const out = config.paths.tmp;
    const id = videoUrl.split("v=")[1]?.slice(0, 11) ?? "vid";
    await run("yt-dlp", [
      "--skip-download",
      "--write-auto-subs",
      "--write-subs", // sous-titres manuels si présents (plus fiables)
      "--sub-langs",
      "en.*,fr.*",
      "--sub-format",
      "vtt",
      "--no-warnings",
      // Robustesse face aux 429 transitoires de YouTube.
      "--retries",
      "5",
      "--retry-sleep",
      "5",
      "--sleep-requests",
      "1",
      "-o",
      `${out}/${id}.%(ext)s`,
      videoUrl,
    ]);

    // Lit le premier .vtt produit.
    const fs = await import("node:fs/promises");
    const files = (await fs.readdir(out)).filter((f) => f.startsWith(id) && f.endsWith(".vtt"));
    if (files.length === 0) return [];
    const vtt = await fs.readFile(`${out}/${files[0]}`, "utf8");
    return parseVtt(vtt);
  } catch (err) {
    log.warn("Transcript indisponible", err);
    return [];
  }
}

/** Parseur VTT minimal -> cues {start,end,text}. */
export function parseVtt(vtt: string): TranscriptCue[] {
  const cues: TranscriptCue[] = [];
  const blocks = vtt.split(/\n\n+/);
  for (const block of blocks) {
    const m = block.match(
      /(\d{2}):(\d{2}):(\d{2})\.(\d{3})\s+-->\s+(\d{2}):(\d{2}):(\d{2})\.(\d{3})/,
    );
    if (!m) continue;
    const start = +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4] / 1000;
    const end = +m[5] * 3600 + +m[6] * 60 + +m[7] + +m[8] / 1000;
    const text = block
      .split("\n")
      .slice(1)
      .join(" ")
      .replace(/<[^>]+>/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (text) cues.push({ start, end, text });
  }
  return cues;
}
