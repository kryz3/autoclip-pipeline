// Produit UN vrai clip de bout en bout (hors dry-run) pour peupler le dashboard
// et tester lecteur + Telegram. Usage : DRY_RUN=false npx tsx scripts/demo-clip.ts [profileId] [twitchHandle]
import { loadEnv } from "../lib/loadEnv";
loadEnv();

import { prisma } from "../lib/db";
import { scanTwitch } from "../lib/sources/twitch";
import { downloadMedia } from "../lib/video/download";
import { generateTitle } from "../lib/llm/title";
import { renderClip } from "../lib/video/render";
import { computeFingerprint } from "../lib/video/fingerprint";
import { notifyDraftReady } from "../lib/notify/telegram";
import { rel, abs } from "../lib/storage";

async function main() {
  const profileId = process.argv[2] ?? "seed-cs";
  const handle = process.argv[3] ?? "ohnepixel";
  const profile = await prisma.profile.findUnique({ where: { id: profileId } });
  if (!profile) throw new Error(`Profil introuvable: ${profileId}`);

  console.log(`▶ scan ${handle}…`);
  const items = await scanTwitch({ handle, config: {}, limit: 1 });
  if (!items.length) throw new Error("Aucun clip trouvé");
  const item = items[0];
  console.log(`  clip: ${item.title.slice(0, 60)}`);

  const clip = await prisma.clip.create({
    data: {
      profileId,
      externalUrl: item.externalUrl,
      externalId: item.externalId,
      sourceTitle: item.title,
      durationSec: item.durationSec ?? null,
      status: "downloading",
    },
  });

  console.log("▶ téléchargement…");
  const dl = await downloadMedia(item.externalUrl, item.externalId);
  const end = Math.min(dl.durationSec ?? item.durationSec ?? 30, 30);
  await prisma.clip.update({
    where: { id: clip.id },
    data: { sourcePath: rel(dl.filePath), startSec: 0, endSec: end, durationSec: dl.durationSec ?? end },
  });

  console.log("▶ titre IA (Groq)…");
  const t = await generateTitle({
    niche: profile.niche,
    language: (profile.language as "fr" | "en") ?? "en",
    sourceTitle: item.title,
  });
  console.log(`  « ${t.title} »`);
  await prisma.clip.update({
    where: { id: clip.id },
    data: { title: t.title, caption: t.caption, hashtags: t.hashtags.join(" ") },
  });

  console.log("▶ rendu 9:16 + bulle…");
  const r = await renderClip({
    sourcePath: dl.filePath,
    externalId: item.externalId,
    startSec: 0,
    endSec: end,
    caption: t.title,
  });
  const fp = await computeFingerprint(r.renderPath, r.durationSec);
  await prisma.clip.update({
    where: { id: clip.id },
    data: {
      renderPath: rel(r.renderPath),
      thumbnailPath: rel(r.thumbnailPath),
      durationSec: r.durationSec,
      fingerprint: fp,
      status: "ready",
    },
  });

  if (profile.telegramChatId) {
    console.log("▶ envoi Telegram…");
    await notifyDraftReady({
      chatId: profile.telegramChatId,
      profileName: profile.name,
      title: t.title,
      caption: t.caption,
      hashtags: t.hashtags,
      platforms: ["à valider dans le dashboard"],
      videoPath: r.renderPath,
    });
  }

  console.log(`\n✅ Clip prêt → http://localhost:3000/clips/${clip.id}`);
  process.exit(0);
}

main().catch((e) => {
  console.error("❌", e);
  process.exit(1);
});
