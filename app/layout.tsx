import type { Metadata } from "next";
import "./globals.css";
import { prisma } from "@/lib/db";
import { config } from "@/lib/config";
import { Sidebar } from "@/components/Sidebar";

export const metadata: Metadata = {
  title: "Clip — Studio de clips automatisé",
  description: "Sources → découpe IA → brouillons TikTok/Instagram/YouTube → notif Telegram",
};

export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const profiles = await prisma.profile.findMany({
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, niche: true },
  });

  return (
    <html lang="fr">
      <body>
        <div className="flex h-screen overflow-hidden">
          <Sidebar profiles={profiles} dryRun={config.dryRun} />
          <main className="flex-1 overflow-y-auto">
            <div className="mx-auto max-w-5xl px-6 py-8">{children}</div>
          </main>
        </div>
      </body>
    </html>
  );
}
