// Notifications Telegram : prévient quand un brouillon est prêt à publier.
// Utilise l'API Bot HTTP directement (pas de SDK). Token global, chat par profil.

import fs from "node:fs/promises";
import { config, has } from "../config";
import { logger } from "../log";

const log = logger("notify:telegram");
const API = (method: string) =>
  `https://api.telegram.org/bot${config.telegram.botToken}/${method}`;

export interface DraftNotice {
  chatId: string;
  profileName: string;
  title: string;
  caption: string;
  hashtags: string[];
  platforms: string[]; // ["tiktok", "instagram"]
  videoPath?: string; // chemin local du rendu (envoyé en pièce jointe si dispo)
  links?: { label: string; url: string }[];
}

// ─── Approbation par boutons ────────────────────────────────────────────────
export interface ApprovalRequest {
  chatId: string;
  clipId: string;
  profileName: string;
  kind: "clip" | "compilation";
  title: string;
  description: string; // texte à copier pour le post (caption + hashtags)
  durationSec?: number;
  components?: string[]; // pour une compilation : la liste des clips
  videoPath?: string;
  dashboardUrl: string;
}

type InlineButton = { text: string; callback_data: string };

/** Envoie la demande d'approbation avec boutons Approuver/Rejeter. */
export async function sendApprovalRequest(req: ApprovalRequest): Promise<void> {
  if (!has.telegram()) {
    log.warn(`[no-telegram] À valider: ${req.title}`);
    return;
  }
  const head =
    req.kind === "compilation"
      ? `🎬 <b>${escapeHtml(req.profileName)}</b> — COMPILATION ${req.durationSec ? Math.round(req.durationSec / 60) + " min" : ""} à valider`
      : `🎬 <b>${escapeHtml(req.profileName)}</b> — Short à valider`;

  const compo =
    req.components?.length
      ? `\n\n<b>Contient :</b>\n` + req.components.map((c, i) => `${i + 1}. ${escapeHtml(c)}`).join("\n")
      : "";

  const text =
    `${head}\n\n<b>${escapeHtml(req.title)}</b>\n\n` +
    `<b>Description (à copier) :</b>\n${escapeHtml(req.description)}` +
    compo +
    `\n\n<a href="${req.dashboardUrl}">Ouvrir dans le dashboard</a>`;

  const keyboard: InlineButton[][] = [
    [
      { text: "✅ Approuver & uploader", callback_data: `approve:${req.clipId}` },
      { text: "🗑 Rejeter", callback_data: `reject:${req.clipId}` },
    ],
  ];

  // Vidéo en pièce jointe si dispo, sinon message texte.
  if (req.videoPath && (await exists(req.videoPath)) && !config.dryRun) {
    try {
      const form = new FormData();
      form.append("chat_id", req.chatId);
      form.append("caption", text);
      form.append("parse_mode", "HTML");
      form.append("reply_markup", JSON.stringify({ inline_keyboard: keyboard }));
      const buf = await fs.readFile(req.videoPath);
      form.append("video", new Blob([new Uint8Array(buf)], { type: "video/mp4" }), "clip.mp4");
      const res = await fetch(API("sendVideo"), { method: "POST", body: form });
      if (!res.ok) throw new Error(`${res.status}: ${await res.text()}`);
      return;
    } catch (err) {
      log.warn("Envoi vidéo+boutons échoué, fallback texte", err);
    }
  }
  await fetch(API("sendMessage"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: req.chatId,
      text,
      parse_mode: "HTML",
      reply_markup: { inline_keyboard: keyboard },
    }),
  });
}

/** Répond à un clic de bouton (enlève le "chargement" + petit toast). */
export async function answerCallback(callbackId: string, text: string): Promise<void> {
  if (!has.telegram()) return;
  await fetch(API("answerCallbackQuery"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ callback_query_id: callbackId, text }),
  }).catch(() => {});
}

export interface TgUpdate {
  update_id: number;
  callback_query?: { id: string; data?: string; message?: { chat?: { id: number } } };
}

/** Long-polling getUpdates (offset = dernier update_id traité + 1). */
export async function getUpdates(offset: number): Promise<TgUpdate[]> {
  if (!has.telegram()) return [];
  try {
    const res = await fetch(API(`getUpdates?offset=${offset}&timeout=25&allowed_updates=["callback_query"]`), {
      signal: AbortSignal.timeout(30_000),
    });
    const data = (await res.json()) as { ok: boolean; result?: TgUpdate[] };
    return data.result ?? [];
  } catch {
    return [];
  }
}

/** Envoie un message texte simple. */
export async function sendMessage(chatId: string, text: string): Promise<void> {
  if (!has.telegram()) {
    log.warn("TELEGRAM_BOT_TOKEN absent → notification ignorée");
    return;
  }
  const res = await fetch(API("sendMessage"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML" }),
  });
  if (!res.ok) log.error(`sendMessage ${res.status}: ${await res.text()}`);
}

/** Notifie un brouillon prêt, avec la vidéo en pièce jointe si possible. */
export async function notifyDraftReady(notice: DraftNotice): Promise<void> {
  if (!has.telegram()) {
    log.warn(`[no-telegram] Brouillon prêt: ${notice.title}`);
    return;
  }

  const caption =
    `✅ <b>Brouillon prêt</b> — ${escapeHtml(notice.profileName)}\n\n` +
    `🎬 <b>${escapeHtml(notice.title)}</b>\n` +
    `${escapeHtml(notice.caption)}\n\n` +
    `${notice.hashtags.join(" ")}\n\n` +
    `📲 À publier sur : ${notice.platforms.join(" + ")}` +
    (notice.links?.length
      ? "\n" + notice.links.map((l) => `• ${l.label}: ${l.url}`).join("\n")
      : "");

  // Si le rendu existe localement, on l'envoie en vidéo ; sinon message seul.
  if (notice.videoPath && (await exists(notice.videoPath)) && !config.dryRun) {
    try {
      const form = new FormData();
      form.append("chat_id", notice.chatId);
      form.append("caption", caption);
      form.append("parse_mode", "HTML");
      const buf = await fs.readFile(notice.videoPath);
      form.append("video", new Blob([buf], { type: "video/mp4" }), "clip.mp4");
      const res = await fetch(API("sendVideo"), { method: "POST", body: form });
      if (!res.ok) throw new Error(`${res.status}: ${await res.text()}`);
      return;
    } catch (err) {
      log.warn("Envoi vidéo échoué, fallback message texte", err);
    }
  }
  await sendMessage(notice.chatId, caption);
}

async function exists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
