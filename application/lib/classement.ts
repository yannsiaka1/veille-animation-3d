// Déduit du titre ce que les studios ne donnent pas dans un champ à part.
export const SPECIALITES = ["Jouabilité", "Film et série", "Technique", "Non précisé"] as const;
export const NIVEAUX = ["Junior ou stage", "Intermédiaire", "Sénior", "Supervision", "Non précisé"] as const;

export function specialite(titre: string, secteurs: string[]): (typeof SPECIALITES)[number] {
  if (/techni|\bA?TD\b|rigg/i.test(titre)) return "Technique";
  if (/gameplay|jouabilit|combat|\b3C\b/i.test(titre)) return "Jouabilité";
  return secteurs.includes("jeu") ? "Non précisé" : "Film et série";
}

export function niveau(titre: string): (typeof NIVEAUX)[number] {
  // « directeur technique » est la traduction de TD : ce n'est pas un poste de direction.
  if (/\blead\b|supervis|principal|\bhead of\b|chef|direct(?!eur(\W?trice\W?)? technique)/i.test(titre)) return "Supervision";
  if (/s[eé]nior|\bsr\b/i.test(titre)) return "Sénior";
  if (/interm[eé]di|\bmid\b|exp[eé]rience|avanc[eé]|advanced/i.test(titre)) return "Intermédiaire";
  if (/junior|\bjr\b|intern\b|stage|stagiaire|entry|d[eé]butant/i.test(titre)) return "Junior ou stage";
  return "Non précisé";
}
