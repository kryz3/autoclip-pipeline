// POST /api/publications/:id/published
// Marque une publication comme publiée (déclenché quand TU postes le brouillon).
// Pratique à appeler depuis le bot Telegram (bouton "j'ai publié").
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { enqueue } from "@/lib/queue";

export async function POST(_req: Request, { params }: { params: { id: string } }) {
  const pub = await prisma.publication.findUnique({ where: { id: params.id } });
  if (!pub) return NextResponse.json({ error: "not found" }, { status: 404 });

  const updated = await prisma.publication.update({
    where: { id: params.id },
    data: { status: "published", mode: "published", publishedAt: new Date() },
  });

  // Lance une collecte de stats rapprochée maintenant que c'est en ligne.
  await enqueue(
    "collect-stats",
    { publicationId: updated.id },
    { runAt: new Date(Date.now() + 5 * 60_000), dedupeKey: `stats:${updated.id}` },
  );

  return NextResponse.json({ ok: true, publication: updated });
}
