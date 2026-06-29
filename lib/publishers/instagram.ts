// Publisher Instagram (Reels) — Graph API.
//
// Limite clé : Instagram n'a PAS de vrai "brouillon" via API. La publication se
// fait en 2 temps : (1) créer un "media container" à partir d'une URL vidéo
// PUBLIQUE, (2) appeler media_publish. Le hic : il faut une URL publique du
// rendu, et publier termine le post (pas de brouillon).
//
// Choix produit (validé) : on NE publie pas automatiquement. On prépare le
// container si une URL publique est dispo, sinon on se contente d'envoyer la
// vidéo + caption sur Telegram pour que tu postes à la main. La notif Telegram
// est gérée par le handler `publish`, pas ici.

import { config } from "../config";
import { logger } from "../log";
import type { PublishInput, PublishResult } from "./types";

const log = logger("pub:instagram");
const GRAPH = "https://graph.facebook.com/v21.0";

export async function publishInstagramDraft(input: PublishInput): Promise<PublishResult> {
  const token = input.profile.igAccessToken;
  const igUserId = input.profile.igUserId;

  // Sans URL publique du rendu, l'API Reels ne peut pas créer le container.
  // On délègue alors entièrement à la notif Telegram (post manuel).
  if (config.dryRun || !token || !igUserId || !input.publicVideoUrl) {
    const reason = config.dryRun
      ? "DRY_RUN"
      : !input.publicVideoUrl
        ? "pas d'URL publique → post manuel via Telegram"
        : "credentials IG manquants";
    log.info(`[${reason}] Reel non créé via API: ${input.clip.title}`);
    return {
      platform: "instagram",
      mode: "draft",
      status: "pending",
      needsManualPublish: true,
      error: reason.startsWith("DRY") ? undefined : reason,
    };
  }

  try {
    // 1) Création du container Reel (ne publie pas encore).
    const caption = `${input.clip.title}\n\n${input.clip.caption}\n\n${input.clip.hashtags.join(" ")}`;
    const createRes = await fetch(`${GRAPH}/${igUserId}/media`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        media_type: "REELS",
        video_url: input.publicVideoUrl,
        caption,
        access_token: token,
      }),
    });
    const createData = (await createRes.json()) as any;
    if (!createRes.ok || !createData.id) {
      throw new Error(`container: ${JSON.stringify(createData.error ?? createData)}`);
    }

    // On s'arrête au container : c'est TOI qui valides la publication (manuel).
    // Pour publier par API plus tard : POST /{ig-user-id}/media_publish
    // avec creation_id=createData.id (après statut FINISHED).
    log.info(`Container Reel IG créé (id=${createData.id}) — en attente de publication manuelle`);
    return {
      platform: "instagram",
      mode: "draft",
      status: "uploaded",
      externalId: createData.id,
      needsManualPublish: true,
    };
  } catch (err) {
    log.error("Échec préparation Reel IG", err);
    return {
      platform: "instagram",
      mode: "draft",
      status: "failed",
      error: err instanceof Error ? err.message : String(err),
      needsManualPublish: true,
    };
  }
}
