// Source Twitch : API Helix "Clips" (gratuite, OAuth client-credentials).
// handle = login du streamer (ex: "gotaga") ou broadcaster_id.

import { config, has } from "../config";
import { logger } from "../log";
import type { DiscoveredItem, ScanContext } from "./types";

const log = logger("src:twitch");
let cachedToken: { token: string; expiresAt: number } | null = null;

async function appToken(): Promise<string> {
  const now = Date.now();
  if (cachedToken && cachedToken.expiresAt > now + 60_000) return cachedToken.token;

  const params = new URLSearchParams({
    client_id: config.twitch.clientId,
    client_secret: config.twitch.clientSecret,
    grant_type: "client_credentials",
  });
  const res = await fetch(`https://id.twitch.tv/oauth2/token?${params}`, { method: "POST" });
  if (!res.ok) throw new Error(`Twitch token ${res.status}: ${await res.text()}`);
  const data = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = { token: data.access_token, expiresAt: now + data.expires_in * 1000 };
  return data.access_token;
}

async function helix(path: string, params: Record<string, string>): Promise<any> {
  const token = await appToken();
  const url = `https://api.twitch.tv/helix/${path}?${new URLSearchParams(params)}`;
  const res = await fetch(url, {
    headers: { "Client-Id": config.twitch.clientId, Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`Twitch ${path} ${res.status}: ${await res.text()}`);
  return res.json();
}

async function resolveBroadcasterId(handle: string): Promise<string | null> {
  if (/^\d+$/.test(handle)) return handle; // déjà un id
  const data = await helix("users", { login: handle.toLowerCase() });
  return data.data?.[0]?.id ?? null;
}

export async function scanTwitch(ctx: ScanContext): Promise<DiscoveredItem[]> {
  if (!has.twitch()) {
    log.warn("Twitch non configuré (TWITCH_CLIENT_ID/SECRET) → scan ignoré");
    return [];
  }
  const broadcasterId = await resolveBroadcasterId(ctx.handle);
  if (!broadcasterId) {
    log.warn(`Streamer introuvable: ${ctx.handle}`);
    return [];
  }

  const params: Record<string, string> = {
    broadcaster_id: broadcasterId,
    first: String(ctx.limit ?? 10),
  };
  if (ctx.since) params.started_at = ctx.since.toISOString();

  const data = await helix("clips", params);
  const items: DiscoveredItem[] = (data.data ?? []).map((c: any) => ({
    sourceType: "twitch" as const,
    externalId: c.id,
    externalUrl: c.url, // yt-dlp gère les URLs de clips Twitch
    title: c.title ?? "Clip Twitch",
    durationSec: c.duration,
    isAlreadyShort: true, // un clip Twitch est déjà court
    publishedAt: c.created_at ? new Date(c.created_at) : undefined,
    viewCount: c.view_count,
  }));

  log.info(`${items.length} clips trouvés pour ${ctx.handle}`);
  return items;
}
