import Link from "next/link";
import { prisma } from "@/lib/db";
import { has } from "@/lib/config";
import { NICHES } from "@/lib/enums";
import { createProfile } from "@/app/manage-actions";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const profiles = await prisma.profile.findMany({
    orderBy: { createdAt: "asc" },
    include: { _count: { select: { sources: true, clips: true } } },
  });

  const integrations: [string, boolean, string][] = [
    ["LLM (Groq/Gemini)", has.llm(), "titres & segmentation IA"],
    ["Twitch", has.twitch(), "scan des clips"],
    ["Telegram", has.telegram(), "notifs brouillons"],
    ["TikTok", has.tiktok(), "upload inbox"],
    ["Instagram/Meta", has.meta(), "Reels"],
    ["YouTube/Google", has.google(), "Shorts & compilations"],
  ];

  return (
    <div className="space-y-8">
      <h1 className="text-xl font-semibold text-white">Réglages</h1>

      {/* État des intégrations globales (.env) */}
      <section>
        <h2 className="mb-3 text-lg font-semibold text-white">Intégrations (clés .env)</h2>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
          {integrations.map(([name, ok, sub]) => (
            <div key={name} className="card flex items-center justify-between py-3">
              <div>
                <div className="text-sm text-slate-200">{name}</div>
                <div className="text-xs text-slate-500">{sub}</div>
              </div>
              <span
                className="badge"
                style={{
                  color: ok ? "#22c55e" : "#94a3b8",
                  backgroundColor: ok ? "rgba(34,197,94,0.12)" : "rgba(148,163,184,0.12)",
                }}
              >
                {ok ? "OK" : "absent"}
              </span>
            </div>
          ))}
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Les clés globales sont dans <code className="text-slate-300">.env</code>. Les tokens par
          compte (TikTok/Insta/YouTube) se règlent dans chaque profil.
        </p>
      </section>

      {/* Profils */}
      <section>
        <h2 className="mb-3 text-lg font-semibold text-white">Profils</h2>
        <div className="space-y-2">
          {profiles.map((p) => (
            <div key={p.id} className="card flex items-center justify-between">
              <div>
                <div className="font-medium text-white">{p.name}</div>
                <div className="text-xs text-slate-500">
                  {NICHES.find((n) => n.key === p.niche)?.label ?? p.niche} · {p._count.sources} sources ·{" "}
                  {p._count.clips} clips
                </div>
              </div>
              <div className="flex items-center gap-3 text-sm">
                {!p.active && <span className="badge bg-slate-700 text-slate-300">inactif</span>}
                <Link href={`/profiles/${p.id}`} className="text-slate-400 hover:text-slate-200">
                  Voir
                </Link>
                <Link href={`/profiles/${p.id}/edit`} className="text-sky-400 hover:text-sky-300">
                  Éditer
                </Link>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Nouveau profil */}
      <section>
        <h2 className="mb-3 text-lg font-semibold text-white">Nouveau profil</h2>
        <form action={createProfile} className="card grid gap-3 md:grid-cols-3">
          <input
            name="name"
            placeholder="Nom du profil"
            required
            className="rounded-lg border border-line bg-ink px-3 py-2 text-sm text-white"
          />
          <select
            name="niche"
            className="rounded-lg border border-line bg-ink px-3 py-2 text-sm text-white"
          >
            {NICHES.map((n) => (
              <option key={n.key} value={n.key}>
                {n.label}
              </option>
            ))}
          </select>
          <button className="rounded-lg bg-sky-600 px-3 py-2 text-sm font-medium text-white hover:bg-sky-500">
            Créer
          </button>
        </form>
      </section>
    </div>
  );
}
