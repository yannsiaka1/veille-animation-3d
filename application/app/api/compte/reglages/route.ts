import { base } from "@/lib/base";
import { choisirPalette, finirChoix, lirePalette, rattacher } from "@/lib/compte";
import { repondre, UUID } from "@/lib/http";
import { exigerSession } from "@/lib/session";

/** Changer les couleurs du compte, sur tous ses appareils. */
export const PATCH = (requete: Request) => repondre(async () => {
  const s = await exigerSession();
  await choisirPalette(base(), s, lirePalette((await requete.json())?.palette));
  return new Response(null, { status: 204 });
});

/** Juste après la connexion : garde les réglages du compte ou ceux de cet appareil. */
export const POST = (requete: Request) => repondre(async () => {
  const s = await exigerSession(), { garder, palette, appareil } = (await requete.json()) ?? {}, garderAppareil = garder === "appareil";
  if (garderAppareil || !s.reglages.palette) await choisirPalette(base(), s, lirePalette(palette));
  if (typeof appareil === "string" && UUID.test(appareil)) await rattacher(base(), s, appareil, garderAppareil);
  await finirChoix(base(), s);
  return new Response(null, { status: 204 });
});
