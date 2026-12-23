"use client";

export default function Erreur({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="panne">
      <h1>Les offres ne s’affichent pas</h1>
      <p>La base de données ne répond pas. Tes alertes restent actives.</p>
      <button className="principal" onClick={() => { reset(); location.reload(); }}>Recharger les offres</button>
    </main>
  );
}
