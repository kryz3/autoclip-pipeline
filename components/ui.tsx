import Link from "next/link";
import { compact } from "@/lib/format";
import type { Totals } from "@/lib/queries";

export function StatCard({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="card">
      <div className="text-xs uppercase tracking-wide text-slate-500">{label}</div>
      <div className="stat-num mt-1">{typeof value === "number" ? compact(value) : value}</div>
      {sub && <div className="mt-1 text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

const PLATFORM_META: Record<string, { label: string; color: string; bg: string }> = {
  tiktok: { label: "TikTok", color: "#25f4ee", bg: "rgba(37,244,238,0.12)" },
  instagram: { label: "Instagram", color: "#e1306c", bg: "rgba(225,48,108,0.12)" },
  youtube: { label: "YouTube", color: "#ff4d4d", bg: "rgba(255,77,77,0.12)" },
};

export function PlatformBadge({ platform }: { platform: string }) {
  const m = PLATFORM_META[platform] ?? { label: platform, color: "#94a3b8", bg: "rgba(148,163,184,0.12)" };
  return (
    <span className="badge" style={{ color: m.color, backgroundColor: m.bg }}>
      {m.label}
    </span>
  );
}

const STATUS_COLORS: Record<string, string> = {
  done: "rgba(34,197,94,0.15)",
  ready: "rgba(34,197,94,0.15)",
  failed: "rgba(239,68,68,0.15)",
  publishing: "rgba(234,179,8,0.15)",
  duplicate: "rgba(168,85,247,0.18)", // violet : écarté comme doublon
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <span className="badge text-slate-300" style={{ backgroundColor: STATUS_COLORS[status] ?? "rgba(148,163,184,0.12)" }}>
      {status}
    </span>
  );
}

export function TotalsRow({ totals }: { totals: Totals }) {
  const items: [string, number][] = [
    ["Vues", totals.views],
    ["Likes", totals.likes],
    ["Comm.", totals.comments],
    ["Partages", totals.shares],
    ["Saves", totals.saves],
  ];
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-400">
      {items.map(([k, v]) => (
        <span key={k}>
          <span className="font-medium text-slate-200">{compact(v)}</span> {k}
        </span>
      ))}
    </div>
  );
}

export function ProfileLink({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <Link href={`/profiles/${id}`} className="text-sky-400 hover:text-sky-300">
      {children}
    </Link>
  );
}
