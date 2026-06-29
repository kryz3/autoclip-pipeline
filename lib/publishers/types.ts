import type { Platform, PublicationMode } from "../enums";

// Ce qu'un publisher reçoit pour préparer un brouillon.
export interface PublishInput {
  profile: {
    id: string;
    name: string;
    // credentials résolus depuis la BDD
    igUserId?: string | null;
    igAccessToken?: string | null;
    ttOpenId?: string | null;
    ttAccessToken?: string | null;
    ytChannelId?: string | null;
    ytAccessToken?: string | null;
    telegramChatId?: string | null;
  };
  clip: {
    id: string;
    title: string;
    caption: string;
    hashtags: string[];
    renderPath: string; // chemin absolu du rendu 9:16
    thumbnailPath?: string;
  };
  // URL publique du rendu si l'app est exposée (requis par certaines APIs).
  publicVideoUrl?: string;
}

export interface PublishResult {
  platform: Platform;
  mode: PublicationMode;
  status: "uploaded" | "published" | "failed" | "pending";
  externalId?: string;
  postUrl?: string;
  error?: string;
  // Indique si une action manuelle de ta part est attendue (finir le post).
  needsManualPublish: boolean;
}
