import { sendNotification, WebPushError } from "web-push";
import type { Sql } from "./base.ts";

export type Message = { titre: string; texte: string; url: string; tag: string };
export type Cible = { endpoint: string; p256dh: string; auth: string };
export type Envoyer = (cible: Cible, message: Message) => Promise<void>;

export const ESSAIS_MAX = 8;
/** Au-delà, un seul résumé remplace les alertes séparées. */
const GROUPER_A_PARTIR_DE = 4;

const HOTES = [/^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/, /\.push\.apple\.com$/];

/** Le serveur appelle cette adresse : on n'accepte que les services d'alerte des navigateurs. */
export function endpointValide(adresse: unknown): adresse is string {
  if (typeof adresse !== "string" || adresse.length > 2000) return false;
  try {
    const { protocol, hostname, port, username } = new URL(adresse);
    return protocol === "https:" && !port && !username && HOTES.some((h) => h.test(hostname));
  } catch {
    return false;
  }
}

export const envoyerParNavigateur: Envoyer = async ({ endpoint, p256dh, auth }, message) => {
  const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey, VAPID_SUBJECT: subject } = process.env;
  if (!publicKey || !privateKey || !subject) throw new Error("Clés VAPID absentes de la configuration.");
  await sendNotification({ endpoint, keys: { p256dh, auth } }, JSON.stringify(message), {
    vapidDetails: { subject, publicKey, privateKey }, TTL: 24 * 3600, urgency: "high", timeout: 10_000,
  });
};

const codeDe = (e: unknown) => (e instanceof WebPushError ? e.statusCode : (e as { statusCode?: number })?.statusCode);
/** 404 et 410 : l'application a été désinstallée ou les alertes coupées dans le navigateur. */
export const appareilDisparu = (e: unknown) => [404, 410].includes(codeDe(e) ?? 0);

export function estLaNuit(quand: Date) {
  const heure = Number(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", hour: "2-digit", hourCycle: "h23" }).format(quand));
  return heure >= 22 || heure < 7;
}

type Ligne = Cible & { appareil_id: string; offre_id: string; essais: number; titre: string; lieu: string; emploi: string | null; studio: string };

export function composer(offres: Pick<Ligne, "offre_id" | "titre" | "lieu" | "emploi" | "studio">[]): Message {
  if (offres.length === 1) {
    const o = offres[0];
    return { titre: `${o.studio} recrute`, texte: [o.titre, [o.lieu, o.emploi].filter(Boolean).join(", ")].filter(Boolean).join("\n"), url: `/?offre=${o.offre_id}`, tag: o.offre_id };
  }
  const studios = [...new Set(offres.map((o) => o.studio))];
  return { titre: `${offres.length} nouvelles offres en animation 3D`, texte: studios.slice(0, 4).join(", ") + (studios.length > 4 ? "…" : ""), url: "/", tag: `resume-${offres[0].offre_id}` };
}

/** Envoie ce qui est dû. Un échec est réessayé au passage suivant du robot, de plus en plus espacé. */
export async function envoyerAttente(sql: Sql, envoyer: Envoyer = envoyerParNavigateur, maintenant = new Date()) {
  // Chaque ligne est réservée 10 minutes : si le serveur s'arrête en plein envoi, elle repart ensuite.
  const lignes = await sql<Ligne[]>`
    with dues as (
      select e.offre_id, e.appareil_id from envois e join appareils a on a.id = e.appareil_id
      where e.etat = 'attente' and e.prochain_essai_le <= ${maintenant.toISOString()}::timestamptz and not (a.silence_nuit and ${estLaNuit(maintenant)})
      order by e.prochain_essai_le limit 500 for update of e skip locked
    ), prises as (
      update envois e set essais = essais + 1, prochain_essai_le = ${maintenant.toISOString()}::timestamptz + interval '10 minutes'
      from dues where e.offre_id = dues.offre_id and e.appareil_id = dues.appareil_id returning e.offre_id, e.appareil_id, e.essais
    )
    select p.*, a.endpoint, a.p256dh, a.auth, o.titre, o.lieu, o.emploi, s.nom as studio
    from prises p join appareils a on a.id = p.appareil_id join offres o on o.id = p.offre_id join studios s on s.id = o.studio_id
    order by p.appareil_id, o.publiee_le nulls last`;

  const parAppareil = new Map<string, Ligne[]>();
  for (const l of lignes) parAppareil.set(l.appareil_id, [...(parAppareil.get(l.appareil_id) ?? []), l]);
  const lots = [...parAppareil.values()].flatMap((ls) => (ls.length >= GROUPER_A_PARTIR_DE ? [ls] : ls.map((l) => [l])));

  const bilan = { envoyees: 0, aReessayer: 0, abandonnees: 0 };
  const traiter = async (lot: Ligne[]) => {
    const { appareil_id, essais } = lot[0];
    const offres = sql.json(lot.map((l) => l.offre_id));
    try {
      await envoyer(lot[0], composer(lot));
      await sql`update envois set etat = 'envoye', envoye_le = now(), erreur = null where appareil_id = ${appareil_id} and offre_id::text in (select jsonb_array_elements_text(${offres}))`;
      bilan.envoyees += lot.length;
    } catch (e) {
      if (appareilDisparu(e)) {
        await sql`delete from appareils where id = ${appareil_id}`;
        bilan.abandonnees += lot.length;
        return;
      }
      const fini = essais >= ESSAIS_MAX;
      const minutes = Math.min(4 * 2 ** (essais - 1), 240); // 4, 8, 16… : le robot passe toutes les 5 minutes
      await sql`update envois set etat = ${fini ? "abandonne" : "attente"}, erreur = ${`${codeDe(e) ?? ""} ${(e as Error).message}`.trim().slice(0, 200)},
        prochain_essai_le = ${new Date(maintenant.getTime() + minutes * 60_000).toISOString()}::timestamptz
        where appareil_id = ${appareil_id} and offre_id::text in (select jsonb_array_elements_text(${offres}))`;
      bilan[fini ? "abandonnees" : "aReessayer"] += lot.length;
    }
  };
  const file = [...lots];
  await Promise.all(Array.from({ length: 10 }, async () => { for (let lot; (lot = file.shift()); ) await traiter(lot); }));
  return bilan;
}
