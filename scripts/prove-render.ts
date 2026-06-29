// Preuve de bout en bout SANS dry-run : télécharge un extrait réel, le rend en
// 9:16 avec une bulle caption, puis vérifie le fichier produit (ffprobe).
// Usage : npx tsx scripts/prove-render.ts "<url>" "<caption>"
import { loadEnv } from "../lib/loadEnv";
process.env.DRY_RUN = "false"; // force le vrai rendu pour cette preuve
loadEnv();

async function main() {
  const url = process.argv[2] ?? "https://www.youtube.com/watch?v=3bE7ttLnWi8";
  const caption = process.argv[3] ?? "QUAND TU CLUTCH LE 1v3 EN RANKED";

  // Imports dynamiques : config lit DRY_RUN au chargement, on le fixe avant.
  const { config } = await import("../lib/config");
  const { run } = await import("../lib/exec");
  const { renderClip } = await import("../lib/video/render");
  const { ensureStorage } = await import("../lib/storage");
  const path = await import("node:path");
  const fs = await import("node:fs/promises");

  await ensureStorage();
  const sourcePath = path.join(config.paths.sources, "proof.mp4");

  console.log("⬇️  Téléchargement d'un extrait 0-20s …");
  await run(
    "yt-dlp",
    [
      "-f",
      "bv*[height<=720]+ba/b[height<=720]/b",
      "--download-sections",
      "*0-20",
      "--force-keyframes-at-cuts",
      "--merge-output-format",
      "mp4",
      "--no-warnings",
      "-o",
      sourcePath,
      url,
    ],
    { timeoutMs: 5 * 60_000 },
  );
  const srcStat = await fs.stat(sourcePath);
  console.log(`   source: ${(srcStat.size / 1e6).toFixed(1)} Mo`);

  console.log("🎬 Rendu 9:16 + bulle caption …");
  const out = await renderClip({
    sourcePath,
    externalId: "proof",
    startSec: 0,
    endSec: 12,
    caption,
    style: { position: "bottom", fontSize: 58 },
  });

  // Vérifie le résultat.
  const { stdout } = await run("ffprobe", [
    "-v",
    "error",
    "-select_streams",
    "v:0",
    "-show_entries",
    "stream=width,height:format=duration",
    "-of",
    "json",
    out.renderPath,
  ]);
  const probe = JSON.parse(stdout);
  const outStat = await fs.stat(out.renderPath);

  console.log("\n✅ RÉSULTAT");
  console.log("   fichier   :", out.renderPath);
  console.log("   taille    :", (outStat.size / 1e6).toFixed(1), "Mo");
  console.log("   résolution:", `${probe.streams[0].width}x${probe.streams[0].height}`);
  console.log("   durée     :", Number(probe.format.duration).toFixed(1), "s");
  console.log("   miniature :", out.thumbnailPath);
  process.exit(0);
}

main().catch((e) => {
  console.error("❌", e);
  process.exit(1);
});
