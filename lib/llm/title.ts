// Génération du titre/accroche + description + hashtags, calibrée par NICHE,
// LANGUE et FORMAT (court 9:16 vs long 16:9). Pensé pour maximiser le clic et
// la rétention. Fallback heuristique si pas de LLM.
//
// ⚠️ Contrainte : le `title` d'un format court est INCRUSTÉ dans la vidéo (bulle
// caption, police système) → AUCUN emoji dans le title. Les emojis vont dans la
// `caption` (description du post), pas dans le title.

import { chat, parseJson } from "./provider";

export type VideoFormat = "short" | "long";

export interface TitleResult {
  title: string; // accroche (bulle pour court / titre SEO pour long)
  caption: string; // description du post
  hashtags: string[];
}

export interface TitleInput {
  niche: string;
  language?: "fr" | "en";
  format?: VideoFormat;
  sourceTitle?: string | null;
  transcriptSnippet?: string | null;
  clipCount?: number; // pour une compilation
}

// Persona + ton + vocabulaire + exemples d'incitation à commenter, par niche.
const NICHE_PROFILE: Record<
  string,
  { audience: string; voice: string; vocab: string; cta: string }
> = {
  "yt-popular": {
    audience: "grand public curieux, scrolleurs TikTok/Shorts",
    voice: "curiosité maximale, gap d'information, émotion forte, formulation virale grand public",
    vocab: "incroyable, jamais vu, le moment où, attends la fin, personne n'avait remarqué",
    cta: "« Tu l'aurais fait ? », « Tag quelqu'un qui doit voir ça », « C'est quoi le plus fou que t'as vu ? »",
  },
  "gaming-cs": {
    audience: "fans de Counter-Strike : gameplay, mais AUSSI skins/caisses, réactions, drama",
    voice: "hype et réaction, adapté à l'action réelle (frag, clutch, unboxing de skin, fail, drama)",
    vocab:
      "selon le clip — gameplay: clutch, ace, AWP flick, no-scope ; skins/caisses: gold, knife, unboxing, pull, drop, jackpot, insane luck ; réaction: no way, insane",
    cta: "à adapter au clip : « Keep or sell? », « Best pull you've had? 👇 », « Who do you wanna see next? », « Rate this /10 »",
  },
  gaming: {
    audience: "joueurs et viewers de streams gaming",
    voice: "hype, moments épiques ou drôles, réactions",
    vocab: "rage, clutch, fail, combo, GG, moment de légende, il a pété un câble",
    cta: "« Qui tu veux voir dans le prochain short ? », « Le meilleur moment ? Commente 👇 », « GG ou pas GG ? »",
  },
  "clav-maxxing": {
    audience: "jeune public looksmaxing / glow-up / trendy",
    voice: "punchy, edgy, second degré, codes du looksmaxing",
    vocab: "glow-up, jawline, mewing, mogged, aura, sigma, hard, before/after, lock in",
    cta: "« Tu notes ce glow-up combien /10 ? », « Il doit maxx quoi ensuite ? », « Mogged ou pas ? 👇 »",
  },
  "perso-entrepreneuriat": {
    audience: "entrepreneurs, jeunes ambitieux, mindset",
    voice: "punchline inspirante mais concrète, autorité, vérité qui dérange",
    vocab: "mindset, le truc que personne ne te dit, discipline, argent, échec, leçon, déclic",
    cta: "« C'est quoi ton plus gros blocage là ? 👇 », « Tu es d'accord ou pas ? », « Quel sujet au prochain short ? »",
  },
};

// Règles de rédaction par format.
const FORMAT_RULES: Record<VideoFormat, string> = {
  short:
    "FORMAT COURT (TikTok/Reels/YouTube Shorts), vertical 9:16. " +
    "Le `title` est une ACCROCHE incrustée à l'écran (texte sur la vidéo) : " +
    "≤ 60 caractères, ULTRA punchy, crée un gap de curiosité ou une émotion immédiate, " +
    "PAS d'emoji dans le title (il est gravé dans la vidéo), pas de clickbait mensonger. " +
    "La `caption` est la légende du post : 1 phrase d'accroche + emojis OK, et SURTOUT elle " +
    "DOIT SE TERMINER par une QUESTION qui pousse à commenter/interagir (engagement bait), " +
    "adaptée à la niche, comme dans ces exemples de style: {CTA}. " +
    "4 à 6 hashtags (mix large + niche).",
  long:
    "FORMAT LONG (vidéo YouTube classique, 16:9, compilation). " +
    "Le `title` est un TITRE YOUTUBE optimisé clic + SEO : ≤ 70 caractères, mot-clé de la " +
    "niche présent, format type 'TOP / Best of / Compilation', accrocheur mais crédible, " +
    "1 emoji max autorisé. La `caption` est la DESCRIPTION : 2 à 4 phrases (ce qu'on voit, " +
    "pourquoi regarder), avec un appel à s'abonner ET une invitation à COMMENTER son moment " +
    "préféré. 3 à 5 hashtags style YouTube.",
};

