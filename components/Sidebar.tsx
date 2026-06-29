"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

interface ProfileLink {
  id: string;
  name: string;
  niche: string;
}

const NICHE_DOT: Record<string, string> = {
  "yt-popular": "#f59e0b",
  "gaming-cs": "#22d3ee",
  gaming: "#a78bfa",
  "clav-maxxing": "#ec4899",
  "perso-entrepreneuriat": "#34d399",
};

export function Sidebar({
  profiles,
  dryRun,
}: {
  profiles: ProfileLink[];
  dryRun: boolean;
}) {
  const path = usePathname();
  const is = (href: string, exact = false) =>
    exact ? path === href : path === href || path.startsWith(href + "/");

  return (
    <aside className="flex h-full w-60 shrink-0 flex-col border-r border-line bg-panel/40 p-4">
      <Link href="/" className="mb-6 flex items-center gap-2 px-1">
        <span className="text-xl">🎬</span>
        <span className="text-lg font-semibold text-white">Clip</span>
        <span className="text-xs text-slate-600">studio</span>
      </Link>

      <nav className="space-y-1">
        <Link href="/" className={`nav-link ${is("/", true) ? "nav-link-active" : ""}`}>
          <span>📊</span> Vue globale
        </Link>
        <Link href="/clips" className={`nav-link ${is("/clips") ? "nav-link-active" : ""}`}>
          <span>🎞️</span> Tous les clips
        </Link>
        <Link href="/settings" className={`nav-link ${is("/settings") ? "nav-link-active" : ""}`}>
          <span>⚙️</span> Réglages
        </Link>
      </nav>

      <div className="mt-6 mb-2 px-3 section-title">Profils</div>
      <div className="flex-1 space-y-0.5 overflow-y-auto">
        {profiles.map((p) => (
          <Link
            key={p.id}
            href={`/profiles/${p.id}`}
            className={`nav-link ${is(`/profiles/${p.id}`) ? "nav-link-active" : ""}`}
          >
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: NICHE_DOT[p.niche] ?? "#64748b" }}
            />
            <span className="truncate">{p.name}</span>
          </Link>
        ))}
        {profiles.length === 0 && (
          <Link href="/settings" className="nav-link">
            + Créer un profil
          </Link>
        )}
      </div>

      {/* Statut mode */}
      <div className="mt-4 rounded-lg border border-line bg-ink/60 p-3 text-xs">
        <div className="flex items-center gap-2">
          <span
            className="h-2 w-2 rounded-full"
            style={{ backgroundColor: dryRun ? "#f59e0b" : "#22c55e" }}
          />
          <span className="font-medium text-slate-300">
            {dryRun ? "Mode simulation" : "Mode réel"}
          </span>
        </div>
        <p className="mt-1.5 leading-snug text-slate-600">
          Production des clips via le worker&nbsp;:
          <code className="mt-1 block text-slate-500">npm run worker</code>
        </p>
      </div>
    </aside>
  );
}
