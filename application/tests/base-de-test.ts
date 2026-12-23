import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { ouvrir } from "../lib/base.ts";

/** Une vraie base Postgres en mémoire, jointe par le même pilote qu'en production. */
export async function baseDeTest(port: number) {
  const db = await PGlite.create();
  await db.exec(await readFile(new URL("../db/schema.sql", import.meta.url), "utf8"));
  const serveur = new PGLiteSocketServer({ db, port, host: "127.0.0.1" });
  await serveur.start();
  const sql = ouvrir(`postgres://postgres:postgres@127.0.0.1:${port}/postgres`);
  return { sql, vider: () => sql`truncate studios, offres, appareils, envois, passages cascade`, fermer: async () => { await sql.end(); await serveur.stop(); await db.close(); } };
}
