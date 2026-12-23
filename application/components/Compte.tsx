"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { trouverPalette, type Palette } from "@/lib/palettes";
import { NOM_REGION, NOM_STUDIOS, REGIONS, SECTEURS, type Compte, type ReglagesCompte } from "@/lib/types";
import { appeler } from "./appeler";
import type { Alertes } from "./useAlertes";

type Aller = (recherche: string) => void;

const Retour = ({ vers, children }: { vers: () => void; children: string }) => (
  <button className="retour compte-retour" onClick={vers}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>{children}</button>
);

/** Le titre reçoit le focus à chaque étape, pour que les lecteurs d'écran annoncent le changement. */
function Titre({ children }: { children: string }) {
  const titre = useRef<HTMLHeadingElement>(null);
  useEffect(() => titre.current?.focus(), []);
  return <h1 ref={titre} tabIndex={-1}>{children}</h1>;
}

const JOUR = new Intl.DateTimeFormat("fr-CA", { day: "numeric", month: "long", timeZone: "America/Toronto" });

function useAction() {
  const [occupe, setOccupe] = useState(false), [erreur, setErreur] = useState("");
  const faire = async (action: () => Promise<void>) => {
    setOccupe(true); setErreur("");
    try { await action(); } catch (e) { setErreur((e as Error).message); } finally { setOccupe(false); }
  };
  return { occupe, erreur, setErreur, faire };
}

/** L'invitation dans Réglages, ou le compte déjà ouvert. */
export function CarteCompte({ compte, aller }: { compte: Compte | null; aller: Aller }) {
  return compte ? (
    <section className="carte compte-carte">
      <h2>Mon compte</h2>
      <p>{compte.courriel}</p>
      <button className="secondaire" onClick={() => aller("?page=compte")}>{compte.choixEnAttente ? "Choisir les réglages à garder" : "Voir mon compte"}</button>
    </section>
  ) : (
    <section className="carte compte-carte">
      <h2>Retrouve tout sur tes autres appareils</h2>
      <p>Tes couleurs et tes choix d’alertes te suivent du téléphone à l’ordinateur.</p>
      <button className="principal" onClick={() => aller("?page=connexion")}>Continuer avec mon courriel</button>
      <p className="note">Facultatif : les offres et les alertes marchent sans compte.</p>
    </section>
  );
}

// Le téléphone peut fermer l'application pendant qu'on lit le courriel : la demande est gardée une heure sur l'appareil.
const DEMANDE = "connexion";
type Demande = { id: string; courriel: string; expire: number };
const lireDemande = (): Demande | null => {
  try { const d = JSON.parse(localStorage.getItem(DEMANDE) ?? "null"); if (d?.expire > Date.now()) return d; localStorage.removeItem(DEMANDE); } catch { /* stockage indisponible */ }
  return null;
};
const garderDemande = (d: Demande | null) => { try { if (d) localStorage.setItem(DEMANDE, JSON.stringify(d)); else localStorage.removeItem(DEMANDE); } catch { /* stockage indisponible */ } };

/** Sur la page du code : si la demande vient de ce navigateur, on y retourne avec le code déjà entré. */
export function Continuer({ id, code }: { id: string; code: string }) {
  const [ici, setIci] = useState(false);
  useEffect(() => setIci(lireDemande()?.id === id), [id]);
  return ici && <a className="principal" href={`/?page=connexion#code=${code}`}>Continuer sur cet appareil</a>;
}

const memes = <T,>(a: T[], b: T[]) => a.length === b.length && a.every((x) => b.includes(x));
const differents = (a: ReglagesCompte, b: ReglagesCompte) => {
  const p = a.preferences, q = b.preferences;
  return a.palette !== b.palette || (!!p && !!q && !(memes(p.secteurs, q.secteurs) && memes(p.regions, q.regions) && p.distance === q.distance && p.silenceNuit === q.silenceNuit));
};

