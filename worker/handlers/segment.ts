// Job "segment" : transcrit la vidéo (Whisper horodaté), demande à l'IA les
// meilleurs moments, CALE les coupes sur les frontières de phrases, et crée
// UN CLIP PAR MOMENT (multi-extraits). Puis enchaîne le titre pour chacun.
import { prisma } from "../../lib/db";
import { config } from "../../lib/config";
import { logger } from "../../lib/log";
import { enqueue } from "../../lib/queue";
import { detectSegments, snapToCues } from "../../lib/llm/segment";
import { transcribeTimestamped } from "../../lib/llm/transcribe";
import { fetchTranscript } from "../../lib/sources/youtube";
import { abs } from "../../lib/storage";

const log = logger("job:segment");

export async function handleSegment(payload: Record<string, unknown>): Promise<void> {
  const clipId = String(payload.clipId ?? "");
  const clip = await prisma.clip.findUnique({ where: { id: clipId } });
  if (!clip) return;

  await prisma.clip.update({ where: { id: clipId }, data: { status: "segmenting" } });

  // Transcript horodaté du fichier local (robuste, pas de dépendance aux subs YT).
  let cues = clip.sourcePath ? await transcribeTimestamped(abs(clip.sourcePath)) : [];
  if (cues.length === 0) cues = await fetchTranscript(clip.externalUrl);

  const target = config.segments.targetSec;
  const candidates = await detectSegments({ cues, targetDurationSec: target, max: config.segments.maxPerVideo });

  // Ne garde que les bons moments, calés sur les frontières de phrases.
  const moments = candidates
    .filter((s) => (s.score ?? 0) >= config.segments.minScore)
    .slice(0, config.segments.maxPerVideo)
    .map((s) => ({ ...s, ...snapToCues(s.startSec, s.endSec, cues, target) }));

  if (moments.length === 0) {
    // Aucun bon moment → on garde un segment par défaut sur le clip existant.
    const fb = snapToCues(0, target, cues, target);
    moments.push({ startSec: fb.startSec, endSec: fb.endSec, reason: "fallback", score: 0.3 });
  }

  // 1er moment → met à jour le clip existant. Les suivants → nouveaux clips.
  const [first, ...rest] = moments;
  await prisma.clip.update({
    where: { id: clipId },
    data: {
      startSec: first.startSec,
      endSec: first.endSec,
      durationSec: first.endSec - first.startSec,
      score: first.score,
    },
  });
  await enqueue("title", { clipId }, { dedupeKey: `title:${clipId}` });
  log.info(`${clipId} → moment 1: ${first.startSec.toFixed(0)}-${first.endSec.toFixed(0)}s`);

  let i = 2;
  for (const m of rest) {
    const extra = await prisma.clip.create({
      data: {
        profileId: clip.profileId,
        sourceId: clip.sourceId,
        kind: "clip",
        externalUrl: clip.externalUrl,
        externalId: `${clip.externalId ?? clipId}-s${i}`,
        sourceVideoId: clip.sourceVideoId,
        sourceTitle: clip.sourceTitle,
        // Partage le MÊME fichier source déjà téléchargé (pas de re-download).
        sourcePath: clip.sourcePath,
        startSec: m.startSec,
        endSec: m.endSec,
        durationSec: m.endSec - m.startSec,
        score: m.score,
        status: "titling",
      },
    });
    await enqueue("title", { clipId: extra.id }, { dedupeKey: `title:${extra.id}` });
    log.info(`${clipId} → moment ${i}: ${m.startSec.toFixed(0)}-${m.endSec.toFixed(0)}s (clip ${extra.id})`);
    i++;
  }
}
