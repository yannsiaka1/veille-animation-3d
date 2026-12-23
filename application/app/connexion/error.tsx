"use client";

export default function Erreur() {
  return (
    <main className="panne">
      <h1>Ton code ne s’affiche pas</h1>
      <p>Le service de connexion ne répond pas. Réessaie dans un instant.</p>
      <button className="principal" onClick={() => location.reload()}>Réessayer</button>
    </main>
  );
}
