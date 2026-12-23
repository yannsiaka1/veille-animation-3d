import { expect, test } from "vitest";
import { ville } from "../components/temps.ts";
import { niveau, specialite } from "../lib/classement.ts";

test.each([
  ["Animateur-trice jouabilité sénior - [Rainbow Six Siege]", ["jeu"], "Jouabilité", "Sénior"],
  ["Gameplay Animator", ["jeu"], "Jouabilité", "Non précisé"],
  ["Animateur technique senior / Senior Technical Animator", ["jeu"], "Technique", "Sénior"],
  ["Associé(e) directeur(trice) technique en animation (ATD Animation)", ["vfx"], "Technique", "Non précisé"],
  ["Animation TD", ["vfx"], "Technique", "Non précisé"],
  ["Animateur d’expérience / Experienced Animator", ["animation"], "Film et série", "Intermédiaire"],
  ["Intermediate Animator", ["animation"], "Film et série", "Intermédiaire"],
  ["Lead Animator", ["jeu"], "Non précisé", "Supervision"],
  ["Animation Director", ["animation"], "Film et série", "Supervision"],
  ["Junior Animator", ["animation"], "Film et série", "Junior ou stage"],
])("%s", (titre, secteurs, type, rang) => {
  expect([specialite(titre, secteurs), niveau(titre)]).toEqual([type, rang]);
});

test("les villes se lisent simplement", () => {
  expect(["Montreal, QC", "Montréal, Quebec, Canada", "Québec City, QC", "Vancouver, British Columbia, Canada", "Montréal, QC / Toronto, ON", "Canada", "MONTRÉAL, Quebec"].map(ville)).toEqual(["Montréal", "Montréal", "Québec", "Vancouver", "Montréal / Toronto", "Canada", "Montréal"]);
});
