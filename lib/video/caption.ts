// Génère une "bulle caption" en PNG transparent (coins arrondis, texte wrappé)
// via ImageMagick. Indépendant du filtre drawtext de ffmpeg (souvent absent).
// L'overlay du PNG sur la vidéo est fait par ffmpeg (filtre `overlay`).
import fs from "node:fs";
import path from "node:path";
import { config } from "../config";
import { run, which } from "../exec";
import { logger } from "../log";
import type { CaptionStyle } from "./render";

const log = logger("video:caption");

// Polices candidates (1re existante retenue). Surchargable via CAPTION_FONT.
const FONT_CANDIDATES = [
  process.env.CAPTION_FONT,
  "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
  "/System/Library/Fonts/Supplemental/Arial.ttf",
  "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
  "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
].filter(Boolean) as string[];

function resolveFont(): string | null {
  for (const f of FONT_CANDIDATES) if (fs.existsSync(f)) return f;
  return null;
}

export interface CaptionBubble {
  pngPath: string;
  width: number;
  height: number;
}

/**
 * Construit la bulle. Retourne null si ImageMagick ou la police manquent
 * (le rendu se fera alors sans caption, sans planter).
 */
export async function buildCaptionBubble(
  externalId: string,
  text: string,
  style?: CaptionStyle,
): Promise<CaptionBubble | null> {
  const bin = (await which("magick")) ? "magick" : (await which("convert")) ? "convert" : null;
  if (!bin) {
    log.warn("ImageMagick absent → rendu sans bulle caption");
    return null;
  }
  const font = resolveFont();
  if (!font) {
    log.warn("Aucune police trouvée (définir CAPTION_FONT) → rendu sans bulle");
    return null;
  }

  const fontSize = style?.fontSize ?? 56;
  const textColor = style?.textColor ?? "white";
  const boxColor = imColor(style?.boxColor ?? "black@0.6");
  const wrapWidth = 860; // largeur de wrap du texte (sur 1080 de large)
  const txtPng = path.join(config.paths.tmp, `${externalId}.txt.png`);
  const outPng = path.join(config.paths.tmp, `${externalId}.bubble.png`);

  // 1) Bloc de texte wrappé, fond transparent.
  await run(bin, [
    "-background", "none",
    "-fill", textColor,
    "-font", font,
    "-pointsize", String(fontSize),
    "-size", `${wrapWidth}x`,
    `caption:${text}`,
    txtPng,
  ]);

  // 2) Dimensions du bloc texte.
  const { stdout } = await run(bin, ["identify", "-format", "%w %h", txtPng]);
  const [w, h] = stdout.trim().split(/\s+/).map(Number);
  const padX = 48;
  const padY = 34;
  const bw = w + padX * 2;
  const bh = h + padY * 2;
  const radius = 34;

  // 3) Rectangle arrondi (la bulle) + composite du texte centré.
  await run(bin, [
    "-size", `${bw}x${bh}`,
    "xc:none",
    "-fill", boxColor,
    "-draw", `roundrectangle 0,0,${bw - 1},${bh - 1},${radius},${radius}`,
    txtPng,
    "-gravity", "center",
    "-composite",
    outPng,
  ]);

  fs.rmSync(txtPng, { force: true });
  return { pngPath: outPng, width: bw, height: bh };
}

// Convertit une couleur ffmpeg "black@0.6" en couleur ImageMagick "rgba(0,0,0,0.6)".
function imColor(c: string): string {
  const m = c.match(/^([a-z]+)@([0-9.]+)$/i);
  if (!m) return c;
  const named: Record<string, [number, number, number]> = {
    black: [0, 0, 0],
    white: [255, 255, 255],
  };
  const rgb = named[m[1].toLowerCase()] ?? [0, 0, 0];
  return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${m[2]})`;
}
