// Démo RÉELLE de la chaîne YouTube : scanne 1 vidéo, récupère le transcript,
// laisse l'IA repérer le(s) moment(s) fort(s), télécharge ce segment et le rend.
// Usage : DRY_RUN=false npx tsx scripts/demo-youtube.ts [@channel|url] [profileId]
import { loadEnv } from "../lib/loadEnv";
loadEnv();

import { prisma } from "../lib/db";
import { scanYouTube, fetchTranscript } from "../lib/sources/youtube";
import { detectSegments } from "../lib/llm/segment";
import { generateTitle } from "../lib/llm/title";
import { renderClip } from "../lib/video/render";
import { run } from "../lib/exec";
import { config } from "../lib/config";
import { rel } from "../lib/storage";
import path from "node:path";

async function main() {
  const target = process.argv[2] ?? "@MrBeast";
  const profileId = process.argv[3] ?? "seed-yt-us";
  const profile = await prisma.profile.findUnique({ where: { id: profileId } });

  // 1) Récupère une vraie vidéo.
  let videoUrl: string;
  let title: string;
  if (target.startsWith("http")) {
    videoUrl = target;
    title = "Vidéo YouTube";
  } else {
    console.log(`▶ scan ${target}…`);
    const items = await scanYouTube({ handle: target, config: {}, limit: 1 });
    if (!items.length) throw new Error("Aucune vidéo trouvée");
    videoUrl = items[0].externalUrl;
    title = items[0].title;
  }
  console.log(`  vidéo: ${title.slice(0, 60)}\n  ${videoUrl}`);

  // 2) Transcript (sous-titres auto).
  console.log("▶ récupération du transcript…");
  const cues = await fetchTranscript(videoUrl);
  console.log(`  ${cues.length} segments de transcript`);

  // 3) L'IA repère les moments forts (on en demande jusqu'à 3).
  console.log("▶ analyse IA des moments forts…");
  const segments = await detectSegments({ cues, targetDurationSec: 30, max: 3 });
  console.log("  Moments proposés :");
  segments.forEach((s, i) =>
    console.log(
      `   ${i + 1}. ${fmt(s.startSec)}–${fmt(s.endSec)} (score ${s.score?.toFixed(2)}) — ${s.reason}`,
    ),
  );

  const best = segments[0];

  // 4) Télécharge UNIQUEMENT ce segment (rapide) + rend en 9:16.
  console.log(`\n▶ téléchargement du segment ${fmt(best.startSec)}–${fmt(best.endSec)}…`);
  const srcPath = path.join(config.paths.sources, "yt-demo.mp4");
  await run(
    "yt-dlp",
    [
      "-f", "bv*[height<=1080]+ba/b[height<=1080]/b",
      "--download-sections", `*${Math.floor(best.startSec)}-${Math.ceil(best.endSec)}`,
      "--force-keyframes-at-cuts",
      "--merge-output-format", "mp4",
      "--no-warnings", "-o", srcPath, videoUrl,
    ],
    { timeoutMs: 8 * 60_000 },
  );

  console.log("▶ titre IA…");
  const t = await generateTitle({
    niche: profile?.niche ?? "yt-popular",
    language: (profile?.language as "fr" | "en") ?? "en",
    format: "short",
    sourceTitle: title,
  });
  console.log(`  « ${t.title} »`);

  console.log("▶ rendu 9:16 + bulle…");
  const segLen = Math.max(1, best.endSec - best.startSec);
  const r = await renderClip({
    sourcePath: srcPath,
    externalId: "yt-demo",
    startSec: 0,
    endSec: segLen,
    caption: t.title,
  });

  // Sauvegarde un clip pour le voir au dashboard.
  const clip = await prisma.clip.create({
    data: {
      profileId,
      kind: "clip",
      externalUrl: videoUrl,
      externalId: "yt-demo-" + Date.now(),
      sourceTitle: title,
      title: t.title,
      caption: t.caption,
      hashtags: t.hashtags.join(" "),
      startSec: best.startSec,
      endSec: best.endSec,
      durationSec: r.durationSec,
      renderPath: rel(r.renderPath),
      thumbnailPath: rel(r.thumbnailPath),
      status: "ready",
    },
  });

  console.log(`\n✅ Moment extrait → http://localhost:3000/clips/${clip.id}`);
  process.exit(0);
}

function fmt(s: number): string {
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, "0")}`;
}

main().catch((e) => {
  console.error("❌", e.message ?? e);
  process.exit(1);
});
