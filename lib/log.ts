// Logger minimal et lisible (préfixe + horodatage court).
type Level = "info" | "warn" | "error" | "debug";

function emit(level: Level, scope: string, msg: string, extra?: unknown) {
  const t = new Date().toISOString().slice(11, 19);
  const tag = `[${t}] ${level.toUpperCase().padEnd(5)} ${scope}`;
  const line = `${tag} — ${msg}`;
  if (level === "error") console.error(line, extra ?? "");
  else if (level === "warn") console.warn(line, extra ?? "");
  else console.log(line, extra ?? "");
}

export function logger(scope: string) {
  return {
    info: (m: string, e?: unknown) => emit("info", scope, m, e),
    warn: (m: string, e?: unknown) => emit("warn", scope, m, e),
    error: (m: string, e?: unknown) => emit("error", scope, m, e),
    debug: (m: string, e?: unknown) => {
      if (process.env.DEBUG) emit("debug", scope, m, e);
    },
  };
}
