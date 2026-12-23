"use client";
import { useEffect, useRef, useState } from "react";
import { NOM_REGION, NOM_SECTEUR, SECTEURS, type Donnees, type Offre } from "@/lib/types";
import { AUCUN, basculer, filtrer, groupes, sansFiltres, type Choix, type Option } from "./filtres";
import { dateCourte, dateDe, dateLongue, estNouvelle, estRecente, ilYa, JOURS_LIGNE, majuscule, position, ville } from "./temps";
import { niveau, specialite } from "@/lib/classement";
import type { Alertes } from "./useAlertes";

type Props = { donnees: Donnees; maintenant: number; offreId: string | null; alertes: Alertes; ouvrir: (id: string | null) => void; versReglages: () => void };

export function Offres({ donnees, maintenant, offreId, alertes, ouvrir, versReglages }: Props) {
  const [choix, setChoix] = useState<Choix>(AUCUN), panneau = useRef<HTMLDialogElement>(null);
  const visibles = filtrer(donnees.offres, choix, maintenant), recentes = visibles.filter((o) => estRecente(o, maintenant)), anciennes = visibles.filter((o) => !estRecente(o, maintenant));
  const listes = groupes(donnees.offres, choix, maintenant), actives = listes.flatMap((g) => g.options.filter((x) => x.choisie));
  // Sur ordinateur, changer un filtre ramène à la première offre de la nouvelle liste.
  const changer = (c: Choix) => { setChoix(c); if (offreId) ouvrir(null); };
  const filtres = <Filtres listes={listes} choisir={(x) => changer(basculer(choix, x))} />;
  const choisie = donnees.offres.find((o) => o.id === offreId), affichee = offreId ? choisie : visibles[0];
  const retard = !donnees.verifieLe || maintenant - Date.parse(donnees.verifieLe) > 20 * 60_000;

  return (
    <div className={offreId ? "offres detail-ouvert" : "offres"}>
      <header className="bande">
        <h1 key={recentes.length}>{recentes.length ? `${recentes.length} offre${recentes.length > 1 ? "s récentes" : " récente"}` : "Aucune offre récente"}</h1>
        <p>Animation 3D au Canada. {donnees.verifieLe ? `Vérifié ${ilYa(donnees.verifieLe, maintenant)}.` : "Le robot n’est pas encore passé."}</p>
        <div className="pistes">
          {SECTEURS.map((s) => {
            const points = donnees.offres.filter((o) => o.secteurs.includes(s)).map((o) => ({ o, p: position(o, maintenant) })).filter((x) => x.p !== null);
            return (
              <button key={s} aria-pressed={choix.secteur === s} aria-label={`Filtrer : ${NOM_SECTEUR[s]}, offres des ${JOURS_LIGNE} derniers jours : ${points.length}`} onClick={() => changer({ ...choix, secteur: choix.secteur === s ? null : s })}>
                <span>{NOM_SECTEUR[s]}</span>
                <span className="piste">{points.map(({ o, p }) => <i key={o.id} className={estNouvelle(o, maintenant) ? "neuve" : undefined} data-hors={visibles.includes(o) ? undefined : ""} style={{ left: `${p! * 100}%` }} />)}</span>
              </button>
            );
          })}
          <span className="tete" aria-hidden="true" />
        </div>
        <div className="axe" aria-hidden="true"><span>{dateCourte(maintenant - JOURS_LIGNE * 864e5)}</span><span>{dateCourte(maintenant - (JOURS_LIGNE / 2) * 864e5)}</span><strong>Aujourd’hui</strong></div>
      </header>

      <main className="colonnes">
        <aside className="colonne-filtres" aria-label="Filtres">
          <div className="entete"><h2>Filtres</h2>{actives.length > 0 && <button className="lien" onClick={() => changer(sansFiltres(choix))}>Effacer</button>}</div>
          {filtres}
        </aside>
        <section className="liste" aria-label="Liste des offres">
          {retard && donnees.verifieLe && <p className="avis" role="status">Le robot a du retard : les alertes peuvent arriver plus tard que prévu.</p>}
          {["inactives", "a-installer"].includes(alertes.etat) && (
            <div className="invite">
              <p><strong>Reçois une alerte à chaque nouvelle offre</strong>{alertes.etat === "a-installer" ? "Il faut d’abord installer l’application." : "Sur cet appareil, même quand l’application est fermée."}</p>
              {alertes.etat === "a-installer" ? <button className="principal" onClick={versReglages}>Voir comment</button> : <button className="principal" disabled={alertes.occupe} onClick={alertes.activer}>Activer les alertes</button>}
            </div>
          )}
          {alertes.message && <p className="avis" role="status">{alertes.message.texte}</p>}
          <div className="chercher">
            <label className="recherche">Chercher un poste ou un studio<input type="search" value={choix.recherche} onChange={(e) => changer({ ...choix, recherche: e.target.value })} placeholder="Ex. : Ubisoft, technique" /></label>
            <button className="principal ouvrir-filtres" aria-haspopup="dialog" onClick={() => { panneau.current?.showModal(); panneau.current?.querySelector("h2")?.focus(); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M7 12h10M10 17h4" /></svg>Filtres{actives.length > 0 && ` (${actives.length})`}</button>
          </div>
          {actives.length > 0 && <div className="puces">{actives.map((x) => <button key={x.cle + x.valeur} aria-label={`Retirer le filtre ${x.valeur}`} onClick={() => changer(basculer(choix, x))}>{x.valeur}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" /></svg></button>)}</div>}
          <Groupe titre="Moins de 30 jours" {...{ offres: recentes, maintenant, ouvrir, active: affichee?.id }} />
          <Groupe titre="Plus anciennes ou sans date, encore ouvertes" {...{ offres: anciennes, maintenant, ouvrir, active: affichee?.id }} />
          {!visibles.length && (
            <div className="vide">
              <strong>{donnees.offres.length ? "Aucune offre avec ces filtres" : "Aucune offre pour le moment"}</strong>
              <p>{donnees.offres.length ? "Retire un filtre, ou attends l’alerte de la prochaine offre." : "Les offres apparaîtront ici après le prochain passage du robot."}</p>
              {donnees.offres.length > 0 && <button className="principal" onClick={() => changer(AUCUN)}>Voir toutes les offres</button>}
            </div>
          )}
        </section>
        {(offreId || affichee) && <Detail key={affichee?.id ?? "absente"} offre={affichee} maintenant={maintenant} demandee={!!offreId} fermer={() => ouvrir(null)} />}
      </main>

      <dialog ref={panneau} className="panneau" aria-label="Filtres" onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
        <div>
          <div className="entete"><h2 tabIndex={-1}>Filtres</h2><button className="lien" disabled={!actives.length} onClick={() => changer(sansFiltres(choix))}>Tout effacer</button></div>
          <div className="defile">{filtres}</div>
          <button className="principal" onClick={() => panneau.current?.close()}>{visibles.length ? `Voir ${visibles.length} offre${visibles.length > 1 ? "s" : ""}` : "Aucune offre avec ces filtres"}</button>
        </div>
      </dialog>
    </div>
  );
}

function Filtres({ listes, choisir }: { listes: ReturnType<typeof groupes>; choisir: (x: Option) => void }) {
  return listes.map((g) => (
    <fieldset key={g.cle} className="filtre">
      <legend>{g.titre}</legend>
      <div>{g.options.map((x) => <button key={x.valeur} aria-pressed={x.choisie} data-vide={!x.nombre && !x.choisie ? "" : undefined} onClick={() => choisir(x)}>{x.valeur}<span>{x.nombre}</span></button>)}</div>
    </fieldset>
  ));
}

function Groupe({ titre, offres, maintenant, ouvrir, active }: { titre: string; offres: Offre[]; maintenant: number; ouvrir: (id: string) => void; active?: string }) {
  if (!offres.length) return null;
  return (
    <>
      <h2>{titre}</h2>
      <ul>
        {offres.map((o, i) => (
          <li key={o.id} style={{ animationDelay: `${Math.min(i * 45, 360)}ms` }}>
            <button className="ligne" data-active={o.id === active || undefined} onClick={() => ouvrir(o.id)}>
              <strong>{o.titre}</strong>
              <span>{[o.studio, !o.studio.includes(ville(o.lieu)) && ville(o.lieu)].filter(Boolean).join(", ")}</span>
              <small>{estNouvelle(o, maintenant) && <mark>Nouveau</mark>}{o.dateConnue ? majuscule(ilYa(dateDe(o), maintenant)) : "Date de publication inconnue"}</small>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

function Detail({ offre, maintenant, demandee, fermer }: { offre?: Offre; maintenant: number; demandee: boolean; fermer: () => void }) {
  const titre = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (demandee) { titre.current?.focus({ preventScroll: true }); if (innerWidth < 1000) window.scrollTo(0, 0); } }, [demandee]);
  const retour = <button className="retour" onClick={fermer}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>Retour</button>;
  if (!offre) return <article className="detail">{retour}<h2 ref={titre} tabIndex={-1}>Cette offre n’est plus en ligne</h2><p>Le studio l’a retirée de son site.</p></article>;
  const faits = [["Lieu", [ville(offre.lieu), offre.regions.map((r) => NOM_REGION[r]).join(", "), offre.distance && "à distance"].filter(Boolean).join(", ")], ["Secteur", offre.secteurs.map((s) => NOM_SECTEUR[s]).join(", ")], ["Type", specialite(offre.titre, offre.secteurs)], ["Niveau", niveau(offre.titre)], ["Emploi", offre.emploi], ["Publiée", offre.publieeLe && `${dateLongue(offre.publieeLe)}, ${ilYa(offre.publieeLe, maintenant)}`], ["Repérée", dateLongue(offre.repereeLe)]].filter((f) => f[1] && f[1] !== "Non précisé");
  return (
    <article className="detail">
      {retour}
      <p>{offre.studio}</p>
      <h2 ref={titre} tabIndex={-1}>{offre.titre}</h2>
      <dl>{faits.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <a className="principal" href={offre.url} target="_blank" rel="noopener noreferrer">Voir l’offre chez {offre.studio}</a>
    </article>
  );
}
