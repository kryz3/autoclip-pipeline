// Job "compile" : assemble les N meilleurs clips récents d'un profil en une
// compilation, l'uploade en privé sur YouTube, notifie Telegram.
import { prisma } from "../../lib/db";
import { config } from "../../lib/config";
import { logger } from "../../lib/log";
import path from "node:path";
import fs from "node:fs/promises";
import { abs, rel } from "../../lib/storage";
import { renderClip } from "../../lib/video/render";
import { compileClips } from "../../lib/video/compile";
import { sendApprovalRequest, sendMessage } from "../../lib/notify/telegram";
import { approveAndPublish } from "./approve";
import { generateTitle } from "../../lib/llm/title";
import { NICHES } from "../../lib/enums";

const log = logger("job:compile");

export async function handleCompile(payload: Record<string, unknown>): Promise<void> {
  const profileId = String(payload.profileId ?? "");
  const profile = await prisma.profile.findUnique({ where: { id: profileId } });
  if (!profile || !profile.makeCompilation) return;

  // Clips candidats (déjà rendus) dans la fenêtre de sélection, triés par score.
  const since = new Date(Date.now() - config.compilation.lookbackDays * 24 * 60 * 60_000);
  const candidates = await prisma.clip.findMany({
    where: {
      profileId,
      kind: "clip",
      status: "done",
      renderPath: { not: null },
      createdAt: { gte: since },
    },
    orderBy: [{ score: "desc" }, { createdAt: "desc" }],
    take: config.compilation.maxClips,
  });

  // On empile jusqu'à DÉPASSER le seuil (10 min) : plus courte compil > seuil.
  const target = config.compilation.minDurationSec;
  const clips: typeof candidates = [];
  let total = 0;
  for (const c of candidates) {
    clips.push(c);
    total += c.durationSec ?? 0;
    if (total > target) break; // on s'arrête dès qu'on franchit le seuil
  }

  // Pas assez de matière pour atteindre 10 min → on attend (sans bloquer le jour).
  if (total <= target) {
    log.info(
      `Compilation ${profile.name} reportée : ${clips.length} clips = ${Math.round(total)}s (< ${target}s requis)`,
    );
    if (profile.telegramChatId) {
      await sendMessage(
        profile.telegramChatId,
        `⏳ Compilation ${profile.name} en attente : pas encore assez de clips pour dépasser ` +
          `${Math.round(target / 60)} min (${Math.round(total)}s dispo). On réessaie au prochain cycle.`,
      );
    }
    // Re-tentative dans ~2h (lastCompileAt reculé), pas chaque minute.
    await prisma.profile.update({
      where: { id: profileId },
      data: { lastCompileAt: new Date(Date.now() - 22 * 60 * 60_000) },
    });
    return;
  }

  const dateStr = new Date().toISOString().slice(0, 10);
  const nicheLabel = NICHES.find((n) => n.key === profile.niche)?.label ?? profile.niche;
  const externalId = `compil-${profileId}-${dateStr}`;

  // Titre/description YouTube générés par l'IA (format long).
  const meta = await generateTitle({
    niche: profile.niche,
    language: (profile.language as "fr" | "en") ?? "fr",
    format: "long",
    clipCount: clips.length,
    sourceTitle: `Compilation ${nicheLabel}`,
  });

  // Crée la ligne Clip "compilation".
  const compClip = await prisma.clip.create({
    data: {
      profileId,
      kind: "compilation",
      externalUrl: "",
      externalId,
      sourceTitle: `Compilation ${nicheLabel} ${dateStr}`,
      title: meta.title,
      caption: meta.caption,
      hashtags: meta.hashtags.join(" "),
      status: "rendering",
    },
  });

  // Re-rend chaque segment retenu en PAYSAGE 16:9 (la compilation est une
  // vidéo YouTube classique, pas un Short), depuis le média source.
  const segPaths: string[] = [];
  for (const c of clips) {
    if (!c.sourcePath) continue;
    const out = path.join(config.paths.tmp, `seg-${c.id}.mp4`);
    await renderClip({
      sourcePath: abs(c.sourcePath),
      externalId: `seg-${c.id}`,
      startSec: c.startSec ?? 0,
      endSec: c.endSec ?? (c.startSec ?? 0) + 30,
      format: "long",
      caption: null,
      outPath: out,
    });
    segPaths.push(out);
  }

  const result = await compileClips(externalId, segPaths);

  // Nettoyage des segments temporaires.
  for (const p of segPaths) await fs.rm(p, { force: true }).catch(() => {});

  const components = clips.map((c) => c.title ?? c.sourceTitle ?? "clip");
  await prisma.clip.update({
    where: { id: compClip.id },
    data: {
      renderPath: rel(result.renderPath),
      durationSec: result.durationSec,
      componentsJson: JSON.stringify(components),
      status: "ready",
    },
  });
  await prisma.profile.update({ where: { id: profileId }, data: { lastCompileAt: new Date() } });

  // Approbation : si auto, on publie ; sinon on demande validation via Telegram.
  if (profile.autoPublish) {
    const r = await approveAndPublish(compClip.id);
    log.info(`Compilation ${profile.name} publiée auto (${clips.length} clips, ${r.ok ? "ok" : r.error})`);
  } else {
    log.info(`Compilation ${profile.name} prête, EN ATTENTE D'APPROBATION (${clips.length} clips)`);
    if (profile.telegramChatId) {
      await sendApprovalRequest({
        chatId: profile.telegramChatId,
        clipId: compClip.id,
        profileName: profile.name,
        kind: "compilation",
        title: meta.title,
        description: [meta.caption, meta.hashtags.join(" ")].filter(Boolean).join("\n\n"),
        durationSec: result.durationSec,
        components,
        videoPath: result.renderPath,
        dashboardUrl: `${config.appUrl}/clips/${compClip.id}`,
      });
    }
  }
}
