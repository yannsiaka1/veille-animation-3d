import type { Studio } from "@/lib/types";

export function Studios({ studios }: { studios: Studio[] }) {
  const surveilles = studios.filter((s) => s.surveille).length;
  return (
    <main className="page">
      <h1>Studios</h1>
      <p>{surveilles} studios surveillés au Canada, sur {studios.length} connus. Les autres seront ajoutés par étapes.</p>
      <ul>
        {studios.map((s) => (
          <li key={s.id} className="studio">
            <div>{/^https?:/.test(s.site) ? <a href={s.site} target="_blank" rel="noopener noreferrer">{s.nom}</a> : <strong>{s.nom}</strong>}<span>{s.region}</span></div>
            <span className={s.surveille ? "etat oui" : "etat"}>{s.enPanne ? "Site en panne" : s.surveille ? "Surveillé" : "À venir"}</span>
          </li>
        ))}
      </ul>
    </main>
  );
}
