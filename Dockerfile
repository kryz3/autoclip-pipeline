# Image Clip : Node 20 + ffmpeg + yt-dlp + ImageMagick + polices.
FROM node:20-bookworm-slim

# Outils système nécessaires au pipeline vidéo.
RUN apt-get update && apt-get install -y --no-install-recommends \
      ffmpeg \
      imagemagick \
      python3 \
      fonts-dejavu-core \
      fonts-liberation \
      ca-certificates \
      curl \
 && curl -L https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o /usr/local/bin/yt-dlp \
 && chmod a+rx /usr/local/bin/yt-dlp \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Dépendances (cache séparé du code).
COPY package.json package-lock.json ./
RUN npm ci

# Code + génération Prisma + build Next.
COPY . .
RUN npx prisma generate && npm run build

ENV NODE_ENV=production
# Police de la bulle caption sur Linux (override possible via CAPTION_FONT).
ENV CAPTION_FONT=/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf

EXPOSE 3000
CMD ["npm", "run", "start"]
