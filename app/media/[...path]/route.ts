// Sert les fichiers générés (miniatures, rendus) depuis STORAGE_DIR au
// navigateur. Limité aux sous-dossiers thumbnails/ et renders/ (anti-traversal).
// Supporte les requêtes Range (lecture + seek vidéo). Fichiers locaux petits →
// lecture en Buffer (fiable avec les Route Handlers Next).
import fs from "node:fs/promises";
import path from "node:path";
import { config } from "@/lib/config";

export const dynamic = "force-dynamic";

const ALLOWED = new Set(["thumbnails", "renders"]);
const TYPES: Record<string, string> = {
  ".mp4": "video/mp4",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
};

export async function GET(req: Request, { params }: { params: { path: string[] } }) {
  const segments = (params.path ?? []).map((s) => decodeURIComponent(s));
  if (segments.length < 2 || !ALLOWED.has(segments[0])) {
    return new Response("Not found", { status: 404 });
  }

  const abs = path.resolve(config.storageDir, segments.join("/"));
  if (!abs.startsWith(path.resolve(config.storageDir) + path.sep)) {
    return new Response("Forbidden", { status: 403 });
  }

  let buf: Buffer;
  try {
    buf = await fs.readFile(abs);
  } catch {
    return new Response("Not found", { status: 404 });
  }

  const type = TYPES[path.extname(abs).toLowerCase()] ?? "application/octet-stream";
  const range = req.headers.get("range");

  if (range) {
    const m = /bytes=(\d*)-(\d*)/.exec(range);
    const start = m && m[1] ? Number.parseInt(m[1], 10) : 0;
    const end = m && m[2] ? Number.parseInt(m[2], 10) : buf.length - 1;
    const slice = buf.subarray(start, end + 1);
    return new Response(new Blob([new Uint8Array(slice)]), {
      status: 206,
      headers: {
        "Content-Type": type,
        "Content-Length": String(slice.length),
        "Content-Range": `bytes ${start}-${end}/${buf.length}`,
        "Accept-Ranges": "bytes",
        "Cache-Control": "no-store",
      },
    });
  }

  return new Response(new Blob([new Uint8Array(buf)]), {
    status: 200,
    headers: {
      "Content-Type": type,
      "Content-Length": String(buf.length),
      "Accept-Ranges": "bytes",
      "Cache-Control": "no-store",
    },
  });
}
