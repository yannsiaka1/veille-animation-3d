import type { Palette } from "./palettes.ts";

export const SECTEURS = ["animation", "vfx", "jeu"] as const;
export type Secteur = (typeof SECTEURS)[number];
export const NOM_SECTEUR: Record<Secteur, string> = { animation: "Animation", vfx: "VFX", jeu: "Jeu vidéo" };
export const NOM_STUDIOS: Record<Secteur, string> = { animation: "Studios d’animation", vfx: "Studios d’effets visuels", jeu: "Studios de jeu vidéo" };

export const REGIONS = ["QC", "ON", "BC", "PRAIRIES", "ATLANTIQUE"] as const;
export type Region = (typeof REGIONS)[number];
export const NOM_REGION: Record<Region, string> = { QC: "Québec", ON: "Ontario", BC: "Colombie-Britannique", PRAIRIES: "Prairies et Nord", ATLANTIQUE: "Atlantique" };

export type Offre = {
  id: string;
  titre: string;
  lieu: string;
  url: string;
  emploi: string | null;
  distance: boolean;
  /** Vide : au Canada, sans précision. */
  regions: Region[];
  publieeLe: string | null;
  repereeLe: string;
  /** Faux : l'offre était déjà là au premier relevé et le studio ne donne pas de date. */
  dateConnue: boolean;
  studio: string;
  secteurs: Secteur[];
};
export type Studio = { id: string; nom: string; region: string; site: string; surveille: boolean; enPanne: boolean };
export type Preferences = { secteurs: Secteur[]; regions: Region[]; distance: boolean; silenceNuit: boolean };
export type Donnees = { offres: Offre[]; studios: Studio[]; verifieLe: string | null };
/** Vide (null) : le compte n'a pas encore ce réglage. */
export type ReglagesCompte = { palette: Palette | null; preferences: Preferences | null };
export type AppareilConnecte = { id: string; nom: string; ici: boolean; alertes: boolean; connecteLe: Date };
export type Compte = { courriel: string; choixEnAttente: boolean; reglages: ReglagesCompte; appareils: AppareilConnecte[] };
