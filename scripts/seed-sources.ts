// Vérifie (via yt-dlp) puis écrit les sources réelles dans chaque profil.
// YouTube : @handle résolu sur /videos. Twitch : login résolu sur /clips.
// Kick : accepté (API derrière Cloudflare, comptes confirmés manuellement).
// Usage : npx tsx scripts/seed-sources.ts
import { loadEnv } from "../lib/loadEnv";
loadEnv();

import { prisma } from "../lib/db";
import { run } from "../lib/exec";

interface Cand {
  type: "youtube" | "twitch" | "kick";
  handle: string;
  label: string;
}

// Helper pour une chaîne identifiée par son URL canonique (UC...), connue & fiable.
function ch(url: string, label: string): Cand {
  return { type: "youtube", handle: url, label };
}

// profileId -> candidats (grosses listes, prunées par la vérification).
const CANDIDATES: Record<string, Cand[]> = {
  "seed-yt-us": [
    ...yt([
      ["@MrBeast", "MrBeast"],
      ["@StokesTwins", "Stokes Twins"],
      ["@ZachKing", "Zach King"],
      ["@DudePerfect", "Dude Perfect"],
      ["@Sidemen", "Sidemen"],
      ["@Airrack", "Airrack"],
      ["@BeastReacts", "Beast Reacts"],
      ["@MrBallen", "MrBallen"],
      ["@MarkRober", "Mark Rober"],
      ["@MichelleKhare", "Michelle Khare"],
      ["@DharMann", "Dhar Mann"],
      ["@AlanChikinChow", "Alan Chikin Chow"],
      ["@NickDiGiovanni", "Nick DiGiovanni"],
      ["@DannyDuncan69", "Danny Duncan"],
      ["@IsaiahPhoto", "Isaiah Photo"],
    ]),
    ch("https://www.youtube.com/channel/UCilwZiBBfI9X6yiZRzWty8Q", "FaZe Rug"),
    ch("https://www.youtube.com/channel/UCnmGIkw-KdI0W5siakKPKog", "Ryan Trahan"),
    ch("https://www.youtube.com/@BrentRivera", "Brent Rivera"),
  ],
  "seed-yt-fr": [
    ...yt([
      ["@Squeezie", "Squeezie"],
      ["@TiboInShape", "Tibo InShape"],
      ["@Inoxtag", "Inoxtag"],
      ["@Michou", "Michou"],
      ["@Joyca", "Joyca"],
      ["@LeBouseuh", "LeBouseuh"],
      ["@Amixem", "Amixem"],
      ["@Mastu", "Mastu"],
      ["@Natoo", "Natoo"],
      ["@Theodort", "Théodort"],
      ["@Tuvok12", "Tuvok12"],
      ["@WankilStudio", "Wankil Studio"],
      ["@FastGoodCuisine", "FastGoodCuisine"],
      ["@MisterV", "Mister V"],
      ["@Maghla", "Maghla"],
      ["@JujuFitcats", "Juju Fitcats"],
    ]),
    ch("https://www.youtube.com/channel/UCDPK_MTu3uTUFJXRVcTJcEw", "Mcfly et Carlito"),
    ch("https://www.youtube.com/channel/UCTt2AnK--mnRmICnf-CCcrw", "Le Rire Jaune"),
  ],
  "seed-cs": [
    ...tw([
      // Stars / streamers CS
      ["ohnepixel", "ohnePixel"],
      ["gaules", "Gaules"],
      ["fl0m", "fl0m"],
      ["launders", "launders"],
      // Joueurs pros
      ["zywoo", "ZywOo"],
      ["s1mple", "s1mple"],
      ["kennys", "kennyS"],
      ["shox", "shox"],
      ["niko", "NiKo"],
      ["m0nesy", "m0NESY"],
      ["ropz", "ropz"],
      ["sh1ro", "sh1ro"],
      ["electronic", "electroNic"],
      ["donk", "donk"],
      ["forg1", "forg1"],
      ["device", "device"],
      ["blamef", "blameF"],
      ["twistzz", "Twistzz"],
      ["spinx", "Spinx"],
      ["jl", "jL"],
      ["magisk", "Magisk"],
      ["hunter", "huNter-"],
      ["w0nderful", "w0nderful"],
      ["nertz", "NertZ"],
      ["jks", "jks"],
      ["malbsmd", "malbsMd"],
      ["senzu", "Senzu"],
      ["biguzera", "biguzera"],
      ["torzsi", "torzsi"],
      ["jcobbb", "jcobbb"],
      ["hooxi", "hooxi"],
      ["apex", "apEX"],
      ["karrigan", "karrigan"],
      ["snax", "Snax"],
      ["frozen", "Frozen"],
      ["broky", "broky"],
      ["b1t", "b1t"],
      ["im", "iM"],
      // Diffuseurs de tournois
      ["eslcs", "ESL CS (EN)"],
      ["eslcsb", "ESL CS B"],
      ["blastpremier", "BLAST Premier"],
      ["esl_csgo_fr", "ESL CS FR"],
      ["esl_csgo_fr2", "ESL CS FR 2"],
      ["croissantstrike", "CroissantStrike"],
      ["krl_stream", "KRL"],
    ]),
    ...yt([
      ["@ESLCS", "ESL CS (YouTube)"],
      ["@BLASTPremier", "BLAST Premier (YouTube)"],
    ]),
  ],
  "seed-gaming": [
    ...tw([
      ["jynxzi", "Jynxzi"],
      ["kaicenat", "Kai Cenat"],
      ["caseoh_", "CaseOH"],
      ["xqc", "xQc"],
      ["tarik", "tarik"],
      ["shroud", "shroud"],
      ["ninja", "Ninja"],
      ["nickmercs", "NICKMERCS"],
      ["summit1g", "summit1g"],
    ]),
    ...yt([
      ["@IShowSpeed", "IShowSpeed"],
      ["@Valorant", "Valorant"],
    ]),
  ],
  "seed-clav": [
    { type: "kick", handle: "clavicular", label: "Clavicular (Kick)" },
    { type: "kick", handle: "androgenic", label: "Androgenic (Kick)" },
    ...yt([
      ["@Orthotropics", "Orthotropics (Mike Mew)"],
      ["@WheatWaffles", "Wheat Waffles"],
      ["@MorePlatesMoreDates", "More Plates More Dates"],
      ["@HamzaAhmed", "Hamza"],
      ["@KareemShami", "Kareem Shami"],
    ]),
  ],
  "seed-perso": [
    ...yt([
      ["@YomiDenzel", "Yomi Denzel"],
      ["@OlivierRoland", "Olivier Roland"],
      ["@AnthonyNevo", "Anthony Nevo"],
      ["@AntoineBM", "Antoine BM"],
      ["@AlexHitchens", "Alex Hitchens"],
      ["@FabienOlicard", "Fabien Olicard"],
      ["@MarketingMania", "Stan Leloup (Marketing Mania)"],
      ["@Theophile-eliet", "Théophile Eliet"],
      ["@MaxenceRigottier", "Maxence Rigottier"],
      ["@AnthonyBourbon", "Anthony Bourbon"],
      ["@TuganBara", "Tugan Bara"],
    ]),
    // Chaînes connues (URL canonique) pour éviter toute dérive de résolution.
    ch("https://www.youtube.com/channel/UCxH-b8b2SX4kGSHSVj3NGzA", "Oussama Ammar"),
    ch("https://www.youtube.com/channel/UCsBPtU4hJkWNQ4kA-IsxgKw", "Idriss Aberkane"),
    ch("https://www.youtube.com/channel/UCBH_pTiinRcmvz0bjnege-Q", "David Laroche FR"),
    ch("https://www.youtube.com/channel/UCQ1ffXBtmuSbSxmaM363-eA", "GDIY (Matthieu Stefani)"),
    ch("https://www.youtube.com/channel/UC_P8I2rEujg7njykwVonHlQ", "Antoine Blanco"),
    ch("https://www.youtube.com/channel/UCyEw7QOmYzSX3_aFe02tVhg", "Aurélien Amacker"),
  ],
};

