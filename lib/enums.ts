// Source de vérité des "string-enums" (SQLite ne gère pas les enums Prisma).

export const SOURCE_TYPES = ["youtube", "twitch", "kick"] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];

export const PLATFORMS = ["tiktok", "instagram", "youtube"] as const;
export type Platform = (typeof PLATFORMS)[number];

export const CLIP_KINDS = ["clip", "compilation"] as const;
export type ClipKind = (typeof CLIP_KINDS)[number];

// Niches du projet.
export const NICHES = [
  { key: "yt-popular", label: "Vidéos YouTube populaires" },
  { key: "gaming-cs", label: "Counter-Strike" },
  { key: "gaming", label: "Jeux vidéo" },
  { key: "clav-maxxing", label: "Looksmaxing / clav / trendy" },
  { key: "perso-entrepreneuriat", label: "Développement perso / entrepreneuriat" },
] as const;
export type NicheKey = (typeof NICHES)[number]["key"];

export const LANGUAGES = [
  { key: "fr", label: "Français" },
  { key: "en", label: "English" },
] as const;
export type LanguageKey = (typeof LANGUAGES)[number]["key"];

// Langue "naturelle" par défaut selon la niche (modifiable par profil).
export const NICHE_DEFAULT_LANG: Record<string, LanguageKey> = {
  "yt-popular": "en",
  "gaming-cs": "en",
  "gaming": "en",
  "clav-maxxing": "fr",
  "perso-entrepreneuriat": "fr",
};

export function defaultLanguage(niche: string): LanguageKey {
  return NICHE_DEFAULT_LANG[niche] ?? "fr";
}

// Cycle de vie d'un clip dans le pipeline.
export const CLIP_STATUS = [
  "discovered",
  "downloading",
  "segmenting",
  "rendering",
  "titling",
  "ready",
  "publishing",
  "done",
  "duplicate", // écarté : même contenu qu'un clip déjà retenu
  "failed",
] as const;
export type ClipStatus = (typeof CLIP_STATUS)[number];

export const PUBLICATION_MODE = ["draft", "inbox", "published"] as const;
export type PublicationMode = (typeof PUBLICATION_MODE)[number];

export const PUBLICATION_STATUS = [
  "pending",
  "uploading",
  "uploaded",
  "published",
  "failed",
] as const;
export type PublicationStatus = (typeof PUBLICATION_STATUS)[number];

// Types de jobs traités par le worker.
export const JOB_TYPES = [
  "discover", // scanne une source -> crée des clips "discovered"
  "ingest", // télécharge le média source (yt-dlp / clip)
  "segment", // choisit le segment à garder (LLM sur transcript pour YT long)
  "render", // ffmpeg : coupe + recadrage 9:16 + bulle caption
  "title", // LLM : titre + caption + hashtags
  "publish", // upload brouillon TikTok (inbox) + prépare Insta + notif Telegram
  "compile", // assemble les N meilleurs clips du jour en une compilation YouTube
  "collect-stats", // récupère vues/likes/commentaires des publications
] as const;
export type JobType = (typeof JOB_TYPES)[number];

export const JOB_STATUS = ["queued", "running", "done", "failed"] as const;
export type JobStatus = (typeof JOB_STATUS)[number];
