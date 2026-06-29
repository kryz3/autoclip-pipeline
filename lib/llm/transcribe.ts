// Transcription audio d'un clip via Groq Whisper (gratuit). Donne à l'IA le
// CONTENU RÉEL (ce qui est dit) au lieu de deviner depuis un titre vague.
import fs from "node:fs/promises";
import path from "node:path";
import { config, has } from "../config";
import { run } from "../exec";
import { logger } from "../log";
import { probeDuration } from "../video/download";
import type { TranscriptCue } from "./segment";

const log = logger("llm:transcribe");

const GROQ_AUDIO = "https://api.groq.com/openai/v1/audio/transcriptions";
const CHUNK_SEC = 600; // 10 min par requête (sous la limite Groq)

/**
 * Extrait l'audio (segment optionnel) et le transcrit via Groq Whisper.
 * Retourne le texte, ou "" si indispo (pas de clé, échec, dry-run).
 */
export async function transcribeClip(
  videoPath: string,
  opts: { startSec?: number; endSec?: number } = {},
): Promise<string> {
  if (config.dryRun || !has.llm() || config.llm.provider !== "groq" || !config.llm.groq.apiKey) {
    return "";
  }
  const audioPath = path.join(config.paths.tmp, `tr-${Date.now()}.mp3`);
  try {
    // 1) Audio mono 16 kHz du segment (léger, format Whisper-friendly).
    const args = ["-y", "-v", "error"];
    if (opts.startSec != null) args.push("-ss", String(opts.startSec));
    if (opts.endSec != null && opts.startSec != null) args.push("-t", String(opts.endSec - opts.startSec));
    args.push("-i", videoPath, "-vn", "-ac", "1", "-ar", "16000", "-b:a", "64k", audioPath);
    await run("ffmpeg", args, { timeoutMs: 2 * 60_000 });

    // 2) Envoi à Groq Whisper.
    const buf = await fs.readFile(audioPath);
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(buf)], { type: "audio/mpeg" }), "clip.mp3");
    form.append("model", "whisper-large-v3-turbo");
    form.append("response_format", "text");

    const res = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${config.llm.groq.apiKey}` },
      body: form,
    });
    if (!res.ok) throw new Error(`Groq whisper ${res.status}: ${await res.text()}`);
    const text = (await res.text()).trim();
    log.info(`transcrit ${text.length} car.`);
    return text;
  } catch (err) {
    log.warn("Transcription échouée", err);
    return "";
  } finally {
    await fs.rm(audioPath, { force: true }).catch(() => {});
  }
}

/**
 * Transcription HORODATÉE d'une vidéo locale (Groq Whisper verbose_json),
 * découpée en tranches pour les vidéos longues. Sert à la segmentation IA des
 * vidéos YouTube — robuste, sans dépendre des sous-titres YouTube ni du 429.
 */
export async function transcribeTimestamped(videoPath: string): Promise<TranscriptCue[]> {
  if (config.dryRun || !has.llm() || config.llm.provider !== "groq" || !config.llm.groq.apiKey) {
    return [];
  }
  const total = (await probeDuration(videoPath)) ?? 0;
  if (total <= 0) return [];

  const cues: TranscriptCue[] = [];
  for (let off = 0; off < total; off += CHUNK_SEC) {
    const part = path.join(config.paths.tmp, `tr-${Date.now()}-${off}.mp3`);
    try {
      await run(
        "ffmpeg",
        ["-y", "-v", "error", "-ss", String(off), "-t", String(CHUNK_SEC), "-i", videoPath,
          "-vn", "-ac", "1", "-ar", "16000", "-b:a", "64k", part],
        { timeoutMs: 3 * 60_000 },
      );
      const buf = await fs.readFile(part);
      const form = new FormData();
      form.append("file", new Blob([new Uint8Array(buf)], { type: "audio/mpeg" }), "audio.mp3");
      form.append("model", "whisper-large-v3-turbo");
      form.append("response_format", "verbose_json");
      form.append("timestamp_granularities[]", "segment");

      const res = await fetch(GROQ_AUDIO, {
        method: "POST",
        headers: { Authorization: `Bearer ${config.llm.groq.apiKey}` },
        body: form,
      });
      if (!res.ok) throw new Error(`Groq ${res.status}: ${await res.text()}`);
      const data = (await res.json()) as { segments?: { start: number; end: number; text: string }[] };
      for (const s of data.segments ?? []) {
        cues.push({ start: s.start + off, end: s.end + off, text: s.text.trim() });
      }
    } catch (err) {
      log.warn(`Transcription tranche @${off}s échouée`, err);
    } finally {
      await fs.rm(part, { force: true }).catch(() => {});
    }
  }
  log.info(`transcript horodaté : ${cues.length} segments`);
  return cues;
}
