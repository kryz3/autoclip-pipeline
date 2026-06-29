import type { SourceType } from "../enums";

// Élément repéré par un scan de source, prêt à devenir un Clip "discovered".
export interface DiscoveredItem {
  sourceType: SourceType;
  externalId: string; // id natif (video id, clip id...)
  externalUrl: string; // URL téléchargeable par yt-dlp
  title: string;
  durationSec?: number;
  // Pour les "clips" déjà courts (Twitch/Kick), pas besoin de segmentation IA.
  isAlreadyShort: boolean;
  publishedAt?: Date;
  viewCount?: number;
}

export interface ScanContext {
  handle: string; // identifiant de la source (chaîne, streamer...)
  config: Record<string, unknown>; // configJson désérialisé
  since?: Date; // ne remonter que les éléments postérieurs
  limit?: number;
}
