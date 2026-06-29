import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { LANGUAGES, NICHES, SOURCE_TYPES } from "@/lib/enums";
import { has } from "@/lib/config";
import {
  createSource,
  deleteProfile,
  deleteSource,
  toggleSource,
  updateProfile,
} from "@/app/manage-actions";

export const dynamic = "force-dynamic";

const inputCls = "rounded-lg border border-line bg-ink px-3 py-2 text-sm text-white w-full";
const labelCls = "text-xs uppercase tracking-wide text-slate-500";

export default async function EditProfilePage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { saved?: string; connected?: string; oauth_error?: string };
}) {
  const profile = await prisma.profile.findUnique({
    where: { id: params.id },
    include: { sources: { orderBy: { createdAt: "asc" } } },
  });
  if (!profile) notFound();

  const style = safeStyle(profile.captionStyleJson);

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <Link href={`/profiles/${profile.id}`} className="text-sm text-slate-500 hover:text-slate-300">
            ← {profile.name}
          </Link>
          <h1 className="mt-1 text-xl font-semibold text-white">Éditer le profil</h1>
        </div>
        {searchParams.saved && <span className="badge bg-emerald-500/15 text-emerald-400">Enregistré ✓</span>}
      </div>

      {searchParams.connected && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-300">
          ✅ Connecté — {decodeURIComponent(searchParams.connected)}
        </div>
      )}
      {searchParams.oauth_error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-300">
          ❌ Connexion échouée ({searchParams.oauth_error}). Vérifie les clés API et l'app dev.
        </div>
      )}

      {/* Connexions OAuth par profil */}
      <section className="card space-y-3">
        <h2 className="font-semibold text-white">Connexions des comptes</h2>
        <p className="text-xs text-slate-500">
          Connecte chaque plateforme en un clic (OAuth). Plus besoin de coller les tokens.
        </p>
        <div className="grid gap-2 md:grid-cols-3">
          <ConnectRow
            provider="google"
            label="YouTube"
            color="#ff4d4d"
            connected={!!profile.ytAccessToken}
            detail={profile.ytChannelId ?? undefined}
            configured={has.google()}
            profileId={profile.id}
          />
          <ConnectRow
            provider="tiktok"
            label="TikTok"
            color="#25f4ee"
            connected={!!profile.ttAccessToken}
            configured={has.tiktok()}
            profileId={profile.id}
          />
          <ConnectRow
            provider="meta"
            label="Instagram"
            color="#e1306c"
            connected={!!profile.igAccessToken}
            detail={profile.igUserId ?? undefined}
            configured={has.meta()}
            profileId={profile.id}
          />
        </div>
      </section>

      <form action={updateProfile} className="space-y-6">
        <input type="hidden" name="id" value={profile.id} />

        {/* Infos générales */}
        <section className="card space-y-4">
          <h2 className="font-semibold text-white">Général</h2>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className={labelCls}>Nom</label>
              <input name="name" defaultValue={profile.name} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Niche</label>
              <select name="niche" defaultValue={profile.niche} className={inputCls}>
                {NICHES.map((n) => (
                  <option key={n.key} value={n.key}>
                    {n.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Langue des textes générés</label>
              <select name="language" defaultValue={profile.language} className={inputCls}>
                {LANGUAGES.map((l) => (
                  <option key={l.key} value={l.key}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2">
              <label className={labelCls}>Description</label>
              <input name="description" defaultValue={profile.description ?? ""} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Posts / jour visés</label>
              <input
                type="number"
                name="postsPerDay"
                defaultValue={profile.postsPerDay}
                className={inputCls}
              />
            </div>
            <label className="flex items-center gap-2 self-end text-sm text-slate-300">
              <input type="checkbox" name="active" defaultChecked={profile.active} /> Profil actif
            </label>
          </div>
        </section>

        {/* Destinations */}
        <section className="card space-y-3">
          <h2 className="font-semibold text-white">Destinations</h2>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            <Toggle name="publishTiktok" label="TikTok (brouillon)" checked={profile.publishTiktok} />
            <Toggle name="publishInstagram" label="Instagram (Reel)" checked={profile.publishInstagram} />
            <Toggle name="publishYoutube" label="YouTube Shorts" checked={profile.publishYoutube} />
            <Toggle name="makeCompilation" label="Compilation YouTube (>10 min)" checked={profile.makeCompilation} />
          </div>
          <label className="flex items-center gap-2 rounded-lg border border-line bg-ink px-3 py-2 text-sm text-slate-300">
            <input type="checkbox" name="autoPublish" defaultChecked={profile.autoPublish} />
            Publication automatique (sinon les clips attendent ton approbation dans le dashboard)
          </label>
        </section>

        {/* Style de la bulle caption */}
        <section className="card space-y-4">
          <h2 className="font-semibold text-white">Bulle caption</h2>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className={labelCls}>Position</label>
              <select name="captionPosition" defaultValue={style.position} className={inputCls}>
                <option value="bottom">Bas</option>
                <option value="center">Centre</option>
                <option value="top">Haut</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Taille police</label>
              <input type="number" name="captionFontSize" defaultValue={style.fontSize} className={inputCls} />
            </div>
          </div>
        </section>

        {/* Credentials par plateforme (avancé : la connexion se fait via les
            boutons « Connecter » ci-dessus ; ici = collage manuel en secours). */}
        <details className="card">
          <summary className="cursor-pointer text-sm font-medium text-slate-300">
            Avancé — coller les tokens manuellement
          </summary>
          <p className="mt-3 text-xs text-slate-500">
            Normalement inutile (utilise les boutons « Connecter »). Laisse un champ secret vide
            pour conserver la valeur actuelle.
          </p>
          <div className="mt-4 space-y-4">
          <CredGroup color="#25f4ee" title="TikTok">
            <Field name="ttOpenId" label="open_id" defaultValue={profile.ttOpenId} />
            <Field name="ttAccessToken" label="access token" secret hasValue={!!profile.ttAccessToken} />
          </CredGroup>

          <CredGroup color="#e1306c" title="Instagram">
            <Field name="igUserId" label="IG user id (Business)" defaultValue={profile.igUserId} />
            <Field name="igAccessToken" label="access token" secret hasValue={!!profile.igAccessToken} />
          </CredGroup>

          <CredGroup color="#ff0000" title="YouTube">
            <Field name="ytChannelId" label="channel id" defaultValue={profile.ytChannelId} />
            <Field name="ytAccessToken" label="access token" secret hasValue={!!profile.ytAccessToken} />
            <Field name="ytRefreshToken" label="refresh token" secret hasValue={!!profile.ytRefreshToken} />
          </CredGroup>

          <CredGroup color="#229ed9" title="Telegram">
            <Field name="telegramChatId" label="chat id (notifs)" defaultValue={profile.telegramChatId} />
          </CredGroup>
          </div>
        </details>

        <div className="flex items-center gap-3">
          <button className="btn-primary px-5">
            Enregistrer
          </button>
        </div>
      </form>

      {/* Sources */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-white">Sources extraites</h2>
        {profile.sources.length === 0 ? (
          <div className="card text-sm text-slate-400">Aucune source. Ajoute un compte ci-dessous.</div>
        ) : (
          <div className="space-y-2">
            {profile.sources.map((s) => (
              <div key={s.id} className="card flex items-center justify-between py-3">
                <div>
                  <div className="text-sm text-slate-200">
                    <span className="badge mr-2 bg-slate-800 text-slate-300">{s.type}</span>
                    {s.label ?? s.handle}{" "}
                    <span className="text-slate-500">({s.handle})</span>
                  </div>
                  {s.configJson && <div className="text-xs text-slate-600">filtres: {s.configJson}</div>}
                </div>
                <div className="flex items-center gap-2">
                  <form action={toggleSource}>
                    <input type="hidden" name="id" value={s.id} />
                    <input type="hidden" name="profileId" value={profile.id} />
                    <button className="badge bg-slate-700 text-slate-200">
                      {s.active ? "actif" : "inactif"}
                    </button>
                  </form>
                  <form action={deleteSource}>
                    <input type="hidden" name="id" value={s.id} />
                    <input type="hidden" name="profileId" value={profile.id} />
                    <button className="text-xs text-rose-400 hover:text-rose-300">supprimer</button>
                  </form>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Ajout d'une source */}
        <form action={createSource} className="card grid gap-3 md:grid-cols-2">
          <input type="hidden" name="profileId" value={profile.id} />
          <div>
            <label className={labelCls}>Plateforme</label>
            <select name="type" className={inputCls}>
              {SOURCE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>Compte / handle</label>
            <input name="handle" placeholder="@chaine, login streamer, playlist…" className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Libellé (optionnel)</label>
            <input name="label" className={inputCls} />
          </div>
          <div className="grid grid-cols-4 gap-2">
            <NumField name="minViews" label="vues min" />
            <NumField name="minDuration" label="durée min" />
            <NumField name="maxDuration" label="durée max" />
            <NumField name="limit" label="max/scan" />
          </div>
          <div className="md:col-span-2">
            <button className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-500">
              Ajouter la source
            </button>
          </div>
        </form>
      </section>

      {/* Suppression */}
      <section className="card border-rose-500/30">
        <form action={deleteProfile} className="flex items-center justify-between">
          <div>
            <div className="text-sm font-medium text-rose-300">Supprimer ce profil</div>
            <div className="text-xs text-slate-500">Supprime aussi ses sources, clips et stats.</div>
          </div>
          <input type="hidden" name="id" value={profile.id} />
          <button className="rounded-lg border border-rose-500/40 px-3 py-2 text-sm text-rose-300 hover:bg-rose-500/10">
            Supprimer
          </button>
        </form>
      </section>
    </div>
  );
}

function ConnectRow({
  provider,
  label,
  color,
  connected,
  detail,
  configured,
  profileId,
}: {
  provider: string;
  label: string;
  color: string;
  connected: boolean;
  detail?: string;
  configured: boolean;
  profileId: string;
}) {
  return (
    <div className="rounded-lg border border-line bg-ink p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-sm font-medium" style={{ color }}>
          {label}
        </span>
        <span
          className="badge"
          style={{
            color: connected ? "#22c55e" : "#94a3b8",
            backgroundColor: connected ? "rgba(34,197,94,0.12)" : "rgba(148,163,184,0.12)",
          }}
        >
          {connected ? "connecté" : "non connecté"}
        </span>
      </div>
      {detail && <div className="mb-2 truncate text-[10px] text-slate-600">{detail}</div>}
      {configured ? (
        <a
          href={`/api/oauth/${provider}/start?profileId=${profileId}`}
          className="inline-block rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500"
        >
          {connected ? "Reconnecter" : "Connecter"}
        </a>
      ) : (
        <span className="text-[10px] text-amber-400">clés API manquantes (.env)</span>
      )}
    </div>
  );
}

function Toggle({ name, label, checked }: { name: string; label: string; checked: boolean }) {
  return (
    <label className="flex items-center gap-2 rounded-lg border border-line bg-ink px-3 py-2 text-sm text-slate-300">
      <input type="checkbox" name={name} defaultChecked={checked} /> {label}
    </label>
  );
}

function CredGroup({
  title,
  color,
  children,
}: {
  title: string;
  color: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border-l-2 pl-3" style={{ borderLeftColor: color }}>
      <div className="mb-2 text-sm font-medium text-slate-200">{title}</div>
      <div className="grid gap-3 md:grid-cols-3">{children}</div>
    </div>
  );
}

function Field({
  name,
  label,
  defaultValue,
  secret,
  hasValue,
}: {
  name: string;
  label: string;
  defaultValue?: string | null;
  secret?: boolean;
  hasValue?: boolean;
}) {
  return (
    <div>
      <label className={labelCls}>{label}</label>
      <input
        name={name}
        type={secret ? "password" : "text"}
        defaultValue={secret ? "" : defaultValue ?? ""}
        placeholder={secret && hasValue ? "•••• (défini)" : ""}
        className={inputCls}
      />
    </div>
  );
}

function NumField({ name, label }: { name: string; label: string }) {
  return (
    <div>
      <label className="text-[10px] uppercase text-slate-500">{label}</label>
      <input type="number" name={name} className={`${inputCls} px-2`} />
    </div>
  );
}

function safeStyle(json: string | null): { position: string; fontSize: number } {
  if (json) {
    try {
      const s = JSON.parse(json);
      return { position: s.position ?? "bottom", fontSize: s.fontSize ?? 56 };
    } catch {
      /* ignore */
    }
  }
  return { position: "bottom", fontSize: 56 };
}
