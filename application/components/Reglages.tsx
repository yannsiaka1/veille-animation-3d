"use client";
import { useEffect, useState } from "react";
import { NOM_REGION, NOM_STUDIOS, REGIONS, SECTEURS, type Compte } from "@/lib/types";
import { PALETTES, retenir, TEMOIN_PALETTE, trouverPalette, type Palette } from "@/lib/palettes";
import { appeler } from "./appeler";
import { CarteCompte } from "./Compte";
import type { Alertes, EtatAlertes } from "./useAlertes";

type Invite = Event & { prompt: () => Promise<{ outcome: string }> };

const TEXTES: Record<EtatAlertes, [string, string]> = {
  chargement: ["Alertes", "Vérification en cours…"],
  actives: ["Alertes activées", "Cet appareil sonne à chaque nouvelle offre."],
  inactives: ["Alertes désactivées", "Cet appareil ne te préviendra pas des nouvelles offres."],
  bloquees: ["Alertes bloquées", "Autorise les notifications de ce site dans les réglages de ton navigateur, puis recharge la page."],
  "a-installer": ["Installe d’abord l’application", "Sur iPhone et iPad, les alertes marchent seulement une fois l’application sur l’écran d’accueil."],
  impossibles: ["Alertes impossibles ici", "Ce navigateur ne les prend pas en charge. Essaie avec Chrome, Edge ou Firefox."],
};

export function Reglages({ alertes, compte, aller, revoir }: { alertes: Alertes; compte: Compte | null; aller: (recherche: string) => void; revoir: () => void }) {
  const { etat, preferences: p, message, occupe } = alertes, active = etat === "actives", [titre, texte] = TEXTES[etat];
  const inverser = <T,>(liste: T[], x: T) => (liste.includes(x) ? liste.filter((y) => y !== x) : [...liste, x]);
  const case_ = (nom: string, coche: boolean, changer: () => void) => <label key={nom} className="choix"><span>{nom}</span><input type="checkbox" checked={coche} onChange={changer} /></label>;
  return (
    <main className="page">
      <h1>Réglages</h1>
      <div className={active ? "carte active" : "carte"}>
        <p><strong>{titre}</strong>{texte}</p>
        {(active || etat === "inactives") && <button className="bascule" role="switch" aria-checked={active} aria-label="Alertes sur cet appareil" disabled={occupe} onClick={active ? alertes.desactiver : alertes.activer}><i /></button>}
      </div>
      {message && <p className="avis" role="status">{message.texte}</p>}
      <CarteCompte compte={compte} aller={aller} />
      {active && p && (
        <>
          <button className="secondaire" disabled={occupe} onClick={alertes.essayer}>Envoyer une alerte d’essai</button>
          <fieldset>
            <legend>M’alerter pour</legend>
            {SECTEURS.map((s) => case_(NOM_STUDIOS[s], p.secteurs.includes(s), () => alertes.changer({ secteurs: inverser(p.secteurs, s) })))}
            {!p.secteurs.length && <p className="avis" role="status">Choisis au moins un type de studio pour recevoir des alertes.</p>}
          </fieldset>
          <fieldset>
            <legend>Dans ces régions</legend>
            {REGIONS.map((r) => case_(NOM_REGION[r], p.regions.includes(r), () => alertes.changer({ regions: inverser(p.regions, r) })))}
            {!p.regions.length && <p className="avis" role="status">Choisis au moins une région pour recevoir des alertes.</p>}
          </fieldset>
          <fieldset>
            <legend>Options</legend>
            {case_("Postes à distance", p.distance, () => alertes.changer({ distance: !p.distance }))}
            {case_("Silence de 22 h à 7 h (les alertes arrivent au matin)", p.silenceNuit, () => alertes.changer({ silenceNuit: !p.silenceNuit }))}
          </fieldset>
        </>
      )}
      <Couleurs partagees={!!compte && !compte.choixEnAttente} />
      <Installer />
      <section>
        <h2>Présentation</h2>
        <p>Quatre scènes courtes qui expliquent l’application.</p>
        <button className="secondaire" onClick={revoir}>Revoir la présentation</button>
      </section>
    </main>
  );
}

function Couleurs({ partagees }: { partagees: boolean }) {
  const [choisie, setChoisie] = useState<Palette | null>(null), [erreur, setErreur] = useState("");
  useEffect(() => setChoisie(trouverPalette(document.documentElement.dataset.palette).id), []);
  const choisir = ({ id, bande }: (typeof PALETTES)[number]) => {
    document.documentElement.dataset.palette = id;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", bande);
    retenir(TEMOIN_PALETTE, id);
    setChoisie(id); setErreur("");
    if (partagees) appeler("PATCH", "/api/compte/reglages", { palette: id }).catch((e) => setErreur(`Couleurs changées ici seulement. ${e.message}`));
  };
  return (
    <fieldset className="filtre couleurs">
      <legend>Couleurs</legend>
      <div>{PALETTES.map((p) => <button key={p.id} aria-pressed={p.id === choisie} onClick={() => choisir(p)}><span className="pastille" data-palette={p.id} aria-hidden="true" />{p.nom}</button>)}</div>
      {erreur && <p className="avis" role="alert">{erreur}</p>}
    </fieldset>
  );
}

function Installer() {
  const [invite, setInvite] = useState<Invite | null>(null), [cas, setCas] = useState<"ios" | "autre" | "installee" | null>(null);
  useEffect(() => {
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    setCas(matchMedia("(display-mode: standalone)").matches ? "installee" : ios ? "ios" : "autre");
    const garder = () => setInvite((window as unknown as { inviteInstallation?: Invite }).inviteInstallation ?? null), finie = () => setCas("installee");
    garder();
    addEventListener("invite-installation", garder); addEventListener("appinstalled", finie);
    return () => { removeEventListener("invite-installation", garder); removeEventListener("appinstalled", finie); };
  }, []);
  if (!cas || cas === "installee") return null;
  return (
    <section>
      <h2>Installer l’application</h2>
      {cas === "ios" ? (
        <ol><li>Ouvre cette page dans Safari.</li><li>Touche le bouton Partager.</li><li>Choisis « Sur l’écran d’accueil ».</li><li>Ouvre l’application depuis son icône, puis active les alertes.</li></ol>
      ) : invite ? (
        <><p>Elle s’ouvrira depuis son icône, comme les autres applications.</p><button className="secondaire" onClick={() => invite.prompt().then((r) => { if (r.outcome === "accepted") setInvite(null); })}>Installer sur cet appareil</button></>
      ) : (
        <p>Dans Chrome ou Edge, ouvre le menu du navigateur et choisis « Installer l’application » ou « Ajouter à l’écran d’accueil ».</p>
      )}
    </section>
  );
}
