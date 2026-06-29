// Seed : les 6 profils du projet.
// Règle : YouTube long (compilation) UNIQUEMENT pour CS ; tous les autres
// profils publient en YouTube Shorts. Tous publient aussi TikTok + Instagram.
// Aucune credential : tout tourne en DRY_RUN tant que tu ne remplis pas la BDD.
import { loadEnv } from "../lib/loadEnv";
loadEnv();

import { prisma } from "../lib/db";
import { defaultLanguage } from "../lib/enums";

interface SeedProfile {
  id: string;
  name: string;
  niche: string;
  language?: string; // override de la langue par défaut de la niche
  description: string;
  publishYoutube?: boolean; // Shorts
  makeCompilation?: boolean; // compilation longue YouTube (CS uniquement)
  sources: { type: string; handle: string; label: string }[];
}

const PROFILES: SeedProfile[] = [
  {
    id: "seed-yt-us",
    name: "YouTube US",
    niche: "yt-popular",
    language: "en",
    description: "Extraits de vidéos YouTube US populaires — Shorts",
    publishYoutube: true,
    sources: [{ type: "youtube", handle: "@MrBeast", label: "MrBeast" }],
  },
  {
    id: "seed-yt-fr",
    name: "YouTube FR",
    niche: "yt-popular",
    language: "fr",
    description: "Extraits de vidéos YouTube FR populaires — Shorts",
    publishYoutube: true,
    sources: [{ type: "youtube", handle: "@Squeezie", label: "Squeezie" }],
  },
  {
    id: "seed-cs",
    name: "Counter-Strike",
    niche: "gaming-cs",
    language: "en",
    description: "Clips CS — Shorts + compilation YouTube (>10 min)",
    publishYoutube: true,
    makeCompilation: true, // le SEUL profil avec des vidéos longues YouTube
    sources: [
      { type: "twitch", handle: "zywoo", label: "ZywOo (CS)" },
      { type: "youtube", handle: "@ESLCS", label: "ESL CS" },
    ],
  },
  {
    id: "seed-gaming",
    name: "Jeux vidéo",
    niche: "gaming",
    language: "en",
    description: "Clips gaming général (Valo, RLCS, Minecraft…) — Shorts",
    publishYoutube: true,
    sources: [
      { type: "twitch", handle: "gotaga", label: "Gotaga" },
      { type: "youtube", handle: "@Valorant", label: "Valorant" },
    ],
  },
  {
    id: "seed-clav",
    name: "Looksmaxing / clav FR",
    niche: "clav-maxxing",
    language: "fr",
    description: "Looksmaxing / clav / trendy — Shorts (FR)",
    publishYoutube: true,
    sources: [{ type: "youtube", handle: "@looksmaxxing", label: "Looksmaxing (à ajuster)" }],
  },
  {
    id: "seed-perso",
    name: "Dév perso / Entrepreneuriat FR",
    niche: "perso-entrepreneuriat",
    language: "fr",
    description: "Développement personnel & entrepreneuriat — Shorts (FR)",
    publishYoutube: true,
    sources: [{ type: "youtube", handle: "@YomiDenzel", label: "Yomi Denzel (à ajuster)" }],
  },
];

async function main() {
  const keepIds = PROFILES.map((p) => p.id);

  for (const p of PROFILES) {
    const data = {
      name: p.name,
      niche: p.niche,
      language: p.language ?? defaultLanguage(p.niche),
      description: p.description,
      publishYoutube: p.publishYoutube ?? false,
      makeCompilation: p.makeCompilation ?? false,
    };
    const profile = await prisma.profile.upsert({
      where: { id: p.id },
      update: data,
      create: { id: p.id, postsPerDay: 3, ...data },
    });

    for (const s of p.sources) {
      await prisma.source.upsert({
        where: {
          profileId_type_handle: { profileId: profile.id, type: s.type, handle: s.handle },
        },
        update: { label: s.label },
        create: { profileId: profile.id, type: s.type, handle: s.handle, label: s.label },
      });
    }
    console.log(
      `✔ ${p.name.padEnd(28)} [${data.language}] yt:${data.publishYoutube} compil:${data.makeCompilation}`,
    );
  }

  // Nettoyage des anciens profils de démo (niches/ids obsolètes).
  const removed = await prisma.profile.deleteMany({
    where: { id: { startsWith: "seed-" }, NOT: { id: { in: keepIds } } },
  });
  if (removed.count) console.log(`🧹 ${removed.count} ancien(s) profil(s) de démo supprimé(s)`);

  console.log("Seed terminé.");
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
