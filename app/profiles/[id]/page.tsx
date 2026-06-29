import Link from "next/link";
import { notFound } from "next/navigation";
import { PlatformBadge, StatCard, StatusBadge, TotalsRow } from "@/components/ui";
import { compact } from "@/lib/format";
import { mediaUrl } from "@/lib/media";
import { getProfileDetail, getRecentComments } from "@/lib/queries";
import { CompileButton } from "@/components/ProfileControls";

export const dynamic = "force-dynamic";

export default async function ProfilePage({ params }: { params: { id: string } }) {
  const detail = await getProfileDetail(params.id);
  if (!detail) notFound();
  const comments = await getRecentComments(params.id);
  const { profile, nicheLabel, clips, byPlatform } = detail;

  return (
    <div className="space-y-8">
      <div>
        <Link href="/" className="text-sm text-slate-500 hover:text-slate-300">
          ← Vue globale
        </Link>
        <div className="mt-2 flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold text-white">{profile.name}</h1>
            <p className="text-sm text-slate-500">{nicheLabel}</p>
          </div>
          <div className="flex flex-col items-end gap-2 text-xs text-slate-500">
            <div className="flex items-center gap-2">
              {profile.makeCompilation && <CompileButton profileId={profile.id} />}
              <Link
                href={`/profiles/${profile.id}/edit`}
                className="rounded-lg border border-line px-3 py-1.5 text-sm text-sky-400 hover:bg-panel"
              >
                Éditer
              </Link>
            </div>
            <div>{profile.sources.length} sources · {profile.postsPerDay} posts/jour</div>
          </div>
        </div>
      </div>

      {/* Distinction des plateformes : TikTok / Instagram / YouTube */}
      <div className="grid gap-3 md:grid-cols-3">
        {([
          ["tiktok", "#25f4ee"],
          ["instagram", "#e1306c"],
          ["youtube", "#ff4d4d"],
        ] as const).map(([p, color]) => (
          <div key={p} className="card border-l-2" style={{ borderLeftColor: color }}>
            <div className="mb-2 flex items-center justify-between">
              <PlatformBadge platform={p} />
              <span className="stat-num">{compact(byPlatform[p].views)}</span>
            </div>
            <TotalsRow totals={byPlatform[p]} />
          </div>
        ))}
      </div>

      {/* Sources */}
      <div>
        <h2 className="mb-3 text-lg font-semibold text-white">Sources</h2>
        <div className="flex flex-wrap gap-2">
          {profile.sources.map((s) => (
            <span key={s.id} className="badge bg-slate-800 text-slate-300">
              {s.type} · {s.label ?? s.handle}
            </span>
          ))}
        </div>
      </div>

      {/* Vidéos publiées / clips avec stats */}
      <div>
        <h2 className="mb-3 text-lg font-semibold text-white">Clips & publications</h2>
        {clips.length === 0 ? (
          <div className="card text-sm text-slate-400">
            Aucun clip pour l’instant. Lance un scan puis « Traiter la file » depuis la vue globale.
          </div>
        ) : (
          <div className="space-y-2">
            {clips.map((clip) => {
              const thumb = mediaUrl(clip.thumbnailPath);
              const isLong = clip.kind === "compilation";
              return (
              <div key={clip.id} className="card">
                <div className="flex items-start gap-4">
                  {/* Miniature cliquable */}
                  <Link
                    href={`/clips/${clip.id}`}
                    className={`relative shrink-0 overflow-hidden rounded-lg border border-line bg-black ${
                      isLong ? "aspect-video w-28" : "aspect-[9/16] w-16"
                    }`}
                  >
                    {thumb ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={thumb} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full items-center justify-center text-[10px] text-slate-600">
                        {clip.status}
                      </div>
                    )}
                  </Link>
                  <div className="min-w-0 flex-1">
                    <Link href={`/clips/${clip.id}`} className="block truncate font-medium text-white hover:text-sky-300">
                      {clip.title ?? clip.sourceTitle ?? "Sans titre"}
                    </Link>
                    <div className="truncate text-xs text-slate-500">{clip.caption}</div>
                    <div className="mt-1 text-xs text-slate-600">{clip.hashtags}</div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <StatusBadge status={clip.status} />
                    {isLong && <span className="badge bg-slate-700 text-slate-300">compil</span>}
                    {clip.durationSec && (
                      <span className="text-xs text-slate-500">{Math.round(clip.durationSec)}s</span>
                    )}
                  </div>
                </div>
                {clip.publications.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-4 border-t border-line pt-3">
                    {clip.publications.map((pub) => {
                      const s = pub.stats[0];
                      return (
                        <div key={pub.id} className="flex items-center gap-2 text-xs">
                          <PlatformBadge platform={pub.platform} />
                          <StatusBadge status={pub.status} />
                          {s && (
                            <span className="text-slate-400">
                              {compact(s.views)} vues · {compact(s.likes)} likes · {compact(s.comments)} comm.
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Derniers commentaires */}
      <div>
        <h2 className="mb-3 text-lg font-semibold text-white">Derniers commentaires</h2>
        {comments.length === 0 ? (
          <div className="card text-sm text-slate-400">Pas encore de commentaires collectés.</div>
        ) : (
          <div className="space-y-2">
            {comments.map((c) => (
              <div key={c.id} className="card flex items-start justify-between gap-3 py-3">
                <div className="min-w-0">
                  <div className="text-sm text-slate-200">{c.text}</div>
                  <div className="text-xs text-slate-500">
                    @{c.author} · {c.publication.clip?.title ?? "clip"}
                  </div>
                </div>
                <PlatformBadge platform={c.publication.platform} />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
