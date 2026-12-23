import { changerPreferences, lirePreferences, retirer } from "@/lib/appareils";
import { base } from "@/lib/base";
import { partagerPreferences } from "@/lib/compte";
import { introuvable, repondre, UUID } from "@/lib/http";
import { sessionCourante } from "@/lib/session";

type Contexte = { params: Promise<{ id: string }> };

export const PATCH = (requete: Request, { params }: Contexte) => repondre(async () => {
  const { id } = await params;
  const appareil = UUID.test(id) && (await changerPreferences(base(), id, lirePreferences(await requete.json())));
  if (!appareil) return introuvable();
  const session = await sessionCourante();
  if (session?.appareilId === id) await partagerPreferences(base(), session, id);
  return Response.json(appareil);
});

export const DELETE = (_: Request, { params }: Contexte) => repondre(async () => {
  const { id } = await params;
  if (UUID.test(id)) await retirer(base(), id);
  return new Response(null, { status: 204 });
});
