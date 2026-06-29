// Publisher YouTube — upload en PRIVÉ via Data API v3 (uploadType=multipart).
//
// Logique "brouillon" cohérente avec le reste : on uploade en `private`, c'est
// TOI qui passes la vidéo en public (le bot Telegram te prévient). Ça évite
// aussi la contrainte d'audit Google (vidéos verrouillées tant que l'app n'est
// pas auditée).
//
// Coût quota : ~1600 unités/upload (10 000/jour par défaut → ~6 vidéos/jour).
// Token : ytAccessToken (1h). Rafraîchi via ytRefreshToken + GOOGLE_CLIENT_*.

import fs from "node:fs/promises";
import { config } from "../config";
import { logger } from "../log";
import { prisma } from "../db";
import type { PublishInput, PublishResult } from "./types";

const log = logger("pub:youtube");
const UPLOAD_URL =
  "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=multipart&part=snippet,status";

export interface YouTubeOptions {
  isShort?: boolean; // ajoute #Shorts au titre/description
  isCompilation?: boolean;
  videoPath?: string; // override (compilation) sinon clip.renderPath
}

export async function publishYouTube(
  input: PublishInput,
  opts: YouTubeOptions = {},
): Promise<PublishResult> {
  const videoPath = opts.videoPath ?? input.clip.renderPath;

  if (config.dryRun || !input.profile.ytAccessToken) {
    log.info(`[${config.dryRun ? "DRY_RUN" : "no-token"}] upload YouTube simulé: ${input.clip.title}`);
    return { platform: "youtube", mode: "draft", status: "pending", needsManualPublish: true };
  }

  try {
    const token = await ensureFreshToken(input.profile.id, input.profile.ytAccessToken);
    const shortTag = opts.isShort ? " #Shorts" : "";
    const title = `${input.clip.title}${shortTag}`.slice(0, 100);
    const description =
      `${input.clip.caption}\n\n${input.clip.hashtags.join(" ")}${shortTag}`.slice(0, 4900);

    const metadata = JSON.stringify({
      snippet: {
        title,
        description,
        tags: input.clip.hashtags.map((h) => h.replace(/^#/, "")).slice(0, 15),
        categoryId: "20", // Gaming (ajustable)
      },
      status: { privacyStatus: "private", selfDeclaredMadeForKids: false },
    });

    const boundary = `clip-${input.clip.id}`;
    const video = await fs.readFile(videoPath);
    const body = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n`),
      Buffer.from(`--${boundary}\r\nContent-Type: video/mp4\r\n\r\n`),
      video,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);

    const res = await fetch(UPLOAD_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": `multipart/related; boundary=${boundary}`,
      },
      body,
    });
    const data = (await res.json()) as any;
    if (!res.ok || !data.id) {
      throw new Error(`upload: ${JSON.stringify(data.error ?? data)}`);
    }

    log.info(`Vidéo YouTube uploadée en privé (id=${data.id})`);
    return {
      platform: "youtube",
      mode: "draft",
      status: "uploaded",
      externalId: data.id,
      postUrl: `https://youtu.be/${data.id}`,
      needsManualPublish: true,
    };
  } catch (err) {
    log.error("Échec upload YouTube", err);
    return {
      platform: "youtube",
      mode: "draft",
      status: "failed",
      error: err instanceof Error ? err.message : String(err),
      needsManualPublish: true,
    };
  }
}

/** Rafraîchit l'access token si on a un refresh token + creds Google. */
async function ensureFreshToken(profileId: string, accessToken: string): Promise<string> {
  const profile = await prisma.profile.findUnique({ where: { id: profileId } });
  if (!profile?.ytRefreshToken || !config.google.clientId || !config.google.clientSecret) {
    return accessToken; // pas de refresh possible : on tente l'access token tel quel
  }
  try {
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: config.google.clientId,
        client_secret: config.google.clientSecret,
        refresh_token: profile.ytRefreshToken,
        grant_type: "refresh_token",
      }),
    });
    const data = (await res.json()) as { access_token?: string };
    if (data.access_token) {
      await prisma.profile.update({
        where: { id: profileId },
        data: { ytAccessToken: data.access_token },
      });
      return data.access_token;
    }
  } catch (err) {
    log.warn("Refresh token YouTube échoué, on tente l'access token existant", err);
  }
  return accessToken;
}
