// Configuration centralisée et typée, lue depuis l'environnement.
// Aucune clé n'est obligatoire : sans elles, le pipeline tourne en DRY_RUN.

// Charge .env AVANT toute lecture de process.env (import à effet de bord placé
// en premier). Garantit que `config` voit les vraies valeurs, quel que soit le
// point d'entrée (worker, scripts, etc.). No-op sous Next (qui charge déjà .env).
import "./loadEnv";
import path from "node:path";

function str(key: string, fallback = ""): string {
  return process.env[key]?.trim() || fallback;
}
function bool(key: string, fallback = false): boolean {
  const v = process.env[key]?.trim().toLowerCase();
  if (v === undefined || v === "") return fallback;
  return v === "true" || v === "1" || v === "yes";
}
function int(key: string, fallback: number): number {
  const v = Number.parseInt(process.env[key] ?? "", 10);
  return Number.isFinite(v) ? v : fallback;
}
function float(key: string, fallback: number): number {
  const v = Number.parseFloat(process.env[key] ?? "");
  return Number.isFinite(v) ? v : fallback;
}

const STORAGE_DIR = path.resolve(str("STORAGE_DIR", "./storage"));

export const config = {
  dryRun: bool("DRY_RUN", true),
  appUrl: str("APP_URL", "http://localhost:3000"), // base pour les redirects OAuth
  storageDir: STORAGE_DIR,
  // Sous-dossiers de travail
  paths: {
    sources: path.join(STORAGE_DIR, "sources"),
    renders: path.join(STORAGE_DIR, "renders"),
    thumbs: path.join(STORAGE_DIR, "thumbnails"),
    tmp: path.join(STORAGE_DIR, "tmp"),
  },

  worker: {
    pollMs: int("WORKER_POLL_MS", 3000),
  },

  llm: {
    provider: str("LLM_PROVIDER", "groq") as "groq" | "gemini",
    groq: {
      apiKey: str("GROQ_API_KEY"),
      model: str("GROQ_MODEL", "llama-3.3-70b-versatile"),
      baseUrl: "https://api.groq.com/openai/v1",
    },
    gemini: {
      apiKey: str("GEMINI_API_KEY"),
      model: str("GEMINI_MODEL", "gemini-2.0-flash"),
    },
  },

  twitch: {
    clientId: str("TWITCH_CLIENT_ID"),
    clientSecret: str("TWITCH_CLIENT_SECRET"),
  },
  youtube: {
    apiKey: str("YOUTUBE_API_KEY"),
    // Quota Data API : ~6 uploads/jour (10000 unités, 1600/upload).
    dailyUploads: int("YOUTUBE_DAILY_UPLOADS", 6),
  },
  telegram: {
    botToken: str("TELEGRAM_BOT_TOKEN"),
  },
  tiktok: {
    clientKey: str("TIKTOK_CLIENT_KEY"),
    clientSecret: str("TIKTOK_CLIENT_SECRET"),
  },
  meta: {
    appId: str("META_APP_ID"),
    appSecret: str("META_APP_SECRET"),
  },
  google: {
    clientId: str("GOOGLE_CLIENT_ID"),
    clientSecret: str("GOOGLE_CLIENT_SECRET"),
  },

  // Compilation quotidienne
  compilation: {
    // On empile les clips jusqu'à DÉPASSER cette durée (10 min pour la
    // monétisation YouTube), puis on s'arrête : la plus courte compil > seuil.
    minDurationSec: int("COMPILATION_MIN_SECONDS", 600),
    maxClips: int("COMPILATION_MAX_CLIPS", 60), // garde-fou
    lookbackDays: int("COMPILATION_LOOKBACK_DAYS", 7), // fenêtre de sélection
  },

  // Multi-extraits : combien de moments forts extraire d'une même vidéo longue.
  segments: {
    maxPerVideo: int("SEGMENTS_PER_VIDEO", 3),
    minScore: float("SEGMENTS_MIN_SCORE", 0.55), // ne garde que les bons moments
    targetSec: int("SEGMENT_TARGET_SEC", 30),
  },

  // Déduplication de contenu (niveau 2).
  dedup: {
    // Distance de Hamming max (en fraction des bits) pour considérer deux
    // empreintes comme le même contenu. Conservateur pour éviter les faux
    // positifs entre scènes visuellement proches (même map, etc.).
    maxRatio: float("DEDUP_MAX_RATIO", 0.12),
    // Recouvrement d'intervalle min (sur la même vidéo source) pour doublon.
    overlapRatio: float("DEDUP_OVERLAP_RATIO", 0.5),
  },
} as const;

// Helpers de disponibilité (le pipeline s'adapte à ce qui est configuré).
export const has = {
  llm: () =>
    config.llm.provider === "groq"
      ? !!config.llm.groq.apiKey
      : !!config.llm.gemini.apiKey,
  twitch: () => !!config.twitch.clientId && !!config.twitch.clientSecret,
  telegram: () => !!config.telegram.botToken,
  tiktok: () => !!config.tiktok.clientKey && !!config.tiktok.clientSecret,
  meta: () => !!config.meta.appId && !!config.meta.appSecret,
  google: () => !!config.google.clientId && !!config.google.clientSecret,
};
