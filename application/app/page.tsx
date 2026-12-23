import { cookies } from "next/headers";
import { Application } from "@/components/Application";
import { base } from "@/lib/base";
import { lireDonnees } from "@/lib/donnees";
import { TEMOIN_PRESENTATION } from "@/lib/palettes";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, unknown>> }) {
  // Une alerte ouvre directement son offre, sans passer par la présentation.
  const premiereFois = !(await cookies()).has(TEMOIN_PRESENTATION) && !(await searchParams).offre;
  return <Application donnees={await lireDonnees(base())} clePublique={process.env.VAPID_PUBLIC_KEY ?? ""} premiereFois={premiereFois} rendueLe={new Date().toISOString()} />;
}
