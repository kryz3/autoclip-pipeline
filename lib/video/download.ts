// Téléchargement du média source via yt-dlp (YouTube, clips Twitch/Kick).
import path from "node:path";
import { config } from "../config";
import { run } from "../exec";
import { logger } from "../log";
import { ensureStorage } from "../storage";

const log = logger("video:download");

export interface DownloadResult {
  filePath: string; // chemin absolu du fichier téléchargé
  durationSec?: number;
}

/**
 * Télécharge en mp4 (<=1080p) dans storage/sources. En DRY_RUN, ne télécharge
 * rien et renvoie un chemin factice (la mécanique du pipeline reste testable).
 */
export async function downloadMedia(
  externalUrl: string,
  externalId: string,
): Promise<DownloadResult> {
  await ensureStorage();
  const outPath = path.join(config.paths.sources, `${externalId}.mp4`);

  if (config.dryRun) {
    log.info(`[DRY_RUN] téléchargement simulé → ${outPath}`);
    return { filePath: outPath, durationSec: undefined };
  }

  await run(
    "yt-dlp",
    [
      "-f",
      "bv*[height<=1080][ext=mp4]+ba[ext=m4a]/b[height<=1080]/b",
      "--merge-output-format",
      "mp4",
      "--no-warnings",
      "--no-playlist",
      "-o",
      outPath,
      externalUrl,
    ],
    { timeoutMs: 10 * 60_000 },
  );

  const durationSec = await probeDuration(outPath);
  log.info(`Téléchargé ${externalId} (${durationSec ?? "?"}s)`);
  return { filePath: outPath, durationSec };
}

/** Durée d'un fichier média via ffprobe. */
export async function probeDuration(filePath: string): Promise<number | undefined> {
  try {
    const { stdout } = await run("ffprobe", [
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "default=noprint_wrappers=1:nokey=1",
      filePath,
    ]);
    const d = Number.parseFloat(stdout.trim());
    return Number.isFinite(d) ? d : undefined;
  } catch {
    return undefined;
  }
}
