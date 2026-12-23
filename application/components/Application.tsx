"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { retenir, TEMOIN_PALETTE, TEMOIN_PRESENTATION } from "@/lib/palettes";
import type { Compte, Donnees } from "@/lib/types";
import { Connexion, MonCompte, QuelsReglages } from "./Compte";
import { Offres } from "./Offres";
import { Presentation } from "./Presentation";
import { Reglages } from "./Reglages";
import { Studios } from "./Studios";
import { useAlertes } from "./useAlertes";

const PAGES = [
  { id: "offres", nom: "Offres", icone: "M4 7h16M4 12h16M4 17h10" },
  { id: "studios", nom: "Studios", icone: "M4 20V8l8-4 8 4v12M9 20v-6h6v6" },
  { id: "reglages", nom: "Réglages", icone: "M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4" },
];

type Props = { donnees: Donnees; compte: Compte | null; clePublique: string; premiereFois: boolean; rendueLe: string };
export const Application = (props: Props) => <Suspense><Contenu {...props} /></Suspense>;

function Contenu({ donnees, compte, clePublique, premiereFois, rendueLe }: Props) {
  const routeur = useRouter(), params = useSearchParams(), choixEnAttente = !!compte?.choixEnAttente, alertes = useAlertes(clePublique, choixEnAttente ? null : compte?.reglages.preferences ?? null);
  const [maintenant, setMaintenant] = useState(() => Date.parse(rendueLe));
  const [presente, setPresente] = useState(premiereFois);
  const finir = useCallback(() => { retenir(TEMOIN_PRESENTATION, "vue"); setPresente(false); }, []);
  const demandee = params.get("page"), dansCompte = demandee === "connexion" || demandee === "compte", page = dansCompte ? "reglages" : PAGES.some((p) => p.id === demandee) ? demandee! : "offres", offreId = params.get("offre");

  useEffect(() => {
    // À jour quand on revient dans l'application, quand une alerte arrive, et toutes les 5 minutes.
    const rafraichir = () => { if (!document.hidden) { setMaintenant(Date.now()); routeur.refresh(); } };
    const horloge = setInterval(() => setMaintenant(Date.now()), 60_000), relecture = setInterval(rafraichir, 300_000);
    const recevoir = (e: MessageEvent) => {
      if (e.data?.type === "ouvrir") { setPresente(false); history.pushState(null, "", new URL(e.data.url, location.origin).search || "/"); }
      rafraichir();
    };
    document.addEventListener("visibilitychange", rafraichir);
    navigator.serviceWorker?.addEventListener("message", recevoir);
    return () => { clearInterval(horloge); clearInterval(relecture); document.removeEventListener("visibilitychange", rafraichir); navigator.serviceWorker?.removeEventListener("message", recevoir); };
  }, [routeur]);

  // Les couleurs du compte restent sur l'appareil, même après la déconnexion.
  const couleurs = !choixEnAttente && compte?.reglages.palette;
  useEffect(() => { if (couleurs) retenir(TEMOIN_PALETTE, couleurs); }, [couleurs]);

  useEffect(() => {
    // Le navigateur propose l'installation une seule fois, parfois avant l'ouverture des Réglages : on garde l'invitation.
    const garder = (e: Event) => { e.preventDefault(); Object.assign(window, { inviteInstallation: e }); dispatchEvent(new Event("invite-installation")); };
    addEventListener("beforeinstallprompt", garder);
    return () => removeEventListener("beforeinstallprompt", garder);
  }, []);

  const aller = (recherche: string) => { history.pushState(null, "", recherche || "/"); if (!recherche.includes("offre=")) window.scrollTo(0, 0); };

  return (
    <>
    {presente && <Presentation fermer={finir} />}
    <div className="appli" inert={presente}>
      <nav className="onglets" aria-label="Sections">
        <strong className="marque">Veille animation 3D</strong>
        {PAGES.map((p) => (
          <button key={p.id} aria-current={page === p.id ? "page" : undefined} onClick={() => aller(p.id === "offres" ? "" : `?page=${p.id}`)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={p.icone} /></svg>{p.nom}
          </button>
        ))}
      </nav>
      {page === "offres" && <Offres donnees={donnees} maintenant={maintenant} offreId={offreId} alertes={alertes} ouvrir={(id) => aller(id ? `?offre=${id}` : "")} versReglages={() => aller("?page=reglages")} />}
      {page === "studios" && <Studios studios={donnees.studios} />}
      {page === "reglages" && !dansCompte && <Reglages alertes={alertes} compte={compte} aller={aller} revoir={() => setPresente(true)} />}
      {dansCompte && (!compte ? <Connexion aller={aller} /> : choixEnAttente ? <QuelsReglages compte={compte} alertes={alertes} /> : <MonCompte compte={compte} alertes={alertes} aller={aller} relire={() => routeur.refresh()} />)}
    </div>
    </>
  );
}
