// Job "title" : génère accroche + caption + hashtags via LLM, puis lance le rendu.
import { prisma } from "../../lib/db";
import { logger } from "../../lib/log";
import { enqueue } from "../../lib/queue";
import { generateTitle } from "../../lib/llm/title";
import { transcribeClip } from "../../lib/llm/transcribe";
import { abs } from "../../lib/storage";

const log = logger("job:title");

export async function handleTitle(payload: Record<string, unknown>): Promise<void> {
  const clipId = String(payload.clipId ?? "");
  const clip = await prisma.clip.findUnique({
    where: { id: clipId },
    include: { profile: true },
  });
  if (!clip) return;

  await prisma.clip.update({ where: { id: clipId }, data: { status: "titling" } });

  // Transcrit l'audio du segment (Groq Whisper) pour donner le CONTENU RÉEL à
  // l'IA → titres/captions fidèles au lieu de clichés de niche.
  const transcript = clip.sourcePath
    ? await transcribeClip(abs(clip.sourcePath), {
        startSec: clip.startSec ?? undefined,
        endSec: clip.endSec ?? undefined,
      })
    : "";

  const result = await generateTitle({
    niche: clip.profile.niche,
    language: (clip.profile.language as "fr" | "en") ?? "fr",
    format: "short",
    sourceTitle: clip.sourceTitle,
    transcriptSnippet: transcript || null,
  });

  await prisma.clip.update({
    where: { id: clipId },
    data: {
      title: result.title,
      caption: result.caption,
      hashtags: result.hashtags.join(" "),
    },
  });
  log.info(`${clipId} → titre: "${result.title}"`);

  await enqueue("render", { clipId }, { dedupeKey: `render:${clipId}` });
}
