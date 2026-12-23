import { createHash, timingSafeEqual } from "node:crypto";
import { envoyerAttente } from "@/lib/alertes";
import { ErreurSaisie } from "@/lib/appareils";
import { base } from "@/lib/base";
import { repondre } from "@/lib/http";
import { enregistrer, lireReleve } from "@/lib/releve";

export const maxDuration = 60;

const empreinte = (s: string) => createHash("sha256").update(s).digest();

/** Reçoit le relevé du robot, puis envoie les alertes dues, y compris celles qui avaient échoué. */
export const POST = (requete: Request) => repondre(async () => {
  const secret = process.env.ROBOT_SECRET;
  if (!secret) throw new Error("ROBOT_SECRET manque dans la configuration.");
  if (!timingSafeEqual(empreinte(requete.headers.get("authorization") ?? ""), empreinte(`Bearer ${secret}`))) return Response.json({ erreur: "Accès refusé." }, { status: 401 });
  const brut = await requete.json();
  let releve;
  try { releve = lireReleve(brut); } catch (e) { throw new ErreurSaisie((e as Error).message); }
  const nouvelles = await enregistrer(base(), releve);
  return Response.json({ nouvelles, ...(await envoyerAttente(base())) });
});
