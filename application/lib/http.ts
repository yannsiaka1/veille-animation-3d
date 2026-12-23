import "server-only";
import { ErreurSaisie } from "./appareils.ts";

export { UUID } from "./uuid.ts";

/** Répond en JSON : 400 pour une saisie refusée, 500 pour une panne, sans dévoiler de détail technique. */
export async function repondre(action: () => Promise<Response>) {
  try {
    return await action();
  } catch (e) {
    if (e instanceof ErreurSaisie || e instanceof SyntaxError) return Response.json({ erreur: e.message }, { status: 400 });
    console.error(e);
    return Response.json({ erreur: "Le serveur ne répond pas. Réessaie dans un instant." }, { status: 500 });
  }
}
export const introuvable = () => Response.json({ erreur: "Appareil inconnu. Active de nouveau les alertes." }, { status: 404 });
