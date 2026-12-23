/** Les couleurs elles-mêmes sont dans app/globals.css. « bande » colore aussi la barre du téléphone. */
export const PALETTES = [
  { id: "cobalt", nom: "Cobalt", bande: "#2340c8" },
  { id: "logiciel", nom: "Logiciel 3D", bande: "#3a3c42" },
  { id: "rose", nom: "Rose cellulo", bande: "#f9bdd0" },
  { id: "nuit", nom: "Nuit", bande: "#2c2350" },
  { id: "petrole", nom: "Pétrole", bande: "#0e4a53" },
] as const;
export type Palette = (typeof PALETTES)[number]["id"];
export const trouverPalette = (id: string | undefined) => PALETTES.find((p) => p.id === id) ?? PALETTES[0];

/** Choix gardés un an sur cet appareil. Le serveur les lit, donc la page s'affiche tout de suite avec les bonnes couleurs. */
export const TEMOIN_PALETTE = "palette", TEMOIN_PRESENTATION = "presentation";
export const retenir = (nom: string, valeur: string) => { document.cookie = `${nom}=${valeur}; path=/; max-age=31536000; samesite=lax`; };
