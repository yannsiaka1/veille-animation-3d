import { appareilDisparu, envoyerParNavigateur } from "@/lib/alertes";
import { reserverEssai, retirer } from "@/lib/appareils";
import { base } from "@/lib/base";
import { introuvable, repondre, UUID } from "@/lib/http";

export const POST = (_: Request, { params }: { params: Promise<{ id: string }> }) => repondre(async () => {
  const { id } = await params;
  const cible = UUID.test(id) ? await reserverEssai(base(), id) : null;
  if (!cible) return introuvable();
  if (cible === "trop-tot") return Response.json({ erreur: "Attends 10 secondes avant un autre essai." }, { status: 429 });
  try {
    await envoyerParNavigateur(cible, { titre: "Les alertes fonctionnent", texte: "Tu recevras ici les nouvelles offres en animation 3D.", url: "/?page=reglages", tag: "essai" });
  } catch (e) {
    if (!appareilDisparu(e)) throw e;
    await retirer(base(), id);
    return introuvable();
  }
  return new Response(null, { status: 204 });
});