export function Connexion({ aller }: { aller: Aller }) {
  const [demande, setDemande] = useState<Demande | null>(null), [courriel, setCourriel] = useState(""), [code, setCode] = useState("");
  const [renvoye, setRenvoye] = useState(false);
  const { occupe, erreur, setErreur, faire } = useAction();
  useEffect(() => {
    const d = lireDemande(), recu = /^#code=(\d{6})$/.exec(location.hash)?.[1];
    setDemande(d);
    if (recu) { if (d) setCode(recu); history.replaceState(null, "", location.pathname + location.search); }
  }, []);

  const envoyer = (adresse: string) => faire(async () => {
    const { demande: id } = await appeler("POST", "/api/compte/lien", { courriel: adresse });
    const d = { id, courriel: adresse.trim(), expire: Date.now() + 3600_000 };
    setRenvoye(!!demande); setCode(""); garderDemande(d); setDemande(d);
  });
  const connecter = (e: FormEvent) => {
    e.preventDefault();
    if (code.length < 6) return setErreur("Entre les 6 chiffres du code.");
    faire(async () => {
      await appeler("POST", "/api/compte/session", { demande: demande!.id, code });
      garderDemande(null);
      location.replace("/?page=compte"); // la page se recharge, connectée, sur le choix des réglages
    });
  };
  const avis = erreur && <p className="avis" role="alert">{erreur}</p>;

  if (demande) return (
    <main className="page compte" key="code">
      <Retour vers={() => { garderDemande(null); setCourriel(demande.courriel); setDemande(null); setErreur(""); }}>Changer de courriel</Retour>
      <Titre>Entre ton code</Titre>
      <ol>
        <li>Dans les 5 minutes, ouvre le courriel envoyé à <strong>{demande.courriel}</strong>. Il vient de Supabase et il est en anglais, c’est normal.</li>
        <li>Touche le lien : une page affiche ton code à 6 chiffres.</li>
        <li>Reviens ici et entre-le.</li>
      </ol>
      <form onSubmit={connecter} noValidate>
        <label className="code">Code à 6 chiffres
          <span>
            <input value={code} onChange={(e) => { setCode(e.target.value.replace(/\D/g, "").slice(0, 6)); setErreur(""); }} inputMode="numeric" autoComplete="one-time-code" aria-invalid={!!erreur} />
            {[0, 1, 2, 3, 4, 5].map((i) => <i key={i} aria-hidden="true" data-ici={i === Math.min(code.length, 5) || undefined}>{code[i]}</i>)}
          </span>
        </label>
        {avis}
        <button className="principal" disabled={occupe}>Me connecter</button>
      </form>
      <p>Rien reçu ? Regarde dans les courriels indésirables.</p>
      <button className="lien" disabled={occupe} onClick={() => envoyer(demande.courriel)}>Renvoyer un lien</button>
      <p role="status">{renvoye && !erreur && "Nouveau lien envoyé. L’ancien ne marche plus."}</p>
    </main>
  );
  return (
    <main className="page compte" key="courriel">
      <Retour vers={() => aller("?page=reglages")}>Réglages</Retour>
      <Titre>Quel est ton courriel ?</Titre>
      <p>On t’envoie un lien qui affiche un code à 6 chiffres. Aucun mot de passe à retenir.</p>
      <form onSubmit={(e) => { e.preventDefault(); envoyer(courriel); }} noValidate>
        <label className="recherche">Courriel<input type="email" value={courriel} onChange={(e) => { setCourriel(e.target.value); setErreur(""); }} autoComplete="email" placeholder="toi@exemple.ca" aria-invalid={!!erreur} /></label>
        {avis}
        <button className="principal" disabled={occupe}>Recevoir mon code</button>
      </form>
      <p>Première visite ? Ton compte se crée tout seul une fois le code entré.</p>
      <p className="note">Ton courriel sert seulement à te connecter. Supabase, qui garde les données de l’application, s’en sert pour t’envoyer le lien.</p>
    </main>
  );
}

/** Juste après la connexion. Le choix attend sur le serveur : fermer l'application ne le fait pas à la place de la personne. */
export function QuelsReglages({ compte, alertes }: { compte: Compte; alertes: Alertes }) {
  const { occupe, erreur, faire } = useAction(), [palette, setPalette] = useState<Palette | null>(null);
  useEffect(() => setPalette(trouverPalette(document.documentElement.dataset.palette).id), []);
  const pret = !!palette && alertes.etat !== "chargement", ici: ReglagesCompte = { palette, preferences: alertes.preferences };
  const garder = (qui: "compte" | "appareil") => faire(async () => {
    await appeler("POST", "/api/compte/reglages", { garder: qui, palette, appareil: alertes.id });
    location.replace("/?page=compte");
  });
  // Rien à demander si le compte est neuf ou si tout est déjà pareil.
  const evident = !pret ? null : !compte.reglages.palette ? "appareil" : differents(compte.reglages, ici) ? null : "compte", lance = useRef(false);
  useEffect(() => { if (evident && !lance.current) { lance.current = true; garder(evident); } });
  const avis = erreur && <p className="avis" role="alert">{erreur}</p>;

  if (!pret || evident) return (
    <main className="page compte" key="enregistrement">
      <Titre>Mon compte</Titre>
      {erreur ? <>{avis}<button className="principal" disabled={occupe} onClick={() => garder(evident!)}>Réessayer</button></> : <p role="status">Enregistrement de tes réglages…</p>}
    </main>
  );
  return (
    <main className="page compte" key="choix">
      <Titre>Quels réglages garder ?</Titre>
      <p>Cet appareil et ton compte n’ont pas les mêmes.</p>
      <Resume titre="Ton compte" r={compte.reglages} complet={!!ici.preferences} />
      <Resume titre="Cet appareil" r={ici} complet={!!compte.reglages.preferences} />
      {avis}
      <button className="principal" disabled={occupe} onClick={() => garder("compte")}>Utiliser ceux de mon compte</button>
      <button className="secondaire" disabled={occupe} onClick={() => garder("appareil")}>Garder ceux de cet appareil</button>
    </main>
  );
}

