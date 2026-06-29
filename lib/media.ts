// Convertit un chemin média relatif (stocké en BDD, ex "thumbnails/x.jpg")
// en URL servie par la route /media. Sûr côté client (pure string).
export function mediaUrl(relPath?: string | null): string | null {
  if (!relPath) return null;
  return `/media/${relPath.replace(/^\/+/, "")}`;
}
