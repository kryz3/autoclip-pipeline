import Link from "next/link";
import { prisma } from "@/lib/db";
import { PlatformBadge, StatusBadge } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function ClipsPage() {
  const clips = await prisma.clip.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { profile: { select: { id: true, name: true } }, publications: true },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-white">Tous les clips</h1>
        <p className="text-sm text-slate-500">{clips.length} derniers clips, tous profils</p>
      </div>

      {clips.length === 0 ? (
        <div className="card text-sm text-slate-400">
          Aucun clip. Depuis la vue globale : « Lancer un scan » puis « Traiter la file ».
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-line">
          <table className="w-full text-sm">
            <thead className="bg-panel text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2">Titre</th>
                <th className="px-4 py-2">Profil</th>
                <th className="px-4 py-2">Statut</th>
                <th className="px-4 py-2">Plateformes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {clips.map((c) => (
                <tr key={c.id} className="hover:bg-panel/50">
                  <td className="max-w-xs truncate px-4 py-2">
                    <Link href={`/clips/${c.id}`} className="text-slate-200 hover:text-sky-300">
                      {c.title ?? c.sourceTitle ?? "Sans titre"}
                    </Link>
                  </td>
                  <td className="px-4 py-2">
                    <Link href={`/profiles/${c.profile.id}`} className="text-sky-400 hover:text-sky-300">
                      {c.profile.name}
                    </Link>
                  </td>
                  <td className="px-4 py-2">
                    <StatusBadge status={c.status} />
                  </td>
                  <td className="px-4 py-2">
                    <div className="flex gap-1">
                      {c.publications.map((p) => (
                        <PlatformBadge key={p.id} platform={p.platform} />
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
