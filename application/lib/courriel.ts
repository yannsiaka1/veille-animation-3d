import { createHash, randomBytes } from "node:crypto";
import { ErreurSaisie } from "./appareils.ts";

// Adresse et clé publiques du projet Supabase, faites pour être visibles : elles n'ouvrent aucune table.
const SUPABASE = process.env.SUPABASE_URL ?? "https://kiydfrfzybdekrynxbsh.supabase.co";
const CLE_PUBLIQUE = process.env.SUPABASE_PUBLISHABLE_KEY ?? "sb_publishable_Ql3O1A9LGWiOgUC3Z0hQUQ_sV3ij-g2";

export type Courrier = {
  /** Envoie le lien de connexion ; il ramène à « retour » avec un jeton à usage unique. */
  envoyerLien: (courriel: string, retour: string, verificateur: string) => Promise<void>;
  /** Échange ce jeton contre l'identité prouvée, ou null s'il a expiré ou déjà servi. */
  lireLien: (jeton: string, verificateur: string) => Promise<{ id: string; courriel: string } | null>;
};

const appeler = (chemin: string, corps: unknown) =>
  fetch(`${SUPABASE}/auth/v1/${chemin}`, { method: "POST", headers: { apikey: CLE_PUBLIQUE, "Content-Type": "application/json" }, body: JSON.stringify(corps), signal: AbortSignal.timeout(10_000), cache: "no-store" });

const REFUS: Record<string, string> = {
  email_address_not_authorized: "Pour l’instant, les comptes sont réservés à la personne qui gère l’application.",
  email_address_invalid: "Cette adresse n’est pas acceptée. Vérifie-la.",
  over_email_send_rate_limit: "Trop de demandes. Attends une minute, ou une heure si tu as déjà reçu deux courriels.",
  over_request_rate_limit: "Trop de demandes. Réessaie dans quelques minutes.",
};

export const nouveauVerificateur = () => randomBytes(32).toString("base64url");

export const supabase: Courrier = {
  async envoyerLien(courriel, retour, verificateur) {
    const r = await appeler(`otp?redirect_to=${encodeURIComponent(retour)}`, { email: courriel, create_user: true, code_challenge: createHash("sha256").update(verificateur).digest("base64url"), code_challenge_method: "s256" });
    if (r.ok) return;
    const { error_code } = (await r.json().catch(() => null)) ?? {};
    if (REFUS[error_code]) throw new ErreurSaisie(REFUS[error_code]);
    throw new Error(`Envoi du lien refusé : ${r.status} ${error_code}`);
  },
  async lireLien(jeton, verificateur) {
    const r = await appeler("token?grant_type=pkce", { auth_code: jeton, auth_code_verifier: verificateur });
    if (r.status >= 500) throw new Error(`Lecture du lien impossible : ${r.status}`);
    const { user } = r.ok ? await r.json() : { user: null };
    return user?.id && user.email ? { id: user.id, courriel: user.email } : null;
  },
};
