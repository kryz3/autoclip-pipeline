// Détection du segment "fort" à extraire d'une vidéo longue (YouTube/podcast).
// Stratégie : on donne au LLM un transcript horodaté, il renvoie 1..N segments
// candidats (start/end en secondes) avec un score. Fallback : début de vidéo.

import { chat, parseJson } from "./provider";

export interface TranscriptCue {
  start: number; // secondes
  end: number;
  text: string;
}

export interface SegmentCandidate {
  startSec: number;
  endSec: number;
  reason: string;
  score: number; // 0..1
}

export async function detectSegments(input: {
  cues: TranscriptCue[];
  targetDurationSec?: number; // durée visée du clip (def 30s)
  max?: number; // nb max de candidats
}): Promise<SegmentCandidate[]> {
  const target = input.targetDurationSec ?? 30;
  const max = input.max ?? 3;

  if (input.cues.length === 0) {
    return [{ startSec: 0, endSec: target, reason: "pas de transcript", score: 0.3 }];
  }

  // On compacte le transcript pour tenir dans le contexte.
  const compact = input.cues
    .map((c) => `[${Math.round(c.start)}] ${c.text}`)
    .join("\n")
    .slice(0, 12000);

  const raw = await chat(
    [
      {
        role: "system",
        content:
          "Tu repères les moments les plus 'clippables' d'une vidéo (punchline, " +
          "moment drôle, info choc, tension). Réponds STRICTEMENT en JSON.",
      },
      {
        role: "user",
        content:
          `Transcript horodaté (secondes entre crochets):\n${compact}\n\n` +
          `Donne les ${max} meilleurs segments d'environ ${target}s. ` +
          `JSON: {"segments":[{"startSec":N,"endSec":N,"reason":"...","score":0..1}]}`,
      },
    ],
    { json: true, temperature: 0.5, maxTokens: 700 },
  );

  const parsed = parseJson<{ segments: SegmentCandidate[] }>(raw);
  if (parsed?.segments?.length) {
    return parsed.segments
      .filter((s) => s.endSec > s.startSec)
      .slice(0, max)
      .sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  }

  // Fallback : premier segment de la durée visée.
  const last = input.cues[input.cues.length - 1];
  const start = input.cues[0].start;
  return [
    {
      startSec: start,
      endSec: Math.min(start + target, last.end),
      reason: "fallback (pas de LLM)",
      score: 0.3,
    },
  ];
}

/**
 * Cale une coupe [start,end] sur les frontières de phrases du transcript, pour
 * ne JAMAIS couper au milieu d'un mot : début = début de la phrase en cours,
 * fin = fin de la phrase. Clampe la durée autour de `targetSec`.
 */
export function snapToCues(
  startSec: number,
  endSec: number,
  cues: TranscriptCue[],
  targetSec = 30,
): { startSec: number; endSec: number } {
  if (cues.length === 0) return { startSec, endSec };

  // Début : la phrase qui contient `start`, sinon la première phrase qui suit.
  const startCue =
    cues.find((c) => startSec >= c.start && startSec < c.end) ??
    cues.find((c) => c.start >= startSec) ??
    cues[0];
  let s = startCue.start;

  // Fin : la phrase qui contient `end`, sinon la dernière phrase qui précède.
  const endCue =
    cues.find((c) => endSec > c.start && endSec <= c.end) ??
    [...cues].reverse().find((c) => c.end <= endSec) ??
    cues[cues.length - 1];
  let e = endCue.end;

  // Clamp durée : si trop long, on s'arrête à la dernière phrase finie avant
  // s+targetSec (avec une petite marge pour finir la phrase).
  if (e - s > targetSec * 1.8) {
    const limit = s + targetSec;
    const within = cues.filter((c) => c.start >= s && c.end <= limit + 6);
    if (within.length) e = within[within.length - 1].end;
  }
  // Garde-fou durée mini.
  if (e - s < 5) e = Math.min(s + targetSec, cues[cues.length - 1].end);

  return { startSec: Math.max(0, s), endSec: e };
}
