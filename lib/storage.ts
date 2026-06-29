// Gestion des chemins de fichiers générés (sous STORAGE_DIR).
import fs from "node:fs/promises";
import path from "node:path";
import { config } from "./config";

/** Crée tous les sous-dossiers de travail s'ils n'existent pas. */
export async function ensureStorage(): Promise<void> {
  for (const dir of Object.values(config.paths)) {
    await fs.mkdir(dir, { recursive: true });
  }
}

/** Chemin absolu à partir d'un chemin relatif à STORAGE_DIR (stocké en BDD). */
export function abs(relative: string): string {
  return path.join(config.storageDir, relative);
}

/** Chemin relatif à STORAGE_DIR (ce qu'on persiste en BDD). */
export function rel(absolute: string): string {
  return path.relative(config.storageDir, absolute);
}

export async function fileExists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}
