import { endpointValide } from "@/lib/alertes";
import { inscrire, lireAbonnement } from "@/lib/appareils";
import { base } from "@/lib/base";
import { rattacher } from "@/lib/compte";
import { repondre } from "@/lib/http";
import { sessionCourante } from "@/lib/session";

export const POST = (requete: Request) => repondre(async () => {
  const { abonnement, nom, ancien } = (await requete.json()) ?? {};
  const inscription = () => inscrire(base(), lireAbonnement(abonnement), typeof nom === "string" ? nom : "", endpointValide(ancien) ? ancien : undefined);
  const appareil = await inscription(), session = await sessionCourante();
  if (!session || session.choixEnAttente) return Response.json(appareil);
  await rattacher(base(), session, appareil.id);
  return Response.json(await inscription()); // relu avec les choix du compte
});
