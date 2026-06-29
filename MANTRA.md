# 🧭 MANTRA — la bible de Clip

> Document de référence : **la philosophie, les règles et le fonctionnement** de
> l'app. À lire en premier pour comprendre _pourquoi_ les choses sont faites
> ainsi avant de coder. (Détails techniques de mise en route : `README.md`.)

---

## 1. Vision en une phrase

**Une usine à clips short-form automatisée et multi-comptes** : on aspire du
contenu (YouTube / Twitch / Kick), on en extrait les meilleurs moments, on les
met au bon format, et on prépare des **brouillons** prêts à publier sur
TikTok / Instagram / YouTube — _toi tu valides et tu publies_.

## 2. Le principe produit (NON négociable)

- **L'app prépare des brouillons, l'humain publie.** On ne publie JAMAIS
  automatiquement en public.
  - **TikTok** → mode _inbox_ (brouillon), pas d'audit requis.
  - **Instagram** → container Reel préparé / asset envoyé, post manuel.
  - **YouTube** → upload en **privé**, passage public à la main.
- **Telegram = le tableau de bord de validation.** À chaque brouillon prêt, un
  message (avec la vidéo) part sur le Telegram du profil. Tu publies, tu peux
  pinger `POST /api/publications/:id/published` pour marquer comme publié.
- **Zéro coût d'API obligatoire.** LLM en free tier (Groq/Gemini), APIs
  plateformes gratuites. Rien de payant n'est requis pour fonctionner.
- **Local d'abord, portable ensuite.** SQLite + worker Node, déployable sur un
  VPS sans changement d'archi.

## 3. Le profil = l'unité de base

> **1 profil = 1 thématique (niche) + 1 compte par plateforme + 1 langue.**

Un profil porte : sa **niche**, sa **langue** de génération, ses **sources**,
ses **destinations** activées (toggles), ses **credentials** par plateforme, son
**chat Telegram**, son **style de bulle**, sa cadence.

Niches : `yt-popular`, `gaming-cs`, `gaming`, `clav-maxxing`,
`perso-entrepreneuriat`. (`lib/enums.ts`)

### Profils livrés (seed) et règle YouTube
| Profil                          | Niche                  | Langue | YT Shorts | YT long (compil) |
|---------------------------------|------------------------|--------|-----------|------------------|
| YouTube US                      | yt-popular             | EN     | ✅        | ❌               |
| YouTube FR                      | yt-popular             | FR     | ✅        | ❌               |
| **Counter-Strike**              | gaming-cs              | EN     | ✅        | **✅ (le seul)** |
| Jeux vidéo                      | gaming                 | EN     | ✅        | ❌               |
| Looksmaxing / clav FR           | clav-maxxing           | FR     | ✅        | ❌               |
| Dév perso / Entrepreneuriat FR  | perso-entrepreneuriat  | FR     | ✅        | ❌               |

> **Règle d'or : les vidéos LONGUES YouTube (compilations) ne sont produites que
> pour le profil CS.** Tous les autres profils → uniquement des Shorts sur
> YouTube (+ TikTok + Instagram). Concrètement : `makeCompilation = true`
> seulement sur Counter-Strike.

### Langue « naturelle » par niche
Le texte (titre/caption/hashtags) est écrit dans la langue qui colle à
l'audience. Défauts (modifiables par profil) :
`yt-popular→EN` (mais le profil FR force FR), `gaming-cs→EN`, `gaming→EN`,
`clav-maxxing→FR`, `perso-entrepreneuriat→FR`.
(`NICHE_DEFAULT_LANG` dans `lib/enums.ts`, passé au LLM dans `lib/llm/title.ts`.)

## 4. Deux types de médias (à ne jamais confondre)

| Format    | Dimensions      | Destinations                         | Style                                   |
|-----------|-----------------|--------------------------------------|-----------------------------------------|
| **Court** | 1080×1920 (9:16)| TikTok, Reels, **YouTube Shorts**    | fond agrandi + **flouté** + bulle caption |
| **Long**  | 1920×1080 (16:9)| **vidéo YouTube classique** (compil) | paysage, vidéo centrée, sans bulle      |

- Le **format court** est le rendu par défaut (`renderClip`, `format: "short"`).
- La **compilation est une VIDÉO YouTube paysage**, pas un Short : on re-rend
  chaque segment en `format: "long"` puis on concatène (`lib/video/compile.ts`).
