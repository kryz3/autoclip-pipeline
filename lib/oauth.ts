// OAuth in-app pour connecter un compte par profil (YouTube/TikTok/Instagram).
// Chaque provider sait : s'il est configuré, construire l'URL d'autorisation,
// échanger le code contre des tokens, et sauvegarder sur le profil.
import "server-only";
import { config, has } from "./config";
import { prisma } from "./db";
import { logger } from "./log";

const log = logger("oauth");

export type ProviderKey = "google" | "tiktok" | "meta";

export interface Provider {
  key: ProviderKey;
  label: string;
  configured: () => boolean;
  authUrl: (redirectUri: string, state: string) => string;
  // Échange + sauvegarde ; retourne un libellé du compte connecté.
  connect: (profileId: string, code: string, redirectUri: string) => Promise<string>;
}

export function redirectUri(provider: ProviderKey): string {
  return `${config.appUrl}/api/oauth/${provider}/callback`;
}

// ─── Google / YouTube ───────────────────────────────────────────────────────
const google: Provider = {
  key: "google",
  label: "YouTube",
  configured: () => has.google(),
  authUrl: (redirect, state) =>
    "https://accounts.google.com/o/oauth2/v2/auth?" +
    new URLSearchParams({
      client_id: config.google.clientId,
      redirect_uri: redirect,
      response_type: "code",
      access_type: "offline",
      prompt: "consent",
      include_granted_scopes: "true",
      state,
      scope: [
        "https://www.googleapis.com/auth/youtube.upload",
        "https://www.googleapis.com/auth/youtube.readonly",
      ].join(" "),
    }),
  connect: async (profileId, code, redirect) => {
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: config.google.clientId,
        client_secret: config.google.clientSecret,
        redirect_uri: redirect,
        grant_type: "authorization_code",
      }),
    });
    const tok = (await res.json()) as any;
    if (!tok.access_token) throw new Error(`token: ${JSON.stringify(tok)}`);

    const chRes = await fetch(
      "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true",
      { headers: { Authorization: `Bearer ${tok.access_token}` } },
    );
    const ch = (await chRes.json()) as any;
    const channel = ch.items?.[0];

    await prisma.profile.update({
      where: { id: profileId },
      data: {
        ytAccessToken: tok.access_token,
        ytRefreshToken: tok.refresh_token ?? undefined,
        ytChannelId: channel?.id ?? null,
      },
    });
    return channel?.snippet?.title ?? "chaîne YouTube";
  },
};

// ─── TikTok ─────────────────────────────────────────────────────────────────
const tiktok: Provider = {
  key: "tiktok",
  label: "TikTok",
  configured: () => has.tiktok(),
  authUrl: (redirect, state) =>
    "https://www.tiktok.com/v2/auth/authorize/?" +
    new URLSearchParams({
      client_key: config.tiktok.clientKey,
      redirect_uri: redirect,
      response_type: "code",
      scope: "user.info.basic,video.upload,video.publish",
      state,
    }),
  connect: async (profileId, code, redirect) => {
    const res = await fetch("https://open.tiktokapis.com/v2/oauth/token/", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_key: config.tiktok.clientKey,
        client_secret: config.tiktok.clientSecret,
        code,
        grant_type: "authorization_code",
        redirect_uri: redirect,
      }),
    });
    const tok = (await res.json()) as any;
    if (!tok.access_token) throw new Error(`token: ${JSON.stringify(tok)}`);
    await prisma.profile.update({
      where: { id: profileId },
      data: {
        ttAccessToken: tok.access_token,
        ttRefreshToken: tok.refresh_token ?? undefined,
        ttOpenId: tok.open_id ?? undefined,
      },
    });
    return "compte TikTok";
  },
};

// ─── Meta / Instagram ───────────────────────────────────────────────────────
const meta: Provider = {
  key: "meta",
  label: "Instagram",
  configured: () => has.meta(),
  authUrl: (redirect, state) =>
    "https://www.facebook.com/v21.0/dialog/oauth?" +
    new URLSearchParams({
      client_id: config.meta.appId,
      redirect_uri: redirect,
      response_type: "code",
      state,
      scope: "instagram_basic,instagram_content_publish,pages_show_list,business_management",
    }),
  connect: async (profileId, code, redirect) => {
    // 1) Token court.
    const tRes = await fetch(
      "https://graph.facebook.com/v21.0/oauth/access_token?" +
        new URLSearchParams({
          client_id: config.meta.appId,
          client_secret: config.meta.appSecret,
          redirect_uri: redirect,
          code,
        }),
    );
    const short = (await tRes.json()) as any;
    if (!short.access_token) throw new Error(`token: ${JSON.stringify(short)}`);

    // 2) Token longue durée.
    const lRes = await fetch(
      "https://graph.facebook.com/v21.0/oauth/access_token?" +
        new URLSearchParams({
          grant_type: "fb_exchange_token",
          client_id: config.meta.appId,
          client_secret: config.meta.appSecret,
          fb_exchange_token: short.access_token,
        }),
    );
    const long = (await lRes.json()) as any;
    const token = long.access_token ?? short.access_token;

    // 3) Résout le compte Instagram Business lié à une Page.
    const pRes = await fetch(
      `https://graph.facebook.com/v21.0/me/accounts?fields=instagram_business_account,name&access_token=${token}`,
    );
    const pages = (await pRes.json()) as any;
    const igId = pages.data?.find((p: any) => p.instagram_business_account)?.instagram_business_account?.id;

    await prisma.profile.update({
      where: { id: profileId },
      data: { igAccessToken: token, igUserId: igId ?? null },
    });
    if (!igId) log.warn(`Aucun compte IG Business lié trouvé pour ${profileId}`);
    return igId ? "compte Instagram" : "Meta connecté (aucun IG Business lié)";
  },
};

const PROVIDERS: Record<ProviderKey, Provider> = { google, tiktok, meta };

export function getProvider(key: string): Provider | null {
  return (PROVIDERS as Record<string, Provider>)[key] ?? null;
}
