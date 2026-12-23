import { base } from "@/lib/base";
import { demanderLien, lireCourriel } from "@/lib/compte";
import { supabase } from "@/lib/courriel";
import { repondre } from "@/lib/http";

export const POST = (requete: Request) => repondre(async () => {
  const { courriel } = (await requete.json()) ?? {};
  // En ligne, le lien ramène toujours à l'adresse officielle : l'en-tête Host de la demande ne compte pas.
  const officielle = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (process.env.VERCEL && !officielle) throw new Error("VERCEL_PROJECT_PRODUCTION_URL manque.");
  return Response.json({ demande: await demanderLien(base(), supabase, lireCourriel(courriel), officielle ? `https://${officielle}` : new URL(requete.url).origin) });
});
