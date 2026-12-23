import { base } from "@/lib/base";
import { lireCompte, supprimerCompte } from "@/lib/compte";
import { repondre } from "@/lib/http";
import { exigerSession, oublierSession } from "@/lib/session";

/** Toutes les données du compte, dans un fichier à télécharger. */
export const GET = () => repondre(async () => {
  const { courriel, reglages, appareils } = await lireCompte(base(), await exigerSession());
  const donnees = { courriel, couleurs: reglages.palette, alertes: reglages.preferences, appareils: appareils.map(({ nom, alertes, connecteLe }) => ({ nom, alertes, connecteLe })) };
  return new Response(JSON.stringify(donnees, null, 2), { headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": 'attachment; filename="veille-animation-3d-mes-donnees.json"', "Cache-Control": "no-store" } });
});

export const DELETE = () => repondre(async () => {
  await supprimerCompte(base(), await exigerSession());
  await oublierSession();
  return new Response(null, { status: 204 });
});