function Resume({ titre, r, complet }: { titre: string; r: ReglagesCompte; complet: boolean }) {
  const p = complet ? r.preferences : null;
  return (
    <section className="carte compte-carte">
      <h2>{titre}</h2>
      <ul>
        <li>Couleurs : {trouverPalette(r.palette ?? undefined).nom}</li>
        {p && <>
          <li>{p.secteurs.length === SECTEURS.length ? "Tous les studios" : p.secteurs.map((s) => NOM_STUDIOS[s]).join(", ") || "Aucun type de studio"}</li>
          <li>{p.regions.length === REGIONS.length ? "Tout le Canada" : p.regions.map((x) => NOM_REGION[x]).join(", ") || "Aucune région"}{p.distance ? "" : ", sans les postes à distance"}</li>
          <li>{p.silenceNuit ? "Silence de 22 h à 7 h" : "Alertes jour et nuit"}</li>
        </>}
      </ul>
    </section>
  );
}

export function MonCompte({ compte, alertes, aller, relire }: { compte: Compte; alertes: Alertes; aller: Aller; relire: () => void }) {
  const [supprime, setSupprime] = useState(false), [retire, setRetire] = useState("");
  const { occupe, erreur, setErreur, faire } = useAction();
  const quitter = (chemin: string) => faire(async () => { await appeler("DELETE", chemin); location.assign("/?page=reglages"); });
  const avis = erreur && <p className="avis" role="alert">{erreur}</p>;

  if (supprime) return (
    <main className="page compte" key="supprimer">
      <Retour vers={() => { setSupprime(false); setErreur(""); }}>Mon compte</Retour>
      <Titre>Supprimer ton compte ?</Titre>
      <p>Ton courriel et tes réglages enregistrés seront effacés tout de suite. Cette action est définitive.</p>
      <section className="carte compte-carte">
        <h2>Ce qui reste</h2>
        <p>L’application et les alertes continuent de marcher sur chaque appareil, avec ses réglages actuels.</p>
      </section>
      {avis}
      <button className="principal" onClick={() => { setSupprime(false); setErreur(""); }}>Garder mon compte</button>
      <button className="secondaire" disabled={occupe} onClick={() => quitter("/api/compte")}>Supprimer définitivement</button>
    </main>
  );
  return (
    <main className="page compte" key="compte">
      <Retour vers={() => aller("?page=reglages")}>Réglages</Retour>
      <Titre>Mon compte</Titre>
      <p>{compte.courriel}</p>
      {avis}
      <section>
        <h2>Mes appareils</h2>
        <p>Retirer un appareil le déconnecte du compte. Ses alertes continuent, avec ses réglages actuels.</p>
        <ul>
          {compte.appareils.map((a) => (
            <li key={a.id} className="studio">
              <div><strong>{a.nom}</strong><span>{a.ici ? "Cet appareil, alertes " : "Alertes "}{(a.ici ? alertes.etat === "actives" : a.alertes) ? "activées" : "désactivées"}, connecté le {JOUR.format(a.connecteLe)}</span></div>
              {!a.ici && <button className="lien" disabled={occupe} aria-label={`Retirer ${a.nom}`} onClick={() => faire(async () => { await appeler("DELETE", `/api/compte/appareils/${a.id}`); setRetire(`${a.nom} est retiré.`); relire(); })}>Retirer</button>}
            </li>
          ))}
        </ul>
        <p role="status">{retire}</p>
      </section>
      <section>
        <h2>Mes données</h2>
        <p>Ton courriel, tes réglages et la liste de tes appareils.</p>
        <a className="secondaire" href="/api/compte" download>Télécharger mes données</a>
      </section>
      <section>
        <button className="secondaire" disabled={occupe} onClick={() => quitter("/api/compte/session")}>Me déconnecter</button>
        <button className="lien" onClick={() => { setErreur(""); setSupprime(true); }}>Supprimer mon compte</button>
      </section>
    </main>
  );
}
