import postgres from "postgres";

export type Sql = postgres.Sql;

export function ouvrir(adresse: string): Sql {
  // prepare: false est exigé par le « transaction pooler » de Supabase.
  const local = /@(127\.0\.0\.1|localhost)[:/]/.test(adresse);
  return postgres(adresse, { prepare: false, max: local ? 1 : 3, idle_timeout: local ? undefined : 20, connect_timeout: 10, ssl: local ? false : "require" });
}

const memoire = globalThis as unknown as { sqlVeille?: Sql };

export function base(): Sql {
  if (!memoire.sqlVeille) {
    const adresse = process.env.DATABASE_URL;
    if (!adresse) throw new Error("DATABASE_URL manque dans la configuration.");
    memoire.sqlVeille = ouvrir(adresse);
  }
  return memoire.sqlVeille;
}
