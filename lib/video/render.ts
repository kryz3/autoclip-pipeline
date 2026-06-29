// Rendu final ffmpeg, format portrait 9:16 (1080x1920) :
//  - fond = copie de la vidéo AGRANDIE pour remplir + FLOUTÉE (gblur)
//  - premier plan = la vidéo d'origine (16:9) mise à l'échelle et centrée
//  - par-dessus : une "bulle caption" PNG (générée par ImageMagick, pas de
//    sous-titres) incrustée via le filtre `overlay`.
// Génère aussi une miniature.

import fs from "node:fs/promises";
import path from "node:path";
import { config } from "../config";
import { run } from "../exec";
import { logger } from "../log";
import { ensureStorage } from "../storage";
import { buildCaptionBubble } from "./caption";

const log = logger("video:render");

// Formats de sortie.
//  - short : 9:16 vertical (TikTok / Reels / Shorts), fond flouté + bulle
//  - long  : 16:9 paysage (vidéo YouTube classique, segments de compilation)
export const DIMENSIONS = {
  short: { w: 1080, h: 1920 },
  long: { w: 1920, h: 1080 },
} as const;

export type VideoFormat = keyof typeof DIMENSIONS;

export interface CaptionStyle {
  position?: "top" | "bottom" | "center"; // emplacement de la bulle
  fontSize?: number;
  boxColor?: string; // ex: "black@0.6"
  textColor?: string; // ex: "white"
  blurSigma?: number; // intensité du flou de fond (def 30)
}

export interface RenderInput {
  sourcePath: string; // média source (absolu)
  externalId: string;
  startSec?: number;
  endSec?: number;
  caption?: string | null; // texte de la bulle (ignoré en format long)
  style?: CaptionStyle;
  format?: VideoFormat; // "short" (def) | "long"
  outPath?: string; // chemin de sortie explicite (sinon storage/renders/<id>.mp4)
}

export interface RenderResult {
  renderPath: string;
  thumbnailPath: string;
  durationSec: number;
}

export async function renderClip(input: RenderInput): Promise<RenderResult> {
  await ensureStorage();
  const format: VideoFormat = input.format ?? "short";
  const { w: W, h: H } = DIMENSIONS[format];
  const renderPath = input.outPath ?? path.join(config.paths.renders, `${input.externalId}.mp4`);
  const thumbnailPath = path.join(config.paths.thumbs, `${input.externalId}.jpg`);
  const start = input.startSec ?? 0;
  const end = input.endSec ?? start + 30;
  const duration = Math.max(1, end - start);

  if (config.dryRun) {
    log.info(`[DRY_RUN] rendu simulé (${format}) → ${renderPath} (${duration.toFixed(1)}s)`);
    return { renderPath, thumbnailPath, durationSec: duration };
  }

  // 1) Bulle caption en PNG : seulement en format court (les Shorts/Reels).
  const bubble =
    format === "short" && input.caption?.trim()
      ? await buildCaptionBubble(input.externalId, input.caption.trim(), input.style)
      : null;

  // 2) Composition : fond flouté agrandi + vidéo centrée "contain" (cadre W×H).
  const sigma = input.style?.blurSigma ?? 30;
  const ffArgs = ["-y", "-ss", String(start), "-i", input.sourcePath];

  let filter =
    `[0:v]split=2[bg][fg];` +
    `[bg]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},gblur=sigma=${sigma}[bgb];` +
    `[fg]scale=${W}:${H}:force_original_aspect_ratio=decrease[fgs];` +
    `[bgb][fgs]overlay=(W-w)/2:(H-h)/2[base]`;
  let lastLabel = "[base]";

  if (bubble) {
    ffArgs.push("-i", bubble.pngPath);
    filter += `;[base][1:v]overlay=(W-w)/2:${captionY(input.style?.position)}[out]`;
    lastLabel = "[out]";
  }

  ffArgs.push(
    "-filter_complex", filter,
    "-map", lastLabel,
    "-map", "0:a?",
    "-t", String(duration),
    "-c:v", "libx264",
    "-preset", "veryfast",
    "-crf", "20",
    "-pix_fmt", "yuv420p",
    "-c:a", "aac",
    "-b:a", "128k",
    "-r", "30",
    "-movflags", "+faststart",
    renderPath,
  );

  await run("ffmpeg", ffArgs, { timeoutMs: 10 * 60_000 });

  // 3) Miniature : une frame du rendu final.
  await run("ffmpeg", [
    "-y",
    "-ss",
    String(Math.min(1, duration / 2)),
    "-i",
    renderPath,
    "-frames:v",
    "1",
    thumbnailPath,
  ]);

  if (bubble) await fs.rm(bubble.pngPath, { force: true }).catch(() => {});
  log.info(`Rendu OK ${input.externalId} (${duration.toFixed(1)}s, 9:16 fond flouté${bubble ? " + bulle" : ""})`);
  return { renderPath, thumbnailPath, durationSec: duration };
}

// Expression `y` de l'overlay caption (H = hauteur cadre, h = hauteur bulle).
function captionY(position?: "top" | "bottom" | "center"): string {
  if (position === "top") return "H*0.08";
  if (position === "center") return "(H-h)/2";
  return "H*0.80-h"; // bottom par défaut
}
