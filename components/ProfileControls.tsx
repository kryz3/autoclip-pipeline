"use client";

import { useState, useTransition } from "react";
import { triggerCompile } from "@/app/actions";

export function CompileButton({ profileId }: { profileId: string }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState("");
  return (
    <div className="flex items-center gap-2">
      <button
        onClick={() => start(async () => { await triggerCompile(profileId); setMsg("Compilation en file (worker)"); })}
        disabled={pending}
        className="btn-ghost btn-sm"
      >
        🎬 Générer la compilation
      </button>
      {msg && !pending && <span className="text-xs text-emerald-400">{msg}</span>}
    </div>
  );
}
