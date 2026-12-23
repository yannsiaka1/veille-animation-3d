import type { Sql } from "./base.ts";
import type { Donnees, Region, Secteur } from "./types.ts";

export async function lireDonnees(sql: Sql): Promise<Donnees> {
  const [offres, studios, [passage]] = await Promise.all([
    sql<{ id: string; titre: string; lieu: string; regions: Region[]; url: string; emploi: string | null; distance: boolean; publiee_le: Date | null; reperee_le: Date; nom: string; secteurs: Secteur[]; date_connue: boolean }[]>`
      select o.id, o.titre, o.lieu, o.regions, o.url, o.emploi, o.distance, o.publiee_le, o.reperee_le, s.nom, s.secteurs,
        (o.publiee_le is not null or o.reperee_le > s.premier_releve_le) as date_connue
      from offres o join studios s on s.id = o.studio_id where o.fermee_le is null and s.liste
      order by date_connue desc, coalesce(o.publiee_le, o.reperee_le) desc limit 500`,
    sql<{ id: string; nom: string; region: string; site: string; surveille: boolean; en_panne: boolean }[]>`
      select id, nom, region, site, surveille, surveille and coalesce(dernier_succes_le, '-infinity') < now() - interval '3 hours' as en_panne
      from studios where liste order by surveille desc, nom`,
    sql<{ le: Date }[]>`select le from passages order by le desc limit 1`,
  ]);
  return {
    offres: offres.map((o) => ({ id: o.id, titre: o.titre, lieu: o.lieu, regions: o.regions, dateConnue: o.date_connue, url: o.url, emploi: o.emploi, distance: o.distance, studio: o.nom, secteurs: o.secteurs,
      publieeLe: o.publiee_le?.toISOString() ?? null, repereeLe: o.reperee_le.toISOString() })),
    studios: studios.map(({ en_panne, ...s }) => ({ ...s, enPanne: en_panne })),
    verifieLe: passage?.le.toISOString() ?? null,
  };
}
