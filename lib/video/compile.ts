// Assemble plusieurs clips déjà rendus (9:16) en une seule vidéo "compilation"
// via le démuxeur concat de ffmpeg (ré-encodage pour tolérer de légères
// différences de paramètres entre clips).
import fs from "node:fs/promises";
import path from "node:path";
import { config } from "../config";
import { run } from "../exec";
import { logger } from "../log";
import { ensureStorage } from "../storage";
import { probeDuration } from "./download";

const log = logger("video:compile");

export interface CompileResult {
  renderPath: string;
  durationSec: number;
  clipCount: number;
}

export async function compileClips(
  externalId: string,
  clipPaths: string[],
): Promise<CompileResult> {
  await ensureStorage();
  const renderPath = path.join(config.paths.renders, `${externalId}.mp4`);

  if (config.dryRun) {
    log.info(`[DRY_RUN] compilation simulée de ${clipPaths.length} clips → ${renderPath}`);
    return { renderPath, durationSec: 0, clipCount: clipPaths.length };
  }

  // Fichier liste pour le démuxeur concat.
  const listPath = path.join(config.paths.tmp, `${externalId}.concat.txt`);
  const listContent = clipPaths.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join("\n");
  await fs.writeFile(listPath, listContent, "utf8");

  await run(
    "ffmpeg",
    [
      "-y",
      "-f", "concat",
      "-safe", "0",
      "-i", listPath,
      "-c:v", "libx264",
      "-preset", "veryfast",
      "-crf", "20",
      "-pix_fmt", "yuv420p",
      "-r", "30",
      "-c:a", "aac",
      "-b:a", "128k",
      "-movflags", "+faststart",
      renderPath,
    ],
    { timeoutMs: 20 * 60_000 },
  );

  await fs.rm(listPath, { force: true }).catch(() => {});
  const durationSec = (await probeDuration(renderPath)) ?? 0;
  log.info(`Compilation OK ${externalId} (${clipPaths.length} clips, ${durationSec.toFixed(0)}s)`);
  return { renderPath, durationSec, clipCount: clipPaths.length };
}