function yt(rows: [string, string][]): Cand[] {
  return rows.map(([handle, label]) => ({ type: "youtube" as const, handle, label }));
}
function tw(rows: [string, string][]): Cand[] {
  return rows.map(([handle, label]) => ({ type: "twitch" as const, handle, label }));
}

// Retourne le handle à enregistrer (éventuellement corrigé), ou null si introuvable.
async function verify(c: Cand): Promise<string | null> {
  if (c.type === "kick") return c.handle; // confirmé manuellement (API Cloudflare)
  if (c.type === "twitch") return (await twitchExists(c.handle)) ? c.handle : null;

  // YouTube : on tente le @handle deviné, sinon on résout la vraie chaîne.
  if (await ytHandleValid(c.handle)) return c.handle;
  const resolved = await ytResolve(c.label);
  return resolved; // URL complète de chaîne (gérée telle quelle par le scan), ou null
}

/** Existence d'un compte Twitch via l'API GQL publique (client-id web connu). */
async function twitchExists(login: string): Promise<boolean> {
  try {
    const res = await fetch("https://gql.twitch.tv/gql", {
      method: "POST",
      headers: { "Client-ID": "kimne78kx3ncx6brgo4mv6wki5h1ko", "Content-Type": "application/json" },
      body: JSON.stringify({ query: `{user(login:"${login}"){id}}` }),
    });
    const data = (await res.json()) as any;
    return !!data?.data?.user?.id;
  } catch {
    return false;
  }
}

