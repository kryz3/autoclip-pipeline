// GET /api/oauth/:provider/start?profileId=...  → redirige vers l'autorisation.
import { NextResponse } from "next/server";
import { getProvider, redirectUri } from "@/lib/oauth";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: { provider: string } }) {
  const url = new URL(req.url);
  const profileId = url.searchParams.get("profileId");
  const provider = getProvider(params.provider);

  if (!provider || !profileId) {
    return NextResponse.redirect(new URL("/settings?error=oauth", req.url));
  }
  if (!provider.configured()) {
    // Clés API absentes → on renvoie vers l'édition avec un message.
    return NextResponse.redirect(
      new URL(`/profiles/${profileId}/edit?oauth_error=${provider.key}_not_configured`, req.url),
    );
  }
  const auth = provider.authUrl(redirectUri(provider.key), profileId);
  return NextResponse.redirect(auth);
}
