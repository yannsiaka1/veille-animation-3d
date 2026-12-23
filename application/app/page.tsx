import { cookies } from "next/headers";
import { Application } from "@/components/Application";
import { base } from "@/lib/base";
import { lireCompte } from "@/lib/compte";
import { lireDonnees } from "@/lib/donnees";
import { TEMOIN_PRESENTATION } from "@/lib/palettes";
import { sessionCourante } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, unknown>> }) {
  // Une alerte ouvre directement son offre, sans passer par la présentation.
  const premiereFois = !(await cookies()).has(TEMOIN_PRESENTATION) && !(await searchParams).offre;
  const session = await sessionCourante(), compte = session && (await lireCompte(base(), session));
  return <Application donnees={await lireDonnees(base())} compte={compte} clePublique={process.env.VAPID_PUBLIC_KEY ?? ""} premiereFois={premiereFois} rendueLe={new Date().toISOString()} />;
}
