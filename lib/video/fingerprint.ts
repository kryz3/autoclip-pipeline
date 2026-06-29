// Empreinte perceptuelle d'une vidéo : on échantillonne quelques frames, on
// calcule un dHash (gradient horizontal) 64 bits par frame, et on concatène.
// Deux vidéos du même contenu donnent des empreintes proches (distance de
// Hamming faible), même avec un léger recadrage/réencodage.
//
// dHash : frame ramenée en 9×8 niveaux de gris ; pour chaque pixel on compare
// au voisin de droite → 8×8 = 64 bits robustes aux variations de luminosité.

import { runCapture } from "../exec";
import { logger } from "../log";

const log = logger("video:fingerprint");

// Instants d'échantillonnage (fractions de la durée).
const SAMPLE_FRACTIONS = [0.15, 0.4, 0.6, 0.85];
export const FINGERPRINT_BITS = SAMPLE_FRACTIONS.length * 64;

/**
 * Calcule l'empreinte hex d'une vidéo. Retourne null si impossible (fichier
 * absent, ffmpeg en échec). Format : chaîne hex (longueur = bits/4).
 */
export async function computeFingerprint(
  videoPath: string,
  durationSec: number,
): Promise<string | null> {
  try {
    let bits = "";
    for (const frac of SAMPLE_FRACTIONS) {
      const t = Math.max(0, durationSec * frac);
      const gray = await extractGrayFrame(videoPath, t);
      bits += dHash(gray);
    }
    if (bits.length !== FINGERPRINT_BITS) return null;
    return bitsToHex(bits);
  } catch (err) {
    log.warn("Empreinte non calculée", err);
    return null;
  }
}

/** Extrait une frame en 9×8 niveaux de gris (72 octets bruts) via ffmpeg. */
async function extractGrayFrame(videoPath: string, t: number): Promise<Buffer> {
  const buf = await runCapture(
    "ffmpeg",
    [
      "-v", "error",
      "-ss", String(t),
      "-i", videoPath,
      "-frames:v", "1",
      "-vf", "scale=9:8,format=gray",
      "-f", "rawvideo",
      "-",
    ],
    { timeoutMs: 30_000 },
  );
  return buf;
}

/** dHash 64 bits à partir d'une frame 9×8 grayscale (72 octets). */
function dHash(gray: Buffer): string {
  const cols = 9;
  const rows = 8;
  if (gray.length < cols * rows) return "0".repeat(64);
  let bits = "";
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols - 1; x++) {
      const left = gray[y * cols + x];
      const right = gray[y * cols + x + 1];
      bits += left > right ? "1" : "0";
    }
  }
  return bits; // 8×8 = 64 bits
}

function bitsToHex(bits: string): string {
  let hex = "";
  for (let i = 0; i < bits.length; i += 4) {
    hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  }
  return hex;
}

function hexToBits(hex: string): string {
  let bits = "";
  for (const c of hex) bits += parseInt(c, 16).toString(2).padStart(4, "0");
  return bits;
}

/** Distance de Hamming entre deux empreintes hex (nb de bits différents). */
export function hammingDistance(a: string, b: string): number {
  const ba = hexToBits(a);
  const bb = hexToBits(b);
  const n = Math.min(ba.length, bb.length);
  let d = 0;
  for (let i = 0; i < n; i++) if (ba[i] !== bb[i]) d++;
  // Pénalise une éventuelle différence de longueur.
  return d + Math.abs(ba.length - bb.length);
}

/** Similarité 0..1 (1 = identique). */
export function similarity(a: string, b: string): number {
  return 1 - hammingDistance(a, b) / FINGERPRINT_BITS;
}
