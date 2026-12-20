# 🎬 Clip — Usine à clips short-form automatisée

*[English version](README.md).*

Centralise la création de clips à partir de **YouTube / Twitch / Kick**, choisit
les **moments forts** (transcription Whisper + IA, coupes calées sur les
phrases), les met au format **9:16 (Short/Reel)** ou **16:9 (compilation
YouTube >10 min)** avec une **bulle caption**, génère des **titres/captions IA**
fidèles au contenu, et prépare des **brouillons** sur **YouTube / TikTok /
Instagram** — _toi tu valides (dashboard ou Telegram) et tu publies._

> 📖 La logique produit complète est dans **[MANTRA.md](./MANTRA.md)**.

---

## Ce que ça fait

```
Sources ─► discover ─► ingest ─► [segment IA] ─► title IA ─► render ─► publish ─► stats
(YT/Twitch/Kick)      (yt-dlp)  (Whisper +      (Groq,      (ffmpeg   (YouTube/
                                 coupe phrases)  fidèle)      9:16/16:9) TikTok/IG, brouillon)
```

- **Transcription Whisper (Groq)** → l'IA connaît le vrai contenu (pas de titre inventé).
- **Multi-extraits** : une vidéo longue → plusieurs clips, coupés **aux frontières de phrases**.
- **2 formats** : Short 9:16 (fond flouté + bulle) · Compilation 16:9 >10 min (monétisation).
- **Déduplication** de contenu (empreinte perceptuelle + chevauchement).
- **Dashboard** : galerie + lecteur, section « à valider », actions, connexions OAuth.
- **Approbation Telegram** : boutons Approuver/Rejeter, ping quand un clip est prêt et quand il est uploadé.
- **Quota YouTube** géré (~6 uploads/jour).

## Démarrage local (Mac)

Pré-requis : Node 20, **ffmpeg**, **yt-dlp**, **ImageMagick** (`brew install ffmpeg yt-dlp imagemagick`).

```bash
npm install
cp .env.example .env       # remplir les clés au fur et à mesure
npm run db:push            # crée la base SQLite
npm run db:seed            # profils
npm run db:seed:sources    # (optionnel) sources réelles vérifiées
```

Tout lancer **en une commande** (dashboard + worker + anti-veille) :
```bash
npm run start:mac          # → http://localhost:3000
```
ou séparément : `npm run dev` (dashboard) + `npm run worker` (moteur).

### Le modèle
- **Dashboard** (navigateur) = pilotage : tu lances des scans, tu vois les clips, tu approuves.
- **Worker** (fond) = moteur : download, montage, cron, écoute Telegram.
- Les deux sont **reliés par la base** (un clic = un job que le worker exécute).

## Déploiement VPS (Docker)

```bash
# sur le VPS, dans le repo
cp .env.example .env        # remplir + APP_URL="https://ton-domaine"
docker compose up -d --build
```
Lance **web** (dashboard) + **worker** (moteur), base et médias persistés en volumes.

À faire côté VPS :
- `APP_URL="https://ton-domaine"` (OAuth + URL publique des médias)
- Ajouter `https://ton-domaine/api/oauth/{google,tiktok,meta}/callback` aux **redirect URIs** des apps dev
- L'URL publique **débloque l'auto-upload Instagram** (l'API exige une URL vidéo publique)

## Intégrations (toutes gratuites)

| Brique | Clé(s) | Sans clé |
|---|---|---|
| **LLM + Whisper** | `GROQ_API_KEY` (free tier) | fallback heuristique |
| **Twitch** | `TWITCH_CLIENT_ID/SECRET` | scan ignoré |
| **Telegram** | `TELEGRAM_BOT_TOKEN` + chatId/profil | notif loggée |
| **YouTube** | `GOOGLE_CLIENT_ID/SECRET` + OAuth /profil | upload simulé |
| **TikTok** | `TIKTOK_CLIENT_KEY/SECRET` + OAuth /profil | brouillon simulé |
| **Instagram** | `META_APP_ID/SECRET` + OAuth /profil (+ VPS) | délégué à Telegram |

Connexion des comptes : bouton **« Connecter »** dans chaque profil (OAuth), ou
`npm run connect:youtube <profileId>` pour YouTube en local.

## Scripts

| Commande | Rôle |
|---|---|
| `npm run start:mac` | Dashboard + worker + anti-veille (1 commande) |
| `npm run dev` / `npm run worker` | Dashboard / moteur séparés |
| `npm run connect:youtube <id>` | Connecter une chaîne YouTube à un profil |
| `npm run db:seed` / `db:seed:sources` | Profils / sources réelles vérifiées |
| `npm run db:studio` | Explorer la base |

## Notes / limites
- **Quota YouTube** ~6 uploads/jour. **Token YouTube** (mode test) expire ~7 j → reconnexion.
- **Instagram** auto-upload nécessite un **VPS** (URL publique).
- **Droits d'auteur** : re-uploader du contenu tiers est une zone grise CGU.
- Détails d'archi, dédup, niches, règles : **[MANTRA.md](./MANTRA.md)**.
