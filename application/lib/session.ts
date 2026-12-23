import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import { base } from "./base.ts";
import { lireSession, type Session } from "./compte.ts";
import { ErreurSaisie } from "./appareils.ts";

const TEMOIN_SESSION = "session";

/** La session de cet appareil, lue une seule fois par page. */
export const sessionCourante = cache(async () => lireSession(base(), (await cookies()).get(TEMOIN_SESSION)?.value));
export async function exigerSession(): Promise<Session> {
  const s = await sessionCourante();
  if (!s) throw new ErreurSaisie("Tu n’es plus connecté sur cet appareil. Recharge la page.");
  return s;
}
export const garderSession = async (jeton: string) => (await cookies()).set(TEMOIN_SESSION, jeton, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 31536000 });
export const oublierSession = async () => { (await cookies()).delete(TEMOIN_SESSION); };
