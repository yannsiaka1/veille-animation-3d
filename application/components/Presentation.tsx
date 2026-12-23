"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { Alertes } from "./useAlertes";

const SCENES = [
  { titre: "Bienvenue", texte: "Cette application repère pour toi les postes en animation 3D publiés au Canada.", Dessin: Balle },
  { titre: "Tous les studios sur une même ligne du temps", texte: "Chaque losange est une offre, placée à sa date : animation, effets visuels ou jeu vidéo.", Dessin: Pistes },
  { titre: "Une offre paraît, tes appareils sonnent", texte: "Le robot passe toutes les 5 minutes. Touche l’alerte pour ouvrir l’offre.", Dessin: Alerte },
  { titre: "Garde seulement ce qui te concerne", texte: "Filtre par région, type d’animation et niveau. Choisis tes régions d’alerte dans les Réglages.", Dessin: Tri },
];

/** Style avec variables CSS : --d est le délai d'entrée. */
const style = (s: Record<string, string | number>) => s as CSSProperties;

export function Presentation({ alertes, fermer, versReglages }: { alertes: Alertes; fermer: () => void; versReglages: () => void }) {
  const [etape, setEtape] = useState(0), [pause, setPause] = useState(false), cadre = useRef<HTMLElement>(null), avant = useRef<Element>(null);
  const { titre: nom, texte, Dessin } = SCENES[etape], derniere = etape === SCENES.length - 1;
  const suivante = () => setEtape((e) => Math.min(e + 1, SCENES.length - 1));

  useEffect(() => {
    avant.current ??= document.activeElement;
    cadre.current?.focus();
    // À la fermeture, le clavier repart du bouton qui avait ouvert la présentation.
    return () => (avant.current as HTMLElement | null)?.focus();
  }, []);
  useEffect(() => {
    // Le bouton touché peut disparaître à la dernière scène : on ne perd pas la place du clavier.
    if (!cadre.current?.contains(document.activeElement)) cadre.current?.focus();
  }, [etape]);
  useEffect(() => {
    const touche = (e: KeyboardEvent) => { if (e.key === "Escape") fermer(); };
    addEventListener("keydown", touche);
    return () => removeEventListener("keydown", touche);
  }, [fermer]);

  return (
    <section ref={cadre} tabIndex={-1} className="presentation" data-pause={pause || undefined} aria-label="Présentation de l’application">
      <div className="avance">
        {/* La barre qui se remplit fait avancer la scène : sans animation (réglage du système), rien n'avance tout seul. */}
        <div aria-hidden="true">{SCENES.map((s, i) => <span key={s.titre} data-etat={i < etape ? "faite" : i === etape ? "en-cours" : undefined}><i onAnimationEnd={i === etape && !derniere ? suivante : undefined} /></span>)}</div>
        {!derniere && (
          <button className="pause" onClick={() => setPause(!pause)} aria-label={pause ? "Reprendre" : "Mettre en pause"}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={pause ? "M8 5l11 7-11 7z" : "M8 5v14M16 5v14"} /></svg>
          </button>
        )}
        <button className="passer" onClick={fermer}>Passer</button>
      </div>
      <div className="scene" aria-hidden="true"><div key={etape}><Dessin /></div></div>
      <div className="propos">
        <div aria-live="polite">
          <div key={etape} className="texte">
            <h1>{nom}</h1>
            <p>{texte}</p>
          </div>
        </div>
        <div className="actions">
          {!derniere ? <button className="appel" onClick={suivante}>Suivant</button>
            : alertes.etat === "inactives" ? <><button className="appel" onClick={() => { alertes.activer(); fermer(); }}>Activer les alertes</button><button className="passer" onClick={fermer}>Voir les offres d’abord</button></>
            : alertes.etat === "a-installer" ? <><button className="appel" onClick={() => { fermer(); versReglages(); }}>Voir comment l’installer</button><button className="passer" onClick={fermer}>Voir les offres d’abord</button></>
            : <button className="appel" onClick={fermer}>Voir les offres</button>}
        </div>
      </div>
    </section>
  );
}

/** Hauteur de la balle au moment p (0 à 1) : trois rebonds de plus en plus petits. */
function hauteur(p: number) {
  const [centre, demi, haut] = p < 0.28 ? [0, 0.28, 170] : p < 0.56 ? [0.42, 0.14, 110] : p < 0.78 ? [0.67, 0.11, 52] : [0.89, 0.11, 16];
  return -haut * (1 - ((p - centre) / demi) ** 2);
}
const TRACES = [0.08, 0.16, 0.23, 0.28, 0.34, 0.42, 0.5, 0.56, 0.62, 0.67, 0.73, 0.78];

function Balle() {
  return (
    <>
      <span className="sol" />
      {TRACES.map((p) => <span key={p} className="trace" style={style({ left: `${Math.round(35 + 220 * p)}px`, top: `${Math.round(193 + hauteur(p))}px`, opacity: (0.2 + p * 0.45).toFixed(2), "--d": `${Math.round(p * 2400)}ms` })} />)}
      <span className="balle"><span><span><span /></span></span></span>
    </>
  );
}

const PISTES: [string, number[]][] = [["Animation", [14, 46, 78]], ["VFX", [28, 60, 90]], ["Jeu vidéo", [8, 36, 54, 72, 96]]];
function Pistes() {
  return PISTES.map(([nom, points], i) => (
    <div key={nom} className="rangee" style={style({ top: `${28 + i * 74}px`, "--d": `${i * 160}ms` })}>
      <b>{nom}</b>
      <span>{points.map((x, j) => <i key={x} className={(i + j) % 2 ? "cle passee" : "cle"} style={style({ left: `${x}%`, "--d": `${500 + i * 160 + j * 190}ms` })} />)}</span>
    </div>
  ));
}

function Alerte() {
  return (
    <>
      <span className="fil" />
      {[30, 96, 168, 251].map((x, i) => <i key={x} className={i === 3 ? "cle" : "cle passee"} style={style({ left: `${x}px`, top: "35px", "--d": i === 3 ? "1250ms" : `${i * 120}ms` })} />)}
      <span className="onde" /><span className="tete-lecture" />
      <span className="ecran portable" /><span className="socle" /><span className="ecran mobile" />
      <span className="bulle" style={style({ left: "92px", top: "118px", width: "122px", "--d": "1450ms" })}>Nouveau poste d’animateur 3D</span>
      <span className="bulle" style={style({ left: "262px", top: "130px", width: "68px", padding: "8px 7px", "--d": "1700ms" })}>Nouveau poste</span>
    </>
  );
}

const TRI: [string, number[], boolean][] = [["Québec", [22, 50, 84], true], ["Ontario", [36, 68], false], ["Colombie-Britannique", [14, 58, 78], false], ["Atlantique", [44], false]];
function Tri() {
  return TRI.map(([nom, points, choisie], i) => (
    <div key={nom} className={choisie ? "region choisie" : "region"} style={style({ top: `${10 + i * 62}px`, "--d": `${i * 120}ms` })}>
      <b>{nom}</b>
      <span>{points.map((x, j) => <span key={x} style={{ left: `${x}%` }}><i className="cle" style={style({ "--d": `${350 + i * 120 + j * 120}ms` })} /></span>)}</span>
    </div>
  ));
}
