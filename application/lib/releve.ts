import type { Sql } from "./base.ts";
import { REGIONS, SECTEURS } from "./types.ts";

export type OffreRelevee = { cle: string; titre: string; lieu: string; regions: string[]; url: string; publiee: string | null; emploi: string | null; distance: boolean };
export type StudioReleve = { id: string; nom: string; secteurs: string[]; region: string; site: string; surveille: boolean; erreur?: string; offres?: OffreRelevee[] };
export type Releve = { studios: StudioReleve[] };

const texte = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max;
const lien = (v: unknown): v is string => texte(v, 2000) && /^https:\/\//.test(v);

/** Refuse un relevé mal formé en entier, plutôt que d'en enregistrer la moitié. */
export function lireReleve(brut: unknown): Releve {
  const studios = (brut as Releve | null)?.studios;
  if (!Array.isArray(studios) || !studios.length || studios.length > 2000) throw new Error("studios absents");
  const ids = new Set<string>();
  for (const s of studios) {
    if (!texte(s?.id, 100) || !s.id || ids.has(s.id)) throw new Error(`identifiant de studio invalide ou en double : ${s?.id}`);
    ids.add(s.id);
    if (!texte(s.nom, 200) || !texte(s.region, 200) || !texte(s.site, 2000) || typeof s.surveille !== "boolean") throw new Error(`studio invalide : ${s.id}`);
    if (!Array.isArray(s.secteurs) || !s.secteurs.every((x) => (SECTEURS as readonly string[]).includes(x))) throw new Error(`secteurs invalides : ${s.id}`);
    if (s.offres !== undefined && !Array.isArray(s.offres)) throw new Error(`offres invalides : ${s.id}`);
    for (const o of s.offres ?? []) {
      if (!texte(o?.cle, 300) || !o.cle || !texte(o.titre, 500) || !o.titre || !texte(o.lieu, 500) || !lien(o.url)) throw new Error(`offre invalide chez ${s.id}`);
      if (!Array.isArray(o.regions) || !o.regions.every((x) => (REGIONS as readonly string[]).includes(x))) throw new Error(`régions invalides chez ${s.id}`);
      if (o.publiee !== null && (!texte(o.publiee, 40) || Number.isNaN(Date.parse(o.publiee)))) throw new Error(`date invalide chez ${s.id}`);
    }
  }
  return { studios };
}

/** Enregistre un passage du robot et prépare les alertes. Renvoie le nombre de nouvelles offres à annoncer. */
export async function enregistrer(sql: Sql, { studios }: Releve) {
  return sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(420703)`; // deux passages en même temps attendent leur tour

    const fiches = studios.map(({ id, nom, secteurs, region, site, surveille, erreur, offres }) => ({
      id, nom, secteurs, region, site, surveille, ok: !!offres, erreur: offres ? null : (erreur?.slice(0, 200) ?? null),
    }));
    await tx`
      insert into studios (id, nom, secteurs, region, site, surveille, erreur, dernier_succes_le)
      select id, nom, secteurs, region, site, surveille, erreur, case when ok then now() end
      from jsonb_to_recordset(${tx.json(fiches)}) as f(id text, nom text, secteurs text[], region text, site text, surveille boolean, ok boolean, erreur text)
      on conflict (id) do update set nom = excluded.nom, secteurs = excluded.secteurs, region = excluded.region, site = excluded.site,
        surveille = excluded.surveille, erreur = excluded.erreur, liste = true, dernier_succes_le = coalesce(excluded.dernier_succes_le, studios.dernier_succes_le)`;
    await tx`update studios set liste = false, surveille = false where not id in (select jsonb_array_elements_text(${tx.json(fiches.map((f) => f.id))}))`;

    const lus = studios.filter((s) => s.offres);
    const offres = [...new Map(lus.flatMap((s) => s.offres!.map((o) => [o.cle, { ...o, studio_id: s.id }] as const))).values()];
    const cles = tx.json(offres.map((o) => o.cle));
    const idsLus = tx.json(lus.map((s) => s.id));

    // Une offre déjà connue est mise à jour sans alerte, même si elle avait disparu un moment.
    const lignes = await tx<{ id: string; nouvelle: boolean }[]>`
      insert into offres (cle, studio_id, titre, lieu, regions, url, emploi, distance, publiee_le)
      select cle, studio_id, titre, lieu, regions, url, emploi, coalesce(distance, false), publiee
      from jsonb_to_recordset(${tx.json(offres)}) as o(cle text, studio_id text, titre text, lieu text, regions text[], url text, emploi text, distance boolean, publiee timestamptz)
      on conflict (cle) do update set studio_id = excluded.studio_id, titre = excluded.titre, lieu = excluded.lieu, regions = excluded.regions, url = excluded.url,
        emploi = excluded.emploi, distance = excluded.distance, publiee_le = excluded.publiee_le, fermee_le = null
      returning id, (xmax = 0) as nouvelle`;
    // Un studio en panne n'est pas dans idsLus : ses offres restent ouvertes.
    await tx`update offres set fermee_le = now() where fermee_le is null
      and studio_id in (select jsonb_array_elements_text(${idsLus})) and not cle in (select jsonb_array_elements_text(${cles}))`;

    // Pas d'alerte au premier relevé d'un studio, ni pour une vieille offre qui apparaît après un changement de mots-clés.
    const annoncees = await tx<{ id: string }[]>`
      select o.id from offres o join studios s on s.id = o.studio_id
      where o.id::text in (select jsonb_array_elements_text(${tx.json(lignes.filter((l) => l.nouvelle).map((l) => l.id))}))
        and s.premier_releve_le is not null and (o.publiee_le is null or o.publiee_le > now() - interval '14 days')`;
    await tx`
      insert into envois (offre_id, appareil_id)
      select o.id, a.id from offres o join studios s on s.id = o.studio_id join appareils a
        on a.secteurs && s.secteurs and (a.distance or not o.distance) and (o.regions = '{}' or a.regions && o.regions)
      where o.id::text in (select jsonb_array_elements_text(${tx.json(annoncees.map((o) => o.id))}))
      on conflict do nothing`;
    await tx`update studios set premier_releve_le = now() where premier_releve_le is null and id in (select jsonb_array_elements_text(${idsLus}))`;

    await tx`insert into passages (studios_ok, studios_en_erreur, nouvelles) values (${lus.length}, ${studios.filter((s) => s.surveille && !s.offres).length}, ${annoncees.length})`;
    await tx`delete from passages where le < now() - interval '7 days'`;
    return annoncees.length;
  });
}
