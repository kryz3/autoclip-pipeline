// Publisher TikTok — mode "inbox" (brouillon) via Content Posting API.
//
// Pourquoi inbox : tant que l'app n'est pas auditée par TikTok, l'envoi direct
// public est interdit. L'endpoint /v2/post/publish/inbox/video/init/ dépose la
// vidéo dans les notifications TikTok de l'utilisateur, qui finalise le post à
// la main. C'est exactement le flux voulu : "toi tu publies".
//
// Deux modes de transfert : PULL_FROM_URL (TikTok télécharge depuis une URL
// publique) ou FILE_UPLOAD (on pousse les octets). En local sans URL publique,
// on utilise FILE_UPLOAD.

import fs from "node:fs/promises";
import { config } from "../config";
import { logger } from "../log";
import type { PublishInput, PublishResult } from "./types";

const log = logger("pub:tiktok");
const BASE = "https://open.tiktokapis.com/v2";

export async function publishTikTokDraft(input: PublishInput): Promise<PublishResult> {
  const token = input.profile.ttAccessToken;

  if (config.dryRun || !token) {
    log.info(`[${config.dryRun ? "DRY_RUN" : "no-token"}] brouillon TikTok simulé: ${input.clip.title}`);
    return {
      platform: "tiktok",
      mode: "inbox",
      status: "pending",
      needsManualPublish: true,
    };
  }

  try {
    const stat = await fs.stat(input.clip.renderPath);
    const videoSize = stat.size;

    // 1) Init de l'upload "inbox" (brouillon).
    const initRes = await fetch(`${BASE}/post/publish/inbox/video/init/`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json; charset=UTF-8",
      },
      body: JSON.stringify(
        input.publicVideoUrl
          ? {
              source_info: {
                source: "PULL_FROM_URL",
                video_url: input.publicVideoUrl,
              },
            }
          : {
              source_info: {
                source: "FILE_UPLOAD",
                video_size: videoSize,
                chunk_size: videoSize,
                total_chunk_count: 1,
              },
            },
      ),
    });
    const initData = (await initRes.json()) as any;
    if (!initRes.ok || initData.error?.code !== "ok") {
      throw new Error(`init: ${JSON.stringify(initData.error ?? initData)}`);
    }

    const publishId: string = initData.data.publish_id;

    // 2) Si FILE_UPLOAD : on pousse les octets vers l'upload_url fourni.
    if (!input.publicVideoUrl) {
      const uploadUrl: string = initData.data.upload_url;
      const buf = await fs.readFile(input.clip.renderPath);
      const up = await fetch(uploadUrl, {
        method: "PUT",
        headers: {
          "Content-Type": "video/mp4",
          "Content-Range": `bytes 0-${videoSize - 1}/${videoSize}`,
        },
        body: buf,
      });
      if (!up.ok) throw new Error(`upload: ${up.status} ${await up.text()}`);
    }

    log.info(`Brouillon TikTok déposé (publish_id=${publishId})`);
    return {
      platform: "tiktok",
      mode: "inbox",
      status: "uploaded",
      externalId: publishId,
      needsManualPublish: true,
    };
  } catch (err) {
    log.error("Échec brouillon TikTok", err);
    return {
      platform: "tiktok",
      mode: "inbox",
      status: "failed",
      error: err instanceof Error ? err.message : String(err),
      needsManualPublish: true,
    };
  }
}
