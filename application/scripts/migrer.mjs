// Crée les tables dans la base indiquée par DATABASE_URL.
import { readFile } from "node:fs/promises";
import postgres from "postgres";
const adresse = process.env.DATABASE_URL;
if (!adresse) throw new Error("DATABASE_URL manque dans .env.local");
const sql = postgres(adresse, { prepare: false, max: 1, onnotice: () => {}, ssl: /@(127\.0\.0\.1|localhost)[:/]/.test(adresse) ? false : "require" });
await sql.unsafe(await readFile(new URL("../db/schema.sql", import.meta.url), "utf8"));
await sql.end();
console.log("Base prête.");
