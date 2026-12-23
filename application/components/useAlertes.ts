"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Preferences } from "@/lib/types";

export type EtatAlertes = "chargement" | "impossibles" | "a-installer" | "bloquees" | "inactives" | "actives";
type Appareil = { id: string; preferences: Preferences };

class Refus extends Error { constructor(message: string, readonly code: number) { super(message); } }

async function appeler(methode: string, chemin: string, corps?: unknown) {
  let r: Response;
  try {
    r = await fetch(chemin, { method: methode, headers: corps ? { "Content-Type": "application/json" } : undefined, body: corps ? JSON.stringify(corps) : undefined });
  } catch {
    throw new Refus("Pas de connexion. Réessaie quand tu seras en ligne.", 0);
  }
  if (!r.ok) throw new Refus((await r.json().catch(() => null))?.erreur ?? "Le serveur ne répond pas. Réessaie dans un instant.", r.status);
  return r.status === 204 ? null : r.json();
}

const enOctets = (cle: string) => Uint8Array.from(atob(cle.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const memeCle = (a: ArrayBuffer | null, b: Uint8Array) => { const x = a && new Uint8Array(a); return !!x && x.length === b.length && x.every((v, i) => v === b[i]); };
const iOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const nomAppareil = () => (iOS() ? "iPhone ou iPad" : /Android/.test(navigator.userAgent) ? "Android" : /Windows/.test(navigator.userAgent) ? "Windows" : /Mac/.test(navigator.userAgent) ? "Mac" : "Autre");

export function useAlertes(clePublique: string) {
  const [etat, setEtat] = useState<EtatAlertes>("chargement");
  const [appareil, setAppareil] = useState<Appareil | null>(null);
  const [message, setMessage] = useState<{ texte: string; erreur: boolean } | null>(null);
  const [occupe, setOccupe] = useState(false);
  const demande = useRef(0);

  const inscrire = useCallback(async (abonnement: PushSubscription) => {
    setAppareil(await appeler("POST", "/api/appareils", { abonnement, nom: nomAppareil() }));
    setEtat("actives");
  }, []);

  useEffect(() => {
    (async () => {
      if (!("serviceWorker" in navigator)) return setEtat("impossibles");
      const sw = await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
      if (!("PushManager" in window) || !("Notification" in window)) return setEtat(iOS() ? "a-installer" : "impossibles");
      if (Notification.permission === "denied") return setEtat("bloquees");
      const abonnement = await sw.pushManager.getSubscription();
      if (!abonnement || Notification.permission !== "granted") return setEtat("inactives");
      if (!memeCle(abonnement.options.applicationServerKey, enOctets(clePublique))) { await abonnement.unsubscribe(); return setEtat("inactives"); }
      await inscrire(abonnement); // à chaque ouverture, on vérifie que le serveur connaît toujours l'appareil
    })().catch((e) => { setEtat("inactives"); setMessage({ texte: e instanceof Refus ? e.message : "Les alertes n’ont pas pu être vérifiées. Recharge la page.", erreur: true }); });
  }, [clePublique, inscrire]);

  const faire = async (action: () => Promise<string | void>) => {
    setOccupe(true); setMessage(null);
    try {
      const texte = await action();
      if (texte) setMessage({ texte, erreur: false });
    } catch (e) {
      if (e instanceof Refus && e.code === 404) { setAppareil(null); setEtat("inactives"); }
      setMessage({ texte: e instanceof Refus ? e.message : "Ton navigateur a refusé l’activation. Vérifie ses réglages de notification, puis réessaie.", erreur: true });
    } finally {
      setOccupe(false);
    }
  };

  return {
    etat, message, occupe, preferences: appareil?.preferences ?? null,
    activer: () => faire(async () => {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") { setEtat(permission === "denied" ? "bloquees" : "inactives"); return; }
      const sw = await navigator.serviceWorker.ready;
      await inscrire(await sw.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: enOctets(clePublique) }));
      return "Alertes activées sur cet appareil.";
    }),
    desactiver: () => faire(async () => {
      if (appareil) await appeler("DELETE", `/api/appareils/${appareil.id}`);
      await (await (await navigator.serviceWorker.ready).pushManager.getSubscription())?.unsubscribe();
      setAppareil(null); setEtat("inactives");
    }),
    essayer: () => faire(async () => { await appeler("POST", `/api/appareils/${appareil!.id}/test`); return "Alerte envoyée. Elle devrait apparaître dans quelques secondes."; }),
    changer: async (plus: Partial<Preferences>) => {
      if (!appareil) return;
      const avant = appareil, preferences = { ...appareil.preferences, ...plus }, numero = ++demande.current;
      setAppareil({ ...appareil, preferences }); setMessage(null);
      try { await appeler("PATCH", `/api/appareils/${appareil.id}`, preferences); }
      catch (e) { if (numero === demande.current) { setAppareil(avant); setMessage({ texte: `Choix non enregistré. ${(e as Error).message}`, erreur: true }); } }
    },
  };
}
export type Alertes = ReturnType<typeof useAlertes>;
