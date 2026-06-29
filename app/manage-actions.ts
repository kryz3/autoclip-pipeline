"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { defaultLanguage } from "@/lib/enums";

// Helpers d'extraction FormData.
function str(fd: FormData, k: string): string | null {
  const v = fd.get(k);
  return typeof v === "string" && v.trim() ? v.trim() : null;
}
function bool(fd: FormData, k: string): boolean {
  return fd.get(k) === "on" || fd.get(k) === "true";
}
function int(fd: FormData, k: string, def: number): number {
  const n = Number.parseInt(String(fd.get(k) ?? ""), 10);
  return Number.isFinite(n) ? n : def;
}

// ─── Profils ────────────────────────────────────────────────────────────────
export async function createProfile(fd: FormData) {
  const niche = str(fd, "niche") ?? "yt-popular";
  const p = await prisma.profile.create({
    data: {
      name: str(fd, "name") ?? "Nouveau profil",
      niche,
      language: defaultLanguage(niche), // langue naturelle de la niche
      description: str(fd, "description"),
    },
  });
  revalidatePath("/settings");
  redirect(`/profiles/${p.id}/edit`);
}

export async function updateProfile(fd: FormData) {
  const id = str(fd, "id");
  if (!id) return;

  // Style de bulle (position + taille) sérialisé.
  const captionStyleJson = JSON.stringify({
    position: str(fd, "captionPosition") ?? "bottom",
    fontSize: int(fd, "captionFontSize", 56),
  });

  // Champs toujours mis à jour.
  const data: Record<string, unknown> = {
    name: str(fd, "name") ?? "Profil",
    niche: str(fd, "niche") ?? "yt-popular",
    language: str(fd, "language") ?? "fr",
    description: str(fd, "description"),
    active: bool(fd, "active"),
    postsPerDay: int(fd, "postsPerDay", 3),
    publishTiktok: bool(fd, "publishTiktok"),
    publishInstagram: bool(fd, "publishInstagram"),
    publishYoutube: bool(fd, "publishYoutube"),
    makeCompilation: bool(fd, "makeCompilation"),
    autoPublish: bool(fd, "autoPublish"),
    telegramChatId: str(fd, "telegramChatId"),
    igUserId: str(fd, "igUserId"),
    ttOpenId: str(fd, "ttOpenId"),
    ytChannelId: str(fd, "ytChannelId"),
    captionStyleJson,
  };

  // Secrets : mis à jour seulement si renseignés (laisser vide = conserver).
  const ig = str(fd, "igAccessToken");
  const tt = str(fd, "ttAccessToken");
  const yt = str(fd, "ytAccessToken");
  const ytr = str(fd, "ytRefreshToken");
  if (ig) data.igAccessToken = ig;
  if (tt) data.ttAccessToken = tt;
  if (yt) data.ytAccessToken = yt;
  if (ytr) data.ytRefreshToken = ytr;

  await prisma.profile.update({ where: { id }, data });
  revalidatePath(`/profiles/${id}`);
  revalidatePath(`/profiles/${id}/edit`);
  revalidatePath("/settings");
  redirect(`/profiles/${id}/edit?saved=1`);
}

export async function deleteProfile(fd: FormData) {
  const id = str(fd, "id");
  if (!id) return;
  await prisma.profile.delete({ where: { id } });
  revalidatePath("/settings");
  redirect("/settings");
}

// ─── Sources ──────────────────────────────────────────────────────────────
export async function createSource(fd: FormData) {
  const profileId = str(fd, "profileId");
  const type = str(fd, "type");
  const handle = str(fd, "handle");
  if (!profileId || !type || !handle) return;

  // Filtres optionnels -> configJson.
  const config: Record<string, number> = {};
  const minViews = int(fd, "minViews", 0);
  const minDuration = int(fd, "minDuration", 0);
  const maxDuration = int(fd, "maxDuration", 0);
  const limit = int(fd, "limit", 0);
  if (minViews) config.minViews = minViews;
  if (minDuration) config.minDuration = minDuration;
  if (maxDuration) config.maxDuration = maxDuration;
  if (limit) config.limit = limit;

  await prisma.source.create({
    data: {
      profileId,
      type,
      handle,
      label: str(fd, "label"),
      configJson: Object.keys(config).length ? JSON.stringify(config) : null,
    },
  });
  revalidatePath(`/profiles/${profileId}/edit`);
}

export async function toggleSource(fd: FormData) {
  const id = str(fd, "id");
  const profileId = str(fd, "profileId");
  if (!id) return;
  const src = await prisma.source.findUnique({ where: { id } });
  if (src) await prisma.source.update({ where: { id }, data: { active: !src.active } });
  if (profileId) revalidatePath(`/profiles/${profileId}/edit`);
}

export async function deleteSource(fd: FormData) {
  const id = str(fd, "id");
  const profileId = str(fd, "profileId");
  if (!id) return;
  await prisma.source.delete({ where: { id } });
  if (profileId) revalidatePath(`/profiles/${profileId}/edit`);
}
