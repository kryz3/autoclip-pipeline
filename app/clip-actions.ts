"use server";

import fs from "node:fs/promises";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { enqueue } from "@/lib/queue";
import { abs } from "@/lib/storage";
import { approveAndPublish } from "@/worker/handlers/approve";

function clipId(fd: FormData): string {
  return String(fd.get("clipId") ?? "");
}

function revalidateClip(profileId: string, id: string) {
  revalidatePath(`/profiles/${profileId}`);
  revalidatePath(`/clips/${id}`);
  revalidatePath("/clips");
  revalidatePath("/");
}

/** Approuve un clip "ready" → génère les brouillons IMMÉDIATEMENT (inline). */
export async function approveClip(fd: FormData) {
  const id = clipId(fd);
  const clip = await prisma.clip.findUnique({ where: { id } });
  if (!clip || clip.status !== "ready") return;
  // Upload immédiat (clip ou compilation, quota géré), pas besoin du worker.
  await approveAndPublish(id);
  revalidateClip(clip.profileId, id);
}

/** Marque tous les posts du clip comme publiés (quand TU as posté). */
export async function markPublished(fd: FormData) {
  const id = clipId(fd);
  const clip = await prisma.clip.findUnique({ where: { id } });
  if (!clip) return;
  await prisma.publication.updateMany({
    where: { clipId: id },
    data: { status: "published", mode: "published", publishedAt: new Date() },
  });
  const pubs = await prisma.publication.findMany({ where: { clipId: id } });
  for (const p of pubs) {
    await enqueue(
      "collect-stats",
      { publicationId: p.id },
      { runAt: new Date(Date.now() + 5 * 60_000), dedupeKey: `stats:${p.id}` },
    );
  }
  revalidateClip(clip.profileId, id);
}

/** Supprime un clip et ses fichiers. */
export async function deleteClip(fd: FormData) {
  const id = clipId(fd);
  const clip = await prisma.clip.findUnique({ where: { id } });
  if (!clip) return;
  for (const p of [clip.renderPath, clip.thumbnailPath, clip.sourcePath]) {
    if (p) await fs.rm(abs(p), { force: true }).catch(() => {});
  }
  await prisma.clip.delete({ where: { id } });
  revalidatePath(`/profiles/${clip.profileId}`);
  revalidatePath("/clips");
  redirect(`/profiles/${clip.profileId}`);
}

/** Relance un clip échoué depuis le téléchargement. */
export async function retryClip(fd: FormData) {
  const id = clipId(fd);
  const clip = await prisma.clip.findUnique({ where: { id } });
  if (!clip) return;
  await prisma.clip.update({ where: { id }, data: { status: "discovered", error: null } });
  await enqueue("ingest", { clipId: id }, { dedupeKey: `ingest:${id}` });
  revalidateClip(clip.profileId, id);
}
