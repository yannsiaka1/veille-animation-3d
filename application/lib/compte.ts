import { createHash, randomBytes, randomInt } from "node:crypto";
import { ErreurSaisie } from "./appareils.ts";
import type { Sql } from "./base.ts";
import { nouveauVerificateur, type Courrier } from "./courriel.ts";
import { PALETTES, type Palette } from "./palettes.ts";
import type { AppareilConnecte, Compte, Preferences, ReglagesCompte } from "./types.ts";

export const ESSAIS_CODE = 5;
const empreinte = (jeton: string) => createHash("sha256").update(jeton).digest("hex");

export function lireCourriel(brut: unknown) {
  const c = typeof brut === "string" ? brut.trim().toLowerCase() : "";
  if (c.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c)) throw new ErreurSaisie("Vérifie ton courriel : il doit ressembler à toi@exemple.ca.");
  return c;
}
export function lirePalette(brut: unknown): Palette {
  const p = PALETTES.find((x) => x.id === brut);
  if (!p) throw new ErreurSaisie("Couleurs inconnues.");
  return p.id;
}

/** Première étape : envoie le lien et garde de quoi le vérifier. */
export async function demanderLien(sql: Sql, courrier: Courrier, courriel: string, site: string) {
  await sql`delete from connexions where cree_le < now() - interval '1 hour'`;
  const verificateur = nouveauVerificateur();
  const [{ id }] = await sql<{ id: string }[]>`insert into connexions (courriel, verificateur) values (${courriel}, ${verificateur}) returning id`;
  try { await courrier.envoyerLien(courriel, `${site}/connexion?d=${id}`, verificateur); }
  catch (e) { await sql`delete from connexions where id = ${id}`; throw e; }
  return id;
}

/** Deuxième étape, depuis le courriel : l'adresse est prouvée, on donne le code. Recharger la page redonne le même. */
export async function ouvrirLien(sql: Sql, courrier: Courrier, id: string, jeton: string): Promise<string | null> {
  const lien = empreinte(jeton);
  const lire = async () => (await sql<{ courriel: string; verificateur: string; lien: string | null; code: string | null; valable: boolean }[]>`
    select courriel, verificateur, lien, code, coalesce(code_expire_le > now(), false) as valable from connexions where id = ${id} and cree_le > now() - interval '1 hour'`)[0];
  let c = await lire();
  if (c && !c.lien) {
    const qui = await courrier.lireLien(jeton, c.verificateur);
    if (qui?.courriel.toLowerCase() === c.courriel) {
      const code = String(randomInt(1_000_000)).padStart(6, "0");
      await sql`update connexions set lien = ${lien}, compte_id = ${qui.id}, code = ${code}, code_expire_le = now() + interval '10 minutes' where id = ${id} and lien is null`;
    }
    c = await lire(); // le même lien a pu être ouvert deux fois en même temps
  }
  return c?.lien === lien && c.valable ? c.code : null;
}

/** Troisième étape : le code entré dans l'application ouvre une session sur cet appareil. */
export async function connecter(sql: Sql, id: string, code: string, nom: string) {
  // L'essai est compté avant la comparaison, pour que des demandes simultanées ne dépassent pas la limite.
  const [c] = await sql<{ courriel: string; compte_id: string | null; code: string | null; code_expire_le: Date | null; essais: number; valable: boolean }[]>`
    update connexions set essais = essais + (code is not null)::int where id = ${id} and cree_le > now() - interval '1 hour'
    returning courriel, compte_id, code, code_expire_le, essais, coalesce(code_expire_le > now(), true) as valable`;
  if (!c) throw new ErreurSaisie("Cette demande a expiré. Demande un nouveau lien.");
  if (!c.code || !c.compte_id) throw new ErreurSaisie("Ouvre d’abord le lien reçu par courriel : il affiche ton code.");
  if (!c.valable || c.essais > ESSAIS_CODE) throw new ErreurSaisie("Ce code n’est plus valable. Demande un nouveau lien.");
  if (c.code !== code) throw new ErreurSaisie("Ce code ne correspond pas. Vérifie les 6 chiffres ou demande un nouveau lien.");
  const [utilise] = await sql`delete from connexions where id = ${id} returning 1`;
  if (!utilise) throw new ErreurSaisie("Ce code a déjà servi. Demande un nouveau lien.");
  const jeton = randomBytes(32).toString("base64url");
  await sql`insert into comptes (id, courriel) values (${c.compte_id}, ${c.courriel}) on conflict (id) do update set courriel = excluded.courriel`;
  await sql`delete from sessions where cree_le < now() - interval '1 year'`;
  await sql`insert into sessions (empreinte, compte_id, nom) values (${empreinte(jeton)}, ${c.compte_id}, ${nom})`;
  return jeton;
}

