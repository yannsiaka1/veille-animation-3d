/** Les couleurs elles-mêmes sont dans app/globals.css. « bande » colore aussi la barre du téléphone ; « sombre » : écrite en clair. */
export const PALETTES = [
  { id: "sauge", nom: "Sauge", bande: "#d6e4da" },
  { id: "brume", nom: "Brume", bande: "#dce4f0" },
  { id: "peche", nom: "Pêche", bande: "#fbdccd" },
  { id: "lilas", nom: "Lilas", bande: "#e5dcf2" },
  { id: "veilleuse", nom: "Veilleuse", bande: "#2c3040", sombre: true },
  { id: "logiciel", nom: "Logiciel 3D", bande: "#3a3c42", sombre: true },
  { id: "rose", nom: "Rose cellulo", bande: "#f9bdd0" },
  { id: "nuit", nom: "Nuit", bande: "#2c2350", sombre: true },
  { id: "petrole", nom: "Pétrole", bande: "#0e4a53", sombre: true },
] as const satisfies { id: string; nom: string; bande: string; sombre?: true }[];
export type Palette = (typeof PALETTES)[number]["id"];
export const trouverPalette = (id: string | undefined) => PALETTES.find((p) => p.id === id) ?? PALETTES[0];

/** Choix gardés un an sur cet appareil. Le serveur les lit, donc la page s'affiche tout de suite avec les bonnes couleurs. */
export const TEMOIN_PALETTE = "palette", TEMOIN_PRESENTATION = "presentation";
export const retenir = (nom: string, valeur: string) => { document.cookie = `${nom}=${valeur}; path=/; max-age=31536000; samesite=lax`; };
