// Écoute les clics sur les boutons Telegram (Approuver / Rejeter) en long-polling
// et déclenche l'upload ou la suppression. Tourne dans le worker.
import { has } from "../lib/config";
import { logger } from "../lib/log";
import { getUpdates, answerCallback, sendMessage } from "../lib/notify/telegram";
import { approveAndPublish, rejectAndDelete } from "./handlers/approve";
import { youtubeQuotaLeft } from "../lib/quota";

const log = logger("telegram:listener");
let running = true;
let offset = 0;

export function stopTelegramListener(): void {
  running = false;
}

export async function startTelegramListener(): Promise<void> {
  if (!has.telegram()) {
    log.info("Telegram non configuré → pas d'approbation par boutons");
    return;
  }
  log.info("Listener Telegram actif (approbation par boutons)");

  while (running) {
    const updates = await getUpdates(offset);
    for (const u of updates) {
      offset = u.update_id + 1;
      const cb = u.callback_query;
      if (!cb?.data) continue;
      const chatId = String(cb.message?.chat?.id ?? "");
      const [action, clipId] = cb.data.split(":");

      try {
        if (action === "approve") {
          await answerCallback(cb.id, "⏳ Upload en cours…");
          const r = await approveAndPublish(clipId);
          if (r.ok) {
            const left = await youtubeQuotaLeft();
            await sendMessage(
              chatId,
              `✅ Uploadé sur YouTube (privé)${r.ytUrl ? " : " + r.ytUrl : ""}\n` +
                `Quota YouTube restant aujourd'hui : ${left}`,
            );
          } else {
            await sendMessage(chatId, `⚠️ Pas uploadé : ${r.error}`);
          }
        } else if (action === "reject") {
          await answerCallback(cb.id, "🗑 Rejeté");
          await rejectAndDelete(clipId);
          await sendMessage(chatId, "🗑 Clip rejeté et supprimé.");
        }
      } catch (err) {
        log.error("Traitement callback échoué", err);
        await answerCallback(cb.id, "Erreur, voir les logs").catch(() => {});
      }
    }
  }
  log.info("Listener Telegram arrêté.");
}
