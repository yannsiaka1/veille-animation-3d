import { endpointValide } from "@/lib/alertes";
import { inscrire, lireAbonnement } from "@/lib/appareils";
import { base } from "@/lib/base";
import { repondre } from "@/lib/http";

export const POST = (requete: Request) => repondre(async () => {
  const { abonnement, nom, ancien } = (await requete.json()) ?? {};
  return Response.json(await inscrire(base(), lireAbonnement(abonnement), typeof nom === "string" ? nom : "", endpointValide(ancien) ? ancien : undefined));
});
