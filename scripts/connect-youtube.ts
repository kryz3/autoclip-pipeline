// Connecte une chaîne YouTube à un profil (OAuth "Application de bureau",
// flux loopback). Récupère access + refresh token et l'enregistre en BDD.
//
// Usage : npm run connect:youtube <profileId>
//   ex : npm run connect:youtube seed-cs
import { loadEnv } from "../lib/loadEnv";
loadEnv();

import http from "node:http";
import { spawn } from "node:child_process";
import { config } from "../lib/config";
import { prisma } from "../lib/db";

const PORT = 4567;
const REDIRECT = `http://localhost:${PORT}`;
const SCOPES = [
  "https://www.googleapis.com/auth/youtube.upload",
  "https://www.googleapis.com/auth/youtube.readonly",
].join(" ");

async function main() {
  const profileId = process.argv[2];
  if (!profileId) {
    console.error("Usage: npm run connect:youtube <profileId>");
    process.exit(1);
  }
  if (!config.google.clientId || !config.google.clientSecret) {
    console.error("GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET manquants dans .env");
    process.exit(1);
  }
  const profile = await prisma.profile.findUnique({ where: { id: profileId } });
  if (!profile) {
    console.error(`Profil introuvable: ${profileId}`);
    process.exit(1);
  }

  const authUrl =
    "https://accounts.google.com/o/oauth2/v2/auth?" +
    new URLSearchParams({
      client_id: config.google.clientId,
      redirect_uri: REDIRECT,
      response_type: "code",
      scope: SCOPES,
      access_type: "offline",
      prompt: "consent",
    });

  console.log(`\n🔗 Profil « ${profile.name} » — ouvre cette URL et autorise :\n`);
  console.log(authUrl + "\n");
  // Tentative d'ouverture automatique (macOS).
  spawn("open", [authUrl]).on("error", () => {});

  const code = await waitForCode();
  console.log("✔ Code reçu, échange contre les tokens…");

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: config.google.clientId,
      client_secret: config.google.clientSecret,
      redirect_uri: REDIRECT,
      grant_type: "authorization_code",
    }),
  });
  const tok = (await tokenRes.json()) as any;
  if (!tok.access_token) {
    console.error("Échec token:", JSON.stringify(tok));
    process.exit(1);
  }

  // Récupère l'identité de la chaîne.
  const chRes = await fetch(
    "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true",
    { headers: { Authorization: `Bearer ${tok.access_token}` } },
  );
  const ch = (await chRes.json()) as any;
  const channel = ch.items?.[0];
  const channelId = channel?.id ?? null;
  const channelTitle = channel?.snippet?.title ?? "(inconnu)";

  await prisma.profile.update({
    where: { id: profileId },
    data: {
      ytAccessToken: tok.access_token,
      ytRefreshToken: tok.refresh_token ?? profile.ytRefreshToken,
      ytChannelId: channelId,
    },
  });

  console.log(`\n✅ Chaîne « ${channelTitle} » connectée au profil « ${profile.name} »`);
  console.log(`   refresh_token ${tok.refresh_token ? "obtenu" : "absent (déjà autorisé ?)"}`);
  process.exit(0);
}

function waitForCode(): Promise<string> {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url ?? "", REDIRECT);
      const code = url.searchParams.get("code");
      const err = url.searchParams.get("error");
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      if (code) {
        res.end("<h2>✅ Connecté ! Tu peux fermer cet onglet et revenir au terminal.</h2>");
        server.close();
        resolve(code);
      } else {
        res.end(`<h2>❌ Erreur OAuth: ${err ?? "code manquant"}</h2>`);
        server.close();
        reject(new Error(err ?? "code manquant"));
      }
    });
    server.listen(PORT, () => console.log(`(en écoute sur ${REDIRECT} …)`));
  });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
