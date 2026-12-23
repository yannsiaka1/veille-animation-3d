import { changerPreferences, lirePreferences, retirer } from "@/lib/appareils";
import { base } from "@/lib/base";
import { introuvable, repondre, UUID } from "@/lib/http";

type Contexte = { params: Promise<{ id: string }> };

export const PATCH = (requete: Request, { params }: Contexte) => repondre(async () => {
  const { id } = await params;
  const appareil = UUID.test(id) && (await changerPreferences(base(), id, lirePreferences(await requete.json())));
  return appareil ? Response.json(appareil) : introuvable();
});

export const DELETE = (_: Request, { params }: Contexte) => repondre(async () => {
  const { id } = await params;
  if (UUID.test(id)) await retirer(base(), id);
  return new Response(null, { status: 204 });
});