- Choix esthétique : **pas de sous-titres**, une **bulle caption** (PNG arrondi
  généré par ImageMagick, incrusté via le filtre `overlay` de ffmpeg — robuste
  même si le build ffmpeg n'a pas `drawtext`).

## 5. Le pipeline (chaîne de jobs)

Tout passe par une **file de jobs** (table `Job` en SQLite, pollée par le
worker). Chaque étape fait son travail puis **enfile la suivante**.

```
discover → ingest → [segment] → title → render → publish → collect-stats
                                                   (boucle)
profil makeCompilation ──► compile (quotidien) ──► publish YouTube (privé)
```

| Job             | Rôle                                                                 |
|-----------------|----------------------------------------------------------------------|
| `discover`      | scanne une source, crée les `Clip` candidats                         |
| `ingest`        | télécharge le média (yt-dlp). Aiguille : YT long → `segment`, sinon → `title` |
| `segment`       | transcript + LLM choisit le meilleur passage (start/end)             |
| `title`         | LLM : titre/caption/hashtags **dans la langue du profil**            |
| `render`        | ffmpeg : coupe + 9:16 fond flouté + bulle                            |
| `publish`       | prépare brouillons des **destinations activées** + notif Telegram    |
| `compile`       | assemble les meilleurs clips du jour en compilation 16:9 (YouTube)   |
| `collect-stats` | récupère vues/likes/commentaires, se replanifie (+1h puis +6h)       |

Statuts d'un clip : `discovered → downloading → segmenting → rendering →
titling → ready → publishing → done` (ou `failed`). (`lib/enums.ts`)

**Robustesse file** : verrou optimiste à la prise (`claimNext`), retry avec
backoff exponentiel (`failJob`), `dedupeKey` unique pour ne pas enfiler 2× le
même travail. (`lib/queue.ts`)

## 6. Déduplication — éviter le même clip deux fois ⚠️

C'est un sujet à **deux niveaux**. État actuel et plan :

### Niveau 1 — même item source (COUVERT ✅)
À la découverte, on n'insère pas deux fois le même item pour un profil :
`discover` vérifie `Clip(profileId, externalId)` avant de créer.
→ Le même clip Twitch / la même vidéo YT ne sera pas re-traité pour un profil.
On évite aussi les doublons de jobs via `dedupeKey`.

### Niveau 2 — même MOMENT clippé deux fois (COUVERT ✅)
Cas réel : **un même extrait peut exister sous deux clips différents** — deux
clippeurs Twitch capturent la même action (externalId différents), ou un segment
YouTube recoupe un clip du même moment. La dédup par `externalId` ne suffit pas.

Après le rendu (job `render`, hors DRY_RUN), on calcule une **empreinte
perceptuelle** et on cherche un doublon ; si trouvé → statut **`duplicate`**, on
NE publie PAS. Deux signaux (`lib/dedup.ts`, `lib/video/fingerprint.ts`) :

1. **Empreinte perceptuelle** (`Clip.fingerprint`) : 4 frames échantillonnées,
   **dHash 64 bits** chacune → empreinte 256 bits. Doublon si la **distance de
   Hamming** ≤ `DEDUP_MAX_RATIO` (déf. 12 % = 31 bits). Robuste au
   réencodage (réencodage crf35 → distance ~1) tout en distinguant deux contenus
   (~135). Conservateur pour éviter les faux positifs (même map, etc.).
2. **Chevauchement intra-source** (`Clip.sourceVideoId`) : si deux clips
   viennent de la **même vidéo source** avec des intervalles `[start,end]` qui se
   recouvrent ≥ `DEDUP_OVERLAP_RATIO` (déf. 50 %) → doublon.

Le clip écarté garde le statut `duplicate` (pas de suppression) avec la raison
dans `error`, et apparaît en violet dans le dashboard. Seuils ajustables en
`.env`. (Validé : empreinte proche/loin + chevauchement, cf. tests.)

> Limite : le dHash est volontairement strict (near-duplicate). Deux angles très
> différents du même moment peuvent passer. Évolution possible : empreinte audio
> en complément.

## 7. Publication & suivi

- Chaque préparation crée une `Publication` (une par plateforme) avec
  `platform`, `mode` (draft/inbox/published), `status`, `externalId`, `postUrl`.
- **Stats historisées** : `collect-stats` écrit un `Stat` (snapshot vues/likes/
  comments/shares/saves/reach) à chaque passage → on a l'évolution dans le temps.
- **Commentaires** : `Comment` (unique par `publicationId+externalId`).
- **Aucune donnée simulée** : sans token réel, le collecteur ne remonte rien
  (stats null → pas de ligne créée). Le dashboard n'affiche que du **réel**.

## 8. Dashboards

- **Vue globale** (`/`) : totaux tous profils + **répartition par plateforme**
  (TikTok / Instagram / YouTube) + cartes profils. Boutons « Lancer un scan » /
  « Traiter la file ».
- **Page profil** (`/profiles/[id]`) : **distinction des 3 plateformes**,
  sources, liste clips + statut + stats par publication, derniers commentaires.
- **Clips** (`/clips`) : table globale tous profils.
- **Réglages** (`/settings`) : état des intégrations (.env) + liste/création
  profils.
- **Édition profil** (`/profiles/[id]/edit`) : tout est éditable (langue,
  destinations, style bulle, credentials par plateforme, sources + filtres).

Les agrégats lisent le **dernier snapshot** de chaque publication
(`lib/queries.ts`). Pages en `force-dynamic` (toujours frais).

## 9. Crons / planification (configurés, activés par le worker)

Il n'y a **pas de cron OS** : la planification est **interne au worker**.
- `scheduleDueScans(intervalMin)` : enfile un `discover` pour chaque source
  dont le dernier scan dépasse l'intervalle (déf. 60 min).
- `scheduleDailyCompilations()` : enfile un `compile` quotidien pour les profils
  `makeCompilation` (1×/jour, via `lastCompileAt`).
- Appelés dans la boucle du worker toutes les ~60 s (`worker/index.ts`).

**« Setup sans activer »** = la logique de planification existe mais **ne
déclenche rien tant que** (a) le worker ne tourne pas, et (b) `DRY_RUN=true`
(aucune action externe). On allume en lançant `npm run worker` et en passant
`DRY_RUN=false` une fois les clés en place.

## 10. Modèle de données (`prisma/schema.prisma`)

`Profile · Source · Clip · Publication · Stat · Comment · Job`
- SQLite ne gère pas les enums Prisma → champs `String` documentés dans
  `lib/enums.ts` (source de vérité des valeurs autorisées).
- `Profile` porte langue, toggles destinations, `makeCompilation`,
  `lastCompileAt`, et les credentials (tokens) par plateforme + `telegramChatId`.
- `Clip.kind` = `clip | compilation`.
- Chemins fichiers stockés **relatifs** à `STORAGE_DIR`.

## 11. Intégrations & clés

| Brique     | Clé(s)                                   | Statut sans clé           |
|------------|------------------------------------------|---------------------------|
| LLM        | `GROQ_API_KEY` (ou Gemini)               | fallback heuristique      |
| Twitch     | `TWITCH_CLIENT_ID/SECRET`                | scan ignoré               |
| YouTube DL | _(aucune — yt-dlp)_                      | marche                    |
| Telegram   | `TELEGRAM_BOT_TOKEN` + chatId/profil     | notif loggée seulement    |
| TikTok     | tokens OAuth /profil (en BDD)            | brouillon simulé          |
| Instagram  | `igUserId`+`igAccessToken` /profil       | délégué à Telegram        |
| YouTube    | tokens OAuth /profil + `GOOGLE_CLIENT_*` | upload simulé             |

Clés **globales** → `.env`. Tokens **par compte** → BDD (écran d'édition profil).

## 12. DRY_RUN — le mode sûr par défaut

`DRY_RUN=true` (défaut) : la **découverte est réelle** (yt-dlp liste vraiment),
mais **download / rendu / upload sont simulés**. Aucune stat n'est inventée :
sans token, rien n'est enregistré. Passer à `false` quand les clés sont prêtes.

## 13. Conventions de code

- TypeScript strict partout. `lib/` = logique pure ; `worker/handlers/` = un
  fichier par job ; `app/` = dashboard (server components + server actions).
- Pas de SDK lourd : appels API via `fetch`. ffmpeg/yt-dlp via `lib/exec.ts`.
- Le client Prisma est un **singleton** partagé app + worker (`lib/db.ts`).
- Logs via `logger(scope)` (`lib/log.ts`).

## 14. Limites connues / vigilance

- **Déduplication** : niveaux 1 et 2 en place (cf. §6) ; pas d'empreinte audio.
- **Droits d'auteur** : re-uploader du contenu tiers est une zone grise CGU.
- Police de la bulle : chemin macOS par défaut (`CAPTION_FONT` pour surcharger).
- Endpoint **Kick** non officiel (peut casser).
- File de jobs SQLite : OK en local ; pour multi-worker à l'échelle → BullMQ/Redis
  (mêmes signatures, handlers inchangés).
- Quotas plateformes : TikTok ~brouillons, Instagram ~50/24h, YouTube ~6
  uploads/jour (quota 10k, 1600/upload).

## 15. Roadmap courte

1. Empreinte **audio** en complément du pHash visuel (dédup multi-angles).
2. Brancher Groq + Telegram en réel.
3. OAuth flows in-app (TikTok/Meta/Google) pour générer les tokens proprement.
4. Sélection « viralité » (scoring LLM/heuristique) pour prioriser les clips.
5. Webhook Telegram « j'ai publié » → bouton qui appelle l'API published.
