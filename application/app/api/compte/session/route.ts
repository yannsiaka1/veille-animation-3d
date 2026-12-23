import { base } from "@/lib/base";
import { connecter, deconnecter, nommerAppareil } from "@/lib/compte";
import { ErreurSaisie } from "@/lib/appareils";
import { repondre, UUID } from "@/lib/http";
import { garderSession, oublierSession, sessionCourante } from "@/lib/session";

export const POST = (requete: Request) => repondre(async () => {
  // Un formulaire d'un autre site ne peut pas envoyer de JSON : il ne peut donc connecter personne ici.
  if (!requete.headers.get("content-type")?.startsWith("application/json")) throw new ErreurSaisie("Demande refusée.");
  const { demande, code } = (await requete.json()) ?? {};
  if (typeof demande !== "string" || !UUID.test(demande) || typeof code !== "string" || !/^\d{6}$/.test(code)) throw new ErreurSaisie("Entre les 6 chiffres du code.");
  const jeton = await connecter(base(), demande, code, nommerAppareil(requete.headers.get("user-agent") ?? ""));
  const ancienne = await sessionCourante();
  if (ancienne) await deconnecter(base(), ancienne);
  await garderSession(jeton);
  return new Response(null, { status: 204 });
});

export const DELETE = () => repondre(async () => {
  const s = await sessionCourante();
  if (s) await deconnecter(base(), s);
  await oublierSession();
  return new Response(null, { status: 204 });
});