async function ytHandleValid(handle: string): Promise<boolean> {
  const url = handle.startsWith("http")
    ? `${handle.replace(/\/$/, "")}/videos`
    : `https://www.youtube.com/${handle}/videos`;
  try {
    const { stdout } = await run("yt-dlp", ["--flat-playlist", "-I", "1:1", "--print", "id", url], {
      timeoutMs: 45_000,
    });
    return stdout.trim().length > 0;
  } catch {
    return false;
  }
}

/** Résout la vraie chaîne YouTube depuis son nom (URL canonique). */
async function ytResolve(name: string): Promise<string | null> {
  try {
    const { stdout } = await run(
      "yt-dlp",
      ["--flat-playlist", "-I", "1:1", "--print", "%(channel_url)s", `ytsearch1:${name}`],
      { timeoutMs: 45_000 },
    );
    const url = stdout.trim().split("\n")[0];
    return url.startsWith("http") ? url : null;
  } catch {
    return null;
  }
}

async function pool<T, R>(items: T[], n: number, fn: (it: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (i < items.length) {
        const idx = i++;
        out[idx] = await fn(items[idx]);
      }
    }),
  );
  return out;
}

async function main() {
  const invalid: string[] = [];
  for (const [profileId, cands] of Object.entries(CANDIDATES)) {
    const oks = await pool(cands, 6, async (c) => ({ c, handle: await verify(c) }));
    const valid = oks.filter((x) => x.handle);
    oks.filter((x) => !x.handle).forEach((x) => invalid.push(`${profileId}: ${x.c.type}/${x.c.handle}`));

    // Remplace les sources du profil par les sources validées (handle corrigé).
    await prisma.source.deleteMany({ where: { profileId } });
    for (const { c, handle } of valid) {
      await prisma.source.create({
        data: { profileId, type: c.type, handle: handle!, label: c.label },
      });
    }
    console.log(`✔ ${profileId.padEnd(14)} ${valid.length}/${cands.length} sources validées`);
  }

  if (invalid.length) {
    console.log(`\n⚠️  ${invalid.length} handle(s) NON vérifié(s) (écartés) :`);
    invalid.forEach((i) => console.log("   ✗ " + i));
  }
  const total = await prisma.source.count();
  console.log(`\nTotal sources en base : ${total}`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
