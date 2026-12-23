import type { Sql } from "./base.ts";
import { endpointValide, type Cible } from "./alertes.ts";
import { REGIONS, SECTEURS, type Preferences, type Region, type Secteur } from "./types.ts";

const APPAREILS_MAX = 200;
export class ErreurSaisie extends Error {}

export function lirePreferences(brut: unknown): Preferences {
  const p = brut as Preferences | null;
  const choix = (v: unknown, permis: readonly string[]) => Array.isArray(v) && v.every((x) => permis.includes(x));
  if (!p || !choix(p.secteurs, SECTEURS) || !choix(p.regions, REGIONS) || typeof p.distance !== "boolean" || typeof p.silenceNuit !== "boolean")
    throw new ErreurSaisie("Préférences invalides.");
  return { secteurs: [...new Set(p.secteurs)], regions: [...new Set(p.regions)], distance: p.distance, silenceNuit: p.silenceNuit };
}

export function lireAbonnement(brut: unknown): Cible {
  const a = brut as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null;
  const cle = (v: unknown, octets: number): v is string => typeof v === "string" && /^[\w-]+={0,2}$/.test(v) && Buffer.from(v, "base64url").length === octets;
  if (!endpointValide(a?.endpoint) || !cle(a?.keys?.p256dh, 65) || !cle(a?.keys?.auth, 16)) throw new ErreurSaisie("Abonnement invalide.");
  return { endpoint: a.endpoint, p256dh: a.keys.p256dh, auth: a.keys.auth };
}

type LignePrefs = { id: string; secteurs: Secteur[]; regions: Region[]; distance: boolean; silence_nuit: boolean };
const versPrefs = (l: LignePrefs) => ({ id: l.id, preferences: { secteurs: l.secteurs, regions: l.regions, distance: l.distance, silenceNuit: l.silence_nuit } });

/** Inscrit l'appareil, ou le retrouve avec ses préférences déjà choisies. */
export async function inscrire(sql: Sql, c: Cible, nom: string, ancien?: string) {
  if (ancien && ancien !== c.endpoint) {
    // Le navigateur a changé d'adresse d'alerte : on déplace l'appareil au lieu d'en créer un second.
    await sql`update appareils set endpoint = ${c.endpoint} where endpoint = ${ancien} and not exists (select 1 from appareils where endpoint = ${c.endpoint})`;
  }
  const [ligne] = await sql<LignePrefs[]>`
    insert into appareils (endpoint, p256dh, auth, nom)
    select ${c.endpoint}, ${c.p256dh}, ${c.auth}, ${nom.slice(0, 80)}
    where (select count(*) from appareils) < ${APPAREILS_MAX} or exists (select 1 from appareils where endpoint = ${c.endpoint})
    on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth, nom = excluded.nom
    returning id, secteurs, regions, distance, silence_nuit`;
  if (!ligne) throw new ErreurSaisie("Nombre maximal d'appareils atteint.");
  return versPrefs(ligne);
}

export async function changerPreferences(sql: Sql, id: string, p: Preferences) {
  const [ligne] = await sql<LignePrefs[]>`
    update appareils set secteurs = array(select jsonb_array_elements_text(${sql.json(p.secteurs)})),
      regions = array(select jsonb_array_elements_text(${sql.json(p.regions)})), distance = ${p.distance}, silence_nuit = ${p.silenceNuit}
    where id = ${id} returning id, secteurs, regions, distance, silence_nuit`;
  return ligne ? versPrefs(ligne) : null;
}

export const retirer = (sql: Sql, id: string) => sql`delete from appareils where id = ${id}`;

/** Réserve un essai : un seul par appareil toutes les 10 secondes. */
export async function reserverEssai(sql: Sql, id: string): Promise<Cible | "trop-tot" | null> {
  const [c] = await sql<Cible[]>`update appareils set dernier_essai_le = now() where id = ${id}
    and (dernier_essai_le is null or dernier_essai_le < now() - interval '10 seconds') returning endpoint, p256dh, auth`;
  if (c) return c;
  const [existe] = await sql`select 1 from appareils where id = ${id}`;
  return existe ? "trop-tot" : null;
}
