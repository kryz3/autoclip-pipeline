// GET /api/oauth/:provider/callback?code=...&state=profileId
// Échange le code, sauvegarde les tokens sur le profil, revient à l'édition.
import { NextResponse } from "next/server";
import { getProvider, redirectUri } from "@/lib/oauth";
import { logger } from "@/lib/log";

export const dynamic = "force-dynamic";
const log = logger("oauth:callback");

export async function GET(req: Request, { params }: { params: { provider: string } }) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const profileId = url.searchParams.get("state");
  const oauthErr = url.searchParams.get("error");
  const provider = getProvider(params.provider);

  if (!provider || !profileId) {
    return NextResponse.redirect(new URL("/settings?error=oauth", req.url));
  }
  const back = (q: string) => NextResponse.redirect(new URL(`/profiles/${profileId}/edit?${q}`, req.url));

  if (oauthErr || !code) {
    return back(`oauth_error=${oauthErr ?? "no_code"}`);
  }
  try {
    const label = await provider.connect(profileId, code, redirectUri(provider.key));
    return back(`connected=${encodeURIComponent(`${provider.label}: ${label}`)}`);
  } catch (err) {
    log.error(`Connexion ${provider.key} échouée`, err);
    return back(`oauth_error=${provider.key}_failed`);
  }
}
