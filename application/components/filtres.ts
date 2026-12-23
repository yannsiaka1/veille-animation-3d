import { niveau, NIVEAUX, specialite, SPECIALITES } from "@/lib/classement";
import { NOM_REGION, REGIONS, type Offre, type Secteur } from "@/lib/types";
import { dateDe, joursDepuis, ville } from "./temps";

const DATES: Record<string, number> = { "7 jours": 7, "30 jours": 30 };
const CLES = ["region", "ville", "type", "niveau", "emploi", "date"] as const;
type Cle = (typeof CLES)[number];
export type Choix = { secteur: Secteur | null; recherche: string } & Record<Cle, string[]>;
export const AUCUN: Choix = { secteur: null, recherche: "", region: [], ville: [], type: [], niveau: [], emploi: [], date: [] };
const TITRES: Record<Cle, string> = { region: "Région", ville: "Ville", type: "Type d’animation", niveau: "Niveau", emploi: "Emploi", date: "Publiée depuis" };

const simple = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Les valeurs d'une offre pour chaque filtre. Une offre sans région précise convient à toutes. */
function valeurs(o: Offre, maintenant: number): Record<Cle, string[]> {
  return {
    region: (o.regions.length ? o.regions : REGIONS).map((r) => NOM_REGION[r]),
    ville: o.lieu ? ville(o.lieu).split(" / ").filter((v) => v !== "Canada") : [],
    type: [specialite(o.titre, o.secteurs)], niveau: [niveau(o.titre)], emploi: [o.emploi ?? "Non précisé"],
    date: o.dateConnue ? Object.keys(DATES).filter((d) => joursDepuis(dateDe(o), maintenant) < DATES[d]) : [],
  };
}

function convient(o: Offre, c: Choix, maintenant: number, sauf?: Cle) {
  if (c.secteur && !o.secteurs.includes(c.secteur)) return false;
  if (!simple(`${o.titre} ${o.studio} ${ville(o.lieu)}`).includes(simple(c.recherche.trim()))) return false;
  const v = valeurs(o, maintenant);
  return CLES.every((k) => k === sauf || !c[k].length || c[k].some((x) => v[k].includes(x)));
}

export const filtrer = (offres: Offre[], c: Choix, maintenant: number) => offres.filter((o) => convient(o, c, maintenant));

export type Option = { cle: Cle; valeur: string; nombre: number; choisie: boolean };

/** Chaque nombre dit combien d'offres resteraient si on choisissait cette option. */
export function groupes(offres: Offre[], c: Choix, maintenant: number) {
  const villes = [...new Set(offres.flatMap((o) => valeurs(o, maintenant).ville))].sort((a, b) => a.localeCompare(b, "fr"));
  const listes: Record<Cle, readonly string[]> = { region: REGIONS.map((r) => NOM_REGION[r]), ville: villes, type: SPECIALITES, niveau: NIVEAUX, emploi: ["Temps plein", "Contrat", "Temps partiel", "Stage", "Non précisé"], date: Object.keys(DATES) };
  return CLES.map((cle) => {
    const restantes = offres.filter((o) => convient(o, c, maintenant, cle)).map((o) => valeurs(o, maintenant)[cle]);
    const options = listes[cle].map((valeur): Option => ({ cle, valeur, nombre: restantes.filter((v) => v.includes(valeur)).length, choisie: c[cle].includes(valeur) }));
    // Les régions restent toutes visibles, même vides ; ailleurs, on cache ce qu'aucune offre ne porte.
    const existe = new Set(offres.flatMap((o) => valeurs(o, maintenant)[cle]));
    return { cle, titre: TITRES[cle], options: options.filter((x) => cle === "region" || x.choisie || existe.has(x.valeur)) };
  }).filter((g) => g.options.length);
}

export function basculer(c: Choix, { cle, valeur, choisie }: Option): Choix {
  return { ...c, [cle]: choisie ? c[cle].filter((v) => v !== valeur) : cle === "date" ? [valeur] : [...c[cle], valeur] };
}
export const sansFiltres = (c: Choix): Choix => ({ ...AUCUN, secteur: c.secteur, recherche: c.recherche });
