// Lance l'application sur cet ordinateur avec une petite base locale : aucun compte nécessaire.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { generateVAPIDKeys } from "web-push";

const PORT_BASE = 54329;
const racine = new URL("..", import.meta.url);
const env = new URL(".env.local", racine);
if (!existsSync(env)) {
  const { publicKey, privateKey } = generateVAPIDKeys();
  await writeFile(env, `DATABASE_URL=postgres://postgres:postgres@127.0.0.1:${PORT_BASE}/postgres
VAPID_PUBLIC_KEY=${publicKey}
VAPID_PRIVATE_KEY=${privateKey}
VAPID_SUBJECT=https://example.com
ROBOT_SECRET=${randomBytes(32).toString("hex")}
`);
}
const db = await PGlite.create("./.pglite");
await db.exec("create schema if not exists auth; create table if not exists auth.users (id uuid primary key, email text);"); // tenue par Supabase en ligne
await db.exec(await readFile(new URL("db/schema.sql", racine), "utf8"));
await new PGLiteSocketServer({ db, port: PORT_BASE, host: "127.0.0.1" }).start();
const next = spawn(process.execPath, ["node_modules/next/dist/bin/next", process.argv[2] === "start" ? "start" : "dev", "-p", process.env.PORT ?? "3000"], { stdio: "inherit" });
next.on("exit", (code) => process.exit(code ?? 0));
