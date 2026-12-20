# autoclip-pipeline — automated short-form clip factory

autoclip-pipeline ("Clip") turns long videos from **YouTube, Twitch and Kick** into ready-to-post clips. It finds the best
moments (Whisper transcription + an LLM, cuts aligned on sentence boundaries), renders them as **9:16
Shorts/Reels** or **16:9 compilations over 10 minutes**, writes titles and captions that stick to what is
actually said, and prepares **drafts** on **YouTube, TikTok and Instagram**. A human approves every clip
(from the dashboard or Telegram) and publishes: nothing goes public automatically.

*Version française : [README.fr.md](README.fr.md). Product rules and design choices (French):
[MANTRA.md](MANTRA.md).*

## Pipeline

```mermaid
flowchart LR
  S[Sources<br/>YouTube · Twitch · Kick] --> D[discover]
  D --> I[ingest<br/>yt-dlp]
  I --> G[segment<br/>Whisper + LLM,<br/>sentence-aligned cuts]
  G --> T[title<br/>LLM, grounded<br/>in the transcript]
  T --> R[render<br/>ffmpeg 9:16 / 16:9]
  R --> A{approve<br/>dashboard or Telegram}
  A --> P[publish<br/>YouTube · TikTok · Instagram<br/>as drafts]
  P --> X[stats]
```

Each step is a job in the database; the worker picks jobs up, so a click in the dashboard simply
enqueues work.

## What it does

- **Grounded in the content**: Whisper transcription (through Groq) means titles are written from what is
  said, not guessed from the video title.
- **Several clips per video**, cut on sentence boundaries.
- **Two formats**: Short 9:16 (blurred background + caption bubble) and 16:9 compilation over 10 minutes.
- **Deduplication** of content: perceptual fingerprint plus time overlap.
- **Dashboard**: gallery and player, a "to approve" queue, actions, OAuth connections per profile.
- **Telegram approval**: Approve / Reject buttons, a ping when a clip is ready and when it is uploaded.
- **YouTube quota** handled (about 6 uploads a day).
- **Graceful degradation**: every integration is optional; without a key, the step falls back to a
  heuristic, a simulated upload or a logged notification.

## Stack

Next.js 14 (App Router, server actions) and Tailwind for the dashboard · TypeScript worker run with `tsx`
· Prisma on SQLite · ffmpeg, yt-dlp and ImageMagick for media · Groq (LLM + Whisper) or Gemini · YouTube,
TikTok and Meta APIs through OAuth · Telegram bot · Docker Compose for a VPS.

```
app/          dashboard (Next.js): clips, profiles, settings, OAuth callbacks, media routes
components/   UI components
lib/
  sources/    YouTube, Twitch, Kick discovery
  llm/        provider, transcription, segmentation, titles
  video/      download, fingerprint, render, captions, compilations
  publishers/ YouTube, TikTok, Instagram
  notify/     Telegram
  queue.ts, scheduler.ts, quota.ts, dedup.ts
worker/       job loop, one handler per pipeline step, Telegram listener
prisma/       schema and seeds
scripts/      one-command start, YouTube connection, demos
```

## Run locally (Mac)

Requirements: Node 20, **ffmpeg**, **yt-dlp**, **ImageMagick** (`brew install ffmpeg yt-dlp imagemagick`).

```bash
npm install
cp .env.example .env       # fill in keys as you go
npm run db:push            # creates the SQLite database
npm run db:seed            # profiles
npm run db:seed:sources    # (optional) real, checked sources
npm run start:mac          # dashboard + worker + keep-awake → http://localhost:3000
```

Or separately: `npm run dev` (dashboard) and `npm run worker` (engine).

## Deploy (Docker)

```bash
cp .env.example .env        # fill in, with APP_URL="https://your-domain"
docker compose up -d --build
```

This starts the dashboard and the worker, with the database and media in volumes. A public URL is needed
for the OAuth redirect URIs and for Instagram uploads (the API requires a public video URL).

## Integrations (all on free tiers)

| Component | Key(s) | Without a key |
|---|---|---|
| LLM + Whisper | `GROQ_API_KEY` | heuristic fallback |
| Twitch | `TWITCH_CLIENT_ID/SECRET` | scan skipped |
| Telegram | `TELEGRAM_BOT_TOKEN` + chat id per profile | notification logged |
| YouTube | `GOOGLE_CLIENT_ID/SECRET` + OAuth per profile | simulated upload |
| TikTok | `TIKTOK_CLIENT_KEY/SECRET` + OAuth per profile | simulated draft |
| Instagram | `META_APP_ID/SECRET` + OAuth per profile (+ VPS) | handed over to Telegram |

## Limits

- YouTube quota: about 6 uploads a day; the YouTube token in test mode expires after about 7 days.
- Instagram auto-upload needs a public URL (VPS).
- Copyright: re-uploading third-party content is a grey area under the platforms' terms. Only use sources you
  have the rights to.
