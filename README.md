# 🎬 Clip — Studio de clips short-form automatisé

Centralise la création de clips à partir de **YouTube / Twitch / Kick**, les
découpe (IA), les rend en **9:16 avec une bulle caption** (pas de sous-titres),
prépare des **brouillons TikTok + Instagram**, et te prévient sur **Telegram**
quand un clip est prêt à publier.

> Principe validé : **le worker prépare des brouillons, c'est toi qui publies**
> (TikTok en mode *inbox*, Instagram via container/Telegram). Ça évite l'audit
> TikTok et le besoin d'URL publique côté Instagram.

## Architecture

```
Sources ──► discover ──► ingest ──► [segment] ──► title ──► render ──► publish ──► collect-stats
(YT/Twitch/Kick)        (yt-dlp)   (LLM/transcript) (LLM)   (ffmpeg 9:16   (TikTok inbox     (stats +
                                                            + bulle)        + IG + Telegram)   commentaires)
```

- **Dashboard** (Next.js) : vue globale (vues/abos/stats) + une page par profil
  (distinction TikTok vs Instagram, clips, stats, commentaires).
- **Worker** (Node/tsx) : file de jobs en SQLite (zéro infra), pollée en boucle,
  avec un « cron » interne qui planifie les scans de sources.
- **Profil** = 1 compte Instagram + 1 compte TikTok + 1 niche.

### Stack
Next.js 14 (App Router, TS) · Prisma + SQLite · ffmpeg · yt-dlp · LLM free tier
(Groq/Gemini) · API Bot Telegram.

## Démarrage

```bash
npm install
cp .env.example .env        # déjà fait ; tout est optionnel (mode DRY_RUN par défaut)
npm run db:push             # crée la base SQLite
npm run db:seed             # 4 profils (un par niche)

# Terminal 1 — dashboard
npm run dev                 # http://localhost:3000

# Terminal 2 — worker (pipeline + scheduler)
npm run worker
```

Sans worker, tu peux tout piloter depuis le dashboard : boutons **« Lancer un
scan »** puis **« Traiter la file »**.

### Scripts utiles
| Commande | Rôle |
|---|---|
| `npm run dev` | Dashboard Next.js |
| `npm run worker` | Worker en continu (boucle + scheduler) |
| `npm run worker:once` | Draine la file une fois (test/CI) |
| `npm run db:studio` | Explorer la base (Prisma Studio) |
| `npm run db:seed` | (Re)crée les profils de démo |

## Mode DRY_RUN

Par défaut `DRY_RUN="true"` : la **découverte est réelle** (yt-dlp liste les
vraies vidéos), mais **download / rendu / upload sont simulés**. Aucune stat
n'est inventée (pas de mockup) : le dashboard reste vide tant qu'il n'y a pas de
vraies publications. Passe à `false` une fois les clés en place.

## Activer les vraies intégrations

Tout est dans `.env` (clés globales) + la BDD (tokens par profil) :

1. **LLM** (titres/segmentation) — `GROQ_API_KEY` (free tier). Gemini en secours.
2. **Twitch** — `TWITCH_CLIENT_ID` / `_SECRET` (API Clips, gratuite).
3. **Telegram** — `TELEGRAM_BOT_TOKEN` (via @BotFather) + `telegramChatId` par
   profil (en BDD).
4. **TikTok** — app developers.tiktok.com ; tokens OAuth par profil en BDD
   (`ttAccessToken`). Mode *inbox* = pas d'audit requis.
5. **Instagram** — app Meta ; `igUserId` + `igAccessToken` (compte Business) par
   profil. Sans URL publique du rendu, on délègue à Telegram (post manuel).

Quand tu publies un brouillon, ton bot peut appeler
`POST /api/publications/:id/published` pour marquer la publication comme publiée
et déclencher une collecte de stats.

## Niches livrées (seed)
- **Clav / Maxxing** (Twitch + Kick)
- **CS / Valo / RLCS / Minecraft** (Twitch + YouTube)
- **Vidéos YouTube populaires**
- **Podcasts dev** (YouTube)

## Modèle de données (Prisma)
`Profile · Source · Clip · Publication · Stat · Comment · Job` — voir
`prisma/schema.prisma`. Les « enums » sont des `String` documentés dans
`lib/enums.ts` (limite SQLite).

## Notes / limites connues
- **Droits d'auteur** : re-télécharger et réuploader du contenu tiers est une
  zone grise selon les CGU des plateformes. À ta main.
- La police de la bulle caption pointe vers Arial macOS
  (`/System/Library/Fonts/...`) — à adapter sur Linux/VPS.
- L'endpoint Kick est non officiel (peut casser).
- File de jobs en SQLite : suffisant en local ; pour un VPS multi-worker,
  remplaçable par BullMQ/Redis sans toucher aux handlers.
```
