"use client";

import { useTransition } from "react";
import { approveClip, deleteClip, markPublished, retryClip } from "@/app/clip-actions";

export function ClipActions({ clipId, status }: { clipId: string; status: string }) {
  const [pending, start] = useTransition();

  function call(fn: (fd: FormData) => Promise<void>) {
    const fd = new FormData();
    fd.set("clipId", clipId);
    start(() => fn(fd));
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {status === "ready" && (
        <button onClick={() => call(approveClip)} disabled={pending} className="btn-success">
          ✅ Approuver → brouillons
        </button>
      )}
      {(status === "done" || status === "publishing") && (
        <button onClick={() => call(markPublished)} disabled={pending} className="btn-primary">
          📲 Marquer publié
        </button>
      )}
      {(status === "failed" || status === "duplicate") && (
        <button onClick={() => call(retryClip)} disabled={pending} className="btn-ghost">
          ↻ Relancer
        </button>
      )}
      <button
        onClick={() => {
          if (confirm("Supprimer ce clip et ses fichiers ?")) call(deleteClip);
        }}
        disabled={pending}
        className="btn-danger"
      >
        🗑 Supprimer
      </button>
      {pending && <span className="text-sm text-slate-500">…</span>}
    </div>
  );
}
