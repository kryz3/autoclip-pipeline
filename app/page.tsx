import Link from "next/link";
import { Controls } from "@/components/Controls";
import { PlatformBadge, StatCard, TotalsRow } from "@/components/ui";
import { getGlobalOverview, getProfileCards, getReadyClips } from "@/lib/queries";
import { compact } from "@/lib/format";
import { mediaUrl } from "@/lib/media";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [overview, profiles, ready] = await Promise.all([
    getGlobalOverview(),
    getProfileCards(),
    getReadyClips(),
  ]);

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-white">Vue globale</h1>
          <p className="text-sm text-slate-500">Tous profils · TikTok · Instagram · YouTube</p>
        </div>
        <Controls />
      </header>

      {/* Synthèse */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Vues totales" value={overview.totals.views} sub="dernier snapshot" />
        <StatCard label="Likes" value={overview.totals.likes} />
        <StatCard label="Commentaires" value={overview.totals.comments} />
        <StatCard label="Portée" value={overview.totals.reach} />
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Profils" value={overview.profileCount} />
        <StatCard label="Clips générés" value={overview.clipCount} />
        <StatCard label="Brouillons en attente" value={overview.pendingDrafts} sub="à valider" />
        <StatCard label="Publiés" value={overview.publishedCount} />
      </div>

      {/* À valider */}
      {ready.length > 0 && (
        <section>
          <h2 className="mb-3 section-title">À valider ({ready.length})</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {ready.map((c) => {
              const thumb = mediaUrl(c.thumbnailPath);
              const isLong = c.kind === "compilation";
              return (
                <Link key={c.id} href={`/clips/${c.id}`} className="group block">
                  <div
                    className={`overflow-hidden rounded-lg border border-line bg-black ${
                      isLong ? "aspect-video" : "aspect-[9/16]"
                    }`}
                  >
                    {thumb ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={thumb} alt="" className="h-full w-full object-cover transition group-hover:opacity-80" />
                    ) : (
                      <div className="flex h-full items-center justify-center text-[10px] text-slate-600">ready</div>
                    )}
                  </div>
                  <div className="mt-1 truncate text-xs text-slate-300">{c.title ?? c.sourceTitle}</div>
                  <div className="truncate text-[10px] text-slate-600">{c.profile.name}</div>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* Par plateforme */}
      <section>
        <h2 className="mb-3 section-title">Par plateforme</h2>
        <div className="grid gap-3 md:grid-cols-3">
          {(["tiktok", "instagram", "youtube"] as const).map((p) => (
            <div key={p} className="card">
              <div className="mb-2 flex items-center gap-2">
                <PlatformBadge platform={p} />
                <span className="text-sm text-slate-400">{compact(overview.byPlatform[p].views)} vues</span>
              </div>
              <TotalsRow totals={overview.byPlatform[p]} />
            </div>
          ))}
        </div>
      </section>

      {/* Profils */}
      <section>
        <h2 className="mb-3 section-title">Profils</h2>
        {profiles.length === 0 ? (
          <div className="card text-sm text-slate-400">
            Aucun profil.{" "}
            <Link href="/settings" className="text-indigo-400 hover:text-indigo-300">
              Crée ton premier profil →
            </Link>
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {profiles.map((p) => (
              <Link key={p.id} href={`/profiles/${p.id}`} className="card card-hover block">
                <div className="flex items-center justify-between">
                  <div className="font-medium text-white">{p.name}</div>
                  {!p.active && <span className="badge bg-slate-700 text-slate-300">inactif</span>}
                </div>
                <div className="mb-3 text-xs text-slate-500">{p.nicheLabel}</div>
                <TotalsRow totals={p.totals} />
                <div className="mt-3 flex gap-4 text-xs text-slate-500">
                  <span>{p.clipCount} clips</span>
                  <span className="text-amber-400/80">{p.draftCount} à valider</span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
