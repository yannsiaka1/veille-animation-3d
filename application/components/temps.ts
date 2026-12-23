import type { Offre } from "@/lib/types";

const JOUR = 864e5;
export const JOURS_LIGNE = 21;
export const dateDe = (o: Offre) => o.publieeLe ?? o.repereeLe;
export const joursDepuis = (iso: string, maintenant: number) => Math.floor((maintenant - Date.parse(iso)) / JOUR);
export const estRecente = (o: Offre, maintenant: number) => o.dateConnue && joursDepuis(dateDe(o), maintenant) < 30;
export const estNouvelle = (o: Offre, maintenant: number) => o.dateConnue && joursDepuis(dateDe(o), maintenant) < 5;
/** Position sur la ligne du temps, de 0 à 1, ou null si l'offre est plus ancienne. */
export function position(o: Offre, maintenant: number) {
  if (!o.dateConnue) return null;
  const p = 1 - (maintenant - Date.parse(dateDe(o))) / (JOURS_LIGNE * JOUR);
  return p < 0 ? null : Math.min(p, 1);
}
export function ilYa(iso: string, maintenant: number) {
  const minutes = Math.max(0, Math.floor((maintenant - Date.parse(iso)) / 60_000)), jours = Math.floor(minutes / 1440);
  if (minutes < 1) return "à l’instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  if (minutes < 1440) return `il y a ${Math.floor(minutes / 60)} h`;
  if (jours < 45) return `il y a ${jours} jour${jours > 1 ? "s" : ""}`;
  return jours < 365 ? `il y a ${Math.round(jours / 30)} mois` : `il y a plus de ${Math.floor(jours / 365)} an${jours >= 730 ? "s" : ""}`;
}
const format = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("fr-CA", { timeZone: "America/Toronto", ...options });
export const dateLongue = (iso: string) => format({ day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));
export const dateCourte = (t: number) => format({ day: "numeric", month: "short" }).format(t);
export const majuscule = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const ville = (lieu: string) => lieu.replace(/, canada\b/gi, "").replace(/quebec city|québec city/gi, "Québec").replace(/montr[eé]al/gi, "Montréal").replace(/,\s*(qc|on|bc|ab|sk|mb|ns|nb|nl|pe|qu[eé]bec|ontario|british columbia|alberta|manitoba|saskatchewan|nova scotia|new brunswick)(?=$| \/)/gi, "").trim();
