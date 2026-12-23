"use client";
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";

const SCENES = [
  { phrase: "Bienvenue ! On repère pour toi les postes en animation 3D au Canada.", Dessin: Balle },
  { phrase: "Tous les studios se suivent sur une même ligne du temps.", Dessin: Pistes },
  { phrase: "Une offre paraît, et tes appareils sonnent.", Dessin: Alerte },
  { phrase: "Garde seulement les régions et les postes qui te concernent.", Dessin: Tri },
];
const DERNIERE = SCENES.length - 1;

/** Style avec variables CSS : --d est le délai d'entrée. */
const style = (s: Record<string, string | number>) => s as CSSProperties;

export function Presentation({ fermer }: { fermer: () => void }) {
  // « avant » reste affichée le temps du fondu. « seule » : les scènes avancent sans aide, jusqu'au premier geste.
  const [{ etape, avant, seule }, setVue] = useState({ etape: 0, avant: -1, seule: true }), [part, setPart] = useState(false);
  const cadre = useRef<HTMLElement>(null), origine = useRef<Element>(null), appui = useRef<{ x: number; y: number; t: number }>(null);
  const aller = (vers: number, geste = true) => setVue((v) => {
    const etape = Math.max(0, Math.min(vers, DERNIERE));
    return etape === v.etape ? { ...v, seule: v.seule && !geste } : { etape, avant: v.etape, seule: v.seule && !geste };
  });
  // Le fondu de sortie n'existe pas quand le système demande moins de mouvement : on ferme alors tout de suite.
  const sortir = () => (matchMedia("(prefers-reduced-motion: reduce)").matches ? fermer() : setPart(true));

  useEffect(() => {
    origine.current ??= document.activeElement;
    cadre.current?.focus();
    // À la fermeture, le clavier repart du bouton qui avait ouvert la présentation.
    return () => (origine.current as HTMLElement | null)?.focus();
  }, []);
  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      if (e.key === "Escape") fermer();
      if (e.key === "ArrowRight") aller(etape + 1);
      if (e.key === "ArrowLeft") aller(etape - 1);
    };
    addEventListener("keydown", touche);
    return () => removeEventListener("keydown", touche);
  }, [fermer, etape]);

  /** Glisser change de scène ; toucher l'écran passe à la suivante ; garder le doigt posé met en pause. */
  const lever = (e: PointerEvent) => {
    const a = appui.current;
    appui.current = null;
    if (!a || (e.target as Element).closest("button")) return;
    const dx = e.clientX - a.x, dy = e.clientY - a.y;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) aller(etape + (dx < 0 ? 1 : -1));
    else if (Math.hypot(dx, dy) < 10 && e.timeStamp - a.t < 350) aller(etape + 1);
  };

  return (
    <section ref={cadre} tabIndex={-1} className="presentation" data-part={part || undefined} aria-label="Présentation de l’application"
      onPointerDown={(e) => { appui.current = { x: e.clientX, y: e.clientY, t: e.timeStamp }; }} onPointerUp={lever} onPointerCancel={() => { appui.current = null; }}
      onAnimationEnd={(e) => { if (part && e.target === e.currentTarget) fermer(); }}>
      <button className="passer" onClick={sortir}>Passer la présentation</button>
      <strong className="enseigne"><i aria-hidden="true" />Veille animation 3D</strong>
      <div className="scenes" aria-live="polite">
        {SCENES.map(({ phrase, Dessin }, i) => (i === etape || i === avant) && (
          <div key={i} className="scene" data-sort={i === avant || undefined} aria-hidden={i === avant || undefined} inert={i === avant}>
            <div className="dessin" aria-hidden="true"><div><Dessin /></div></div>
            <h1>{phrase}</h1>
            {i === DERNIERE && <button className="appel" onClick={sortir}>Commencer</button>}
          </div>
        ))}
      </div>
      <div className="points">
        {/* L'animation du point actif donne le rythme : sans animation (réglage du système), rien n'avance tout seul. */}
        {SCENES.map((s, i) => (
          <button key={s.phrase} aria-label={`Écran ${i + 1} sur ${SCENES.length}`} aria-current={i === etape ? "step" : undefined} onClick={() => aller(i)}>
            <i className={i === etape && seule && i < DERNIERE ? "rythme" : undefined} onAnimationEnd={() => aller(i + 1, false)} />
          </button>
        ))}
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
