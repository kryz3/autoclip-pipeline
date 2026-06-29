"use client";

import { useState, useTransition } from "react";
import { processQueue, triggerScan } from "@/app/actions";

export function Controls() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string>("");

  function run(fn: () => Promise<{ scheduled?: number; processed?: number }>, label: string) {
    start(async () => {
      const r = await fn();
      const n = r.scheduled ?? r.processed ?? 0;
      setMsg(`${label} : ${n}`);
    });
  }

  return (
    <div className="flex items-center gap-2">
      <button onClick={() => run(triggerScan, "Sources planifiées")} disabled={pending} className="btn-primary">
        🔍 Lancer un scan
      </button>
      <button onClick={() => run(() => processQueue(50), "Jobs traités")} disabled={pending} className="btn-ghost">
        ⚙️ Traiter la file
      </button>
      {pending && <span className="text-sm text-slate-500">…</span>}
      {msg && !pending && <span className="text-sm text-emerald-400">{msg}</span>}
    </div>
  );
}
