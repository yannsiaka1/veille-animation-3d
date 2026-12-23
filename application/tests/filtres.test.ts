import { expect, test } from "vitest";
import { AUCUN, basculer, filtrer, groupes } from "../components/filtres.ts";
import type { Offre } from "../lib/types.ts";

const T = Date.parse("2026-12-22T12:00:00Z");
const o = (id: string, plus: Partial<Offre>): Offre => ({ id, titre: "Animator", lieu: "Montréal, QC", regions: ["QC"], url: "https://x.ca", emploi: "Contrat", distance: false, publieeLe: "2026-12-20T12:00:00Z", repereeLe: "2026-12-20T12:00:00Z", dateConnue: true, studio: "Rodeo FX", secteurs: ["vfx"], ...plus });
const offres = [o("qc", {}), o("bc", { titre: "Senior Animator", lieu: "Vancouver, BC", regions: ["BC"], emploi: null, publieeLe: "2026-12-01T12:00:00Z" }), o("canada", { lieu: "Canada", regions: [], dateConnue: false })];
const ids = (c: Partial<typeof AUCUN>) => filtrer(offres, { ...AUCUN, ...c }, T).map((x) => x.id);

test("chaque filtre", () => {
  expect(ids({})).toEqual(["qc", "bc", "canada"]);
  expect(ids({ region: ["Colombie-Britannique"] })).toEqual(["bc", "canada"]);
  expect(ids({ region: ["Québec", "Colombie-Britannique"], niveau: ["Sénior"] })).toEqual(["bc"]);
  expect(ids({ ville: ["Montréal"] })).toEqual(["qc"]);
  expect(ids({ emploi: ["Non précisé"] })).toEqual(["bc"]);
  expect(ids({ date: ["7 jours"] })).toEqual(["qc"]);
  expect(ids({ date: ["30 jours"] })).toEqual(["qc", "bc"]);
  expect(ids({ recherche: " montreal " })).toEqual(["qc"]);
  expect(ids({ secteur: "jeu" })).toEqual([]);
});

test("les nombres tiennent compte des autres filtres, pas du leur", () => {
  const g = groupes(offres, { ...AUCUN, region: ["Québec"], date: ["30 jours"] }, T);
  const n = (cle: string) => Object.fromEntries(g.find((x) => x.cle === cle)!.options.map((x) => [x.valeur, x.nombre]));
  expect(n("region")).toEqual({ Québec: 1, Ontario: 0, "Colombie-Britannique": 1, "Prairies et Nord": 0, Atlantique: 0 });
  expect(n("ville")).toEqual({ Montréal: 1, Vancouver: 0 });
});

test("une seule date à la fois, plusieurs valeurs ailleurs", () => {
  const choisir = (c: typeof AUCUN, cle: "date" | "ville", valeur: string) => basculer(c, { cle, valeur, nombre: 0, choisie: c[cle].includes(valeur) });
  let c = choisir(choisir(AUCUN, "date", "7 jours"), "date", "30 jours");
  expect(c.date).toEqual(["30 jours"]);
  c = choisir(choisir(choisir(c, "ville", "A"), "ville", "B"), "ville", "A");
  expect(c.ville).toEqual(["B"]);
});