export type Session = { id: string; compteId: string; appareilId: string | null; choixEnAttente: boolean; courriel: string; reglages: ReglagesCompte };
type LigneSession = { id: string; compte_id: string; appareil_id: string | null; choix_en_attente: boolean; courriel: string; palette: Palette | null; secteurs: Preferences["secteurs"] | null; regions: Preferences["regions"]; distance: boolean; silence_nuit: boolean };

export async function lireSession(sql: Sql, jeton: string | undefined): Promise<Session | null> {
  if (!jeton) return null;
  const [s] = await sql<LigneSession[]>`
    select s.id, s.compte_id, s.appareil_id, s.choix_en_attente, c.courriel, c.palette, c.secteurs, c.regions, c.distance, c.silence_nuit
    from sessions s join comptes c on c.id = s.compte_id where s.empreinte = ${empreinte(jeton)} and s.cree_le > now() - interval '1 year'`;
  return s ? { id: s.id, compteId: s.compte_id, appareilId: s.appareil_id, choixEnAttente: s.choix_en_attente, courriel: s.courriel,
    reglages: { palette: s.palette, preferences: s.secteurs && { secteurs: s.secteurs, regions: s.regions, distance: s.distance, silenceNuit: s.silence_nuit } } } : null;
}

const appareils = (sql: Sql, s: Session) => sql<AppareilConnecte[]>`
  select id, nom, id = ${s.id} as ici, appareil_id is not null as alertes, cree_le as "connecteLe" from sessions where compte_id = ${s.compteId} order by id = ${s.id} desc, cree_le desc`;
export const lireCompte = async (sql: Sql, s: Session): Promise<Compte> => ({ courriel: s.courriel, choixEnAttente: s.choixEnAttente, reglages: s.reglages, appareils: [...(await appareils(sql, s))] });

export const choisirPalette = (sql: Sql, s: Session, palette: Palette) => sql`update comptes set palette = ${palette} where id = ${s.compteId}`;

/** Copie les choix d'alertes de cet appareil dans le compte, puis sur tous ses appareils. */
export async function partagerPreferences(sql: Sql, s: Session, appareilId: string) {
  await sql`update comptes c set secteurs = a.secteurs, regions = a.regions, distance = a.distance, silence_nuit = a.silence_nuit from appareils a where a.id = ${appareilId} and c.id = ${s.compteId}`;
  await distribuer(sql, s);
}
const distribuer = (sql: Sql, s: Session) => sql`
  update appareils a set secteurs = c.secteurs, regions = c.regions, distance = c.distance, silence_nuit = c.silence_nuit 
  from comptes c join sessions s on s.compte_id = c.id where c.id = ${s.compteId} and a.id = s.appareil_id and c.secteurs is not null`;

/** Rattache les alertes de cet appareil au compte. Le compte l'emporte, sauf s'il n'a encore aucun choix ou si on préfère l'appareil. */
export async function rattacher(sql: Sql, s: Session, appareilId: string, garderAppareil = false) {
  await sql`update sessions set appareil_id = null where appareil_id = ${appareilId} and id <> ${s.id}`;
  const [lie] = await sql`update sessions set appareil_id = ${appareilId} where id = ${s.id} and exists (select 1 from appareils where id = ${appareilId}) returning 1`;
  if (!lie) return; // retiré entre-temps depuis un autre appareil
  if (garderAppareil || !s.reglages.preferences) await partagerPreferences(sql, s, appareilId);
  else await distribuer(sql, s);
}
export const finirChoix = (sql: Sql, s: Session) => sql`update sessions set choix_en_attente = false where id = ${s.id}`;

/** Déconnecte un appareil du compte, celui-ci ou un autre. Ses alertes continuent, avec leurs réglages actuels. */
export const deconnecter = (sql: Sql, s: Session, id = s.id) => sql`delete from sessions where id = ${id} and compte_id = ${s.compteId}`;

export async function supprimerCompte(sql: Sql, s: Session) {
  await sql.begin(async (t) => {
    await t`delete from connexions where courriel = ${s.courriel}`;
    await t`delete from comptes where id = ${s.compteId}`;
    await t`delete from auth.users where id = ${s.compteId}`;
  });
}

/** « Téléphone Android », « Chrome sur Windows »… : le nom montré dans Mes appareils. */
export function nommerAppareil(agent: string) {
  if (/iPhone/.test(agent)) return "iPhone";
  if (/iPad/.test(agent)) return "iPad";
  if (/Android/.test(agent)) return /Mobile/.test(agent) ? "Téléphone Android" : "Tablette Android";
  const navigateur = /Edg\//.test(agent) ? "Edge" : /Firefox\//.test(agent) ? "Firefox" : /Chrome\//.test(agent) ? "Chrome" : /Safari\//.test(agent) ? "Safari" : "Navigateur";
  const systeme = /Windows/.test(agent) ? "Windows" : /Mac OS/.test(agent) ? "Mac" : /Linux/.test(agent) ? "Linux" : "ordinateur";
  return `${navigateur} sur ${systeme}`;
}
