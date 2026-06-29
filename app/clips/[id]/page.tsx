import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { mediaUrl } from "@/lib/media";
import { compact } from "@/lib/format";
import { PlatformBadge, StatusBadge } from "@/components/ui";
import { ClipActions } from "@/components/ClipActions";

export const dynamic = "force-dynamic";

export default async function ClipDetailPage({ params }: { params: { id: string } }) {
  const clip = await prisma.clip.findUnique({
    where: { id: params.id },
    include: {
      profile: { select: { id: true, name: true } },
      source: { select: { type: true, label: true, handle: true } },
      publications: { include: { stats: { orderBy: { fetchedAt: "desc" }, take: 1 } } },
    },
  });
  if (!clip) notFound();

  const isLong = clip.kind === "compilation";
  const video = mediaUrl(clip.renderPath);
  const thumb = mediaUrl(clip.thumbnailPath);

  return (
    <div className="space-y-6">
      <Link href={`/profiles/${clip.profile.id}`} className="text-sm text-slate-500 hover:text-slate-300">
        ← {clip.profile.name}
      </Link>

      <div className="grid gap-6 md:grid-cols-2">
        {/* Lecteur */}
        <div>
          <div
            className={`mx-auto overflow-hidden rounded-xl border border-line bg-black ${
              isLong ? "aspect-video w-full" : "aspect-[9/16] max-w-[320px]"
            }`}
          >
            {video ? (
              <video src={video} poster={thumb ?? undefined} controls className="h-full w-full object-contain" />
            ) : thumb ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={thumb} alt="" className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-slate-600">
                Pas encore de rendu
              </div>
            )}
          </div>
          <div className="mt-2 text-center text-xs text-slate-500">
            {isLong ? "Compilation · 16:9 (vidéo YouTube)" : "Short · 9:16 (TikTok / Reels / Shorts)"}
            {clip.durationSec ? ` · ${Math.round(clip.durationSec)}s` : ""}
          </div>
        </div>

        {/* Infos + actions */}
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <StatusBadge status={clip.status} />
            {isLong && <span className="badge bg-slate-700 text-slate-300">compilation</span>}
            {clip.source && (
              <span className="badge bg-slate-800 text-slate-400">
                {clip.source.type} · {clip.source.label ?? clip.source.handle}
              </span>
            )}
          </div>

          <div>
            <div className="text-lg font-semibold text-white">{clip.title ?? clip.sourceTitle ?? "Sans titre"}</div>
            <p className="mt-1 text-sm text-slate-400">{clip.caption}</p>
            <p className="mt-1 text-xs text-slate-600">{clip.hashtags}</p>
          </div>

          <ClipActions clipId={clip.id} status={clip.status} />

          {clip.error && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/5 p-2 text-xs text-rose-300">
              {clip.error}
            </div>
          )}

          {/* Publications */}
          <div className="space-y-2">
            <div className="text-xs uppercase tracking-wide text-slate-500">Publications</div>
            {clip.publications.length === 0 ? (
              <div className="text-sm text-slate-500">Aucune (pas encore généré).</div>
            ) : (
              clip.publications.map((p) => {
                const s = p.stats[0];
                return (
                  <div key={p.id} className="flex items-center gap-2 text-sm">
                    <PlatformBadge platform={p.platform} />
                    <StatusBadge status={p.status} />
                    {p.postUrl && (
                      <a href={p.postUrl} target="_blank" className="text-sky-400 hover:text-sky-300" rel="noreferrer">
                        lien
                      </a>
                    )}
                    {s && (
                      <span className="text-slate-400">
                        {compact(s.views)} vues · {compact(s.likes)} likes
                      </span>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div className="flex gap-3 text-xs text-slate-600">
            <a href={clip.externalUrl} target="_blank" className="hover:text-slate-400" rel="noreferrer">
              source d'origine
            </a>
            {video && (
              <a href={video} download className="hover:text-slate-400">
                télécharger le rendu
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
