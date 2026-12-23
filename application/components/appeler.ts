export class Refus extends Error { constructor(message: string, readonly code: number) { super(message); } }

export async function appeler(methode: string, chemin: string, corps?: unknown) {
  let r: Response;
  try {
    r = await fetch(chemin, { method: methode, headers: corps ? { "Content-Type": "application/json" } : undefined, body: corps ? JSON.stringify(corps) : undefined });
  } catch {
    throw new Refus("Pas de connexion. Réessaie quand tu seras en ligne.", 0);
  }
  if (!r.ok) throw new Refus((await r.json().catch(() => null))?.erreur ?? "Le serveur ne répond pas. Réessaie dans un instant.", r.status);
  return r.status === 204 ? null : r.json();
}
