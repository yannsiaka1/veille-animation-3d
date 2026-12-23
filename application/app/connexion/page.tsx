import type { Metadata } from "next";
import { Continuer } from "@/components/Compte";
import { base } from "@/lib/base";
import { ouvrirLien } from "@/lib/compte";
import { supabase } from "@/lib/courriel";
import { UUID } from "@/lib/uuid";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Ton code", referrer: "no-referrer" };

/** Page ouverte par le lien du courriel. Elle ne connecte personne : elle affiche le code à entrer dans l'application. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, unknown>> }) {
  const { d, code: jeton } = await searchParams;
  const code = typeof d === "string" && UUID.test(d) && typeof jeton === "string" ? await ouvrirLien(base(), supabase, d, jeton) : null;
  return code ? (
    <main className="panne">
      <h1>Ton code</h1>
      <p className="grand-code">{code.slice(0, 3)} {code.slice(3)}</p>
      <p>Entre-le dans l’application, là où tu as demandé la connexion. Il est valable 10 minutes.</p>
      <Continuer id={d as string} code={code} />
      <p>Tu n’as rien demandé ? Ferme cette page et ne donne ce code à personne.</p>
    </main>
  ) : (
    <main className="panne">
      <h1>Ce lien n’est plus valable</h1>
      <p>Il a expiré ou il a déjà servi. Retourne dans l’application et choisis « Renvoyer un lien ».</p>
    </main>
  );
}