export async function generateTitle(input: TitleInput): Promise<TitleResult> {
  const lang = input.language ?? "fr";
  const langName = lang === "en" ? "English" : "French";
  const format: VideoFormat = input.format ?? "short";
  const prof = NICHE_PROFILE[input.niche] ?? {
    audience: "audience short-form",
    voice: "accroche virale",
    vocab: "",
  };

  const context =
    format === "long" && input.clipCount
      ? `C'est une COMPILATION de ${input.clipCount} clips.`
      : `Source: ${input.sourceTitle ?? "(inconnu)"}.` +
        (input.transcriptSnippet ? ` Extrait: ${input.transcriptSnippet.slice(0, 600)}` : "");

  const raw = await chat(
    [
      {
        role: "system",
        content:
          `Tu es un copywriter social media d'élite, spécialiste de la viralité. Tu écris en ` +
          `${langName} comme un natif de cette audience. Objectif : MAXIMISER le clic et la ` +
          `rétention, sans mentir.\n` +
          `ÉTAPE 1 — Identifie le TYPE d'action réel à partir du transcript (ex: clutch/ace ` +
          `gameplay, ouverture de caisse / skin rare, réaction, fail, drama, annonce...). ` +
          `ÉTAPE 2 — Adapte TOUT (titre, caption, question d'engagement, hashtags) à CE type.\n` +
          `RÈGLE ABSOLUE DE FIDÉLITÉ : base-toi UNIQUEMENT sur le contenu réel (transcript + ` +
          `titre source). N'INVENTE AUCUN détail. NE force PAS le vocabulaire gameplay (clutch, ` +
          `AWP, play) sur un clip qui est en réalité une réaction / un unboxing / un autre sujet. ` +
          `Les hashtags doivent refléter ce qui se passe VRAIMENT dans le clip.\n` +
          `Niche: ${input.niche} — audience: ${prof.audience}. Ton: ${prof.voice}. ` +
          `Vocabulaire possible SI pertinent: ${prof.vocab}.\n` +
          `${FORMAT_RULES[format].replace("{CTA}", prof.cta)}\n` +
          `Réponds STRICTEMENT en JSON, tout le texte en ${langName}.`,
      },
      {
        role: "user",
        content:
          `${context}\n\n` +
          `Donne un JSON: {"title": "...", "caption": "...", "hashtags": ["#...","#..."]}.\n` +
          `Rappels: title ${format === "short" ? "SANS emoji (gravé dans la vidéo)" : "≤70 car., 1 emoji max"} ; ` +
          `la caption NE contient PAS de hashtags (ils vont uniquement dans le tableau hashtags).`,
      },
    ],
    { json: true, temperature: 0.95, maxTokens: 500 },
  );

  const parsed = parseJson<TitleResult>(raw);
  if (parsed?.title) {
    let title = parsed.title.trim();
    if (format === "short") title = stripEmoji(title); // sécurité : bulle = pas d'emoji
    return {
      title: title.slice(0, format === "short" ? 80 : 100),
      caption: stripHashtags(parsed.caption ?? title).slice(0, 300),
      hashtags: (parsed.hashtags ?? []).slice(0, 6).map(normalizeTag).filter(Boolean),
    };
  }
  return heuristic(input.sourceTitle ?? "À ne pas manquer", input.niche, format);
}

function heuristic(source: string, niche: string, format: VideoFormat): TitleResult {
  const base = stripEmoji(source.replace(/\s+/g, " ").trim()).slice(0, 60);
  const tags: Record<string, string[]> = {
    "yt-popular": ["#viral", "#shorts", "#fyp", "#trending"],
    "gaming-cs": ["#cs2", "#counterstrike", "#clutch", "#esport", "#fyp"],
    gaming: ["#gaming", "#twitch", "#clip", "#fyp"],
    "clav-maxxing": ["#looksmaxxing", "#glowup", "#mewing", "#fyp"],
    "perso-entrepreneuriat": ["#mindset", "#entrepreneur", "#motivation", "#business"],
  };
  return {
    title: base || "À ne pas manquer",
    caption: format === "long" ? `${base} — abonne-toi pour plus !` : base,
    hashtags: tags[niche] ?? ["#fyp", "#viral", "#clip"],
  };
}

function stripEmoji(s: string): string {
  return s.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2190}-\u{21FF}\u{2B00}-\u{2BFF}️]/gu, "").trim();
}

// Translittère les accents (é->e) puis garde lettres/chiffres → hashtag propre.
function normalizeTag(t: string): string {
  const clean = t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9_]/gi, "")
    .toLowerCase();
  return clean ? `#${clean}` : "";
}

// Retire d'éventuels hashtags laissés dans la caption (anti-doublon).
function stripHashtags(s: string): string {
  return s.replace(/#[\p{L}0-9_]+/gu, "").replace(/\s{2,}/g, " ").trim();
}
