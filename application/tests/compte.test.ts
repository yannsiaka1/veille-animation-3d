import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { changerPreferences, inscrire, lirePreferences } from "../lib/appareils.ts";
import { choisirPalette, connecter, deconnecter, demanderLien, ESSAIS_CODE, lireCompte, lireCourriel, lireSession, nommerAppareil, ouvrirLien, partagerPreferences, rattacher, supprimerCompte } from "../lib/compte.ts";
import { supabase, type Courrier } from "../lib/courriel.ts";
import type { Preferences } from "../lib/types.ts";
import { baseDeTest } from "./base-de-test.ts";

let b: Awaited<ReturnType<typeof baseDeTest>>;
beforeAll(async () => { b = await baseDeTest(54433); });
afterAll(() => b.fermer());
beforeEach(() => b.vider());
afterEach(() => vi.unstubAllGlobals());

const LEA = "11111111-1111-4111-8111-111111111111", MAX = "22222222-2222-4222-8222-222222222222";
const idDe = (courriel: string) => (courriel.startsWith("lea") ? LEA : MAX);
/** Imite Supabase : chaque lien porte un jeton à usage unique, lié au vérificateur de la demande. */
function poste() {
  const liens = new Map<string, { courriel: string; verificateur: string }>(), retours: string[] = [];
  const courrier: Courrier = {
    async envoyerLien(courriel, retour, verificateur) { retours.push(retour); liens.set(`jeton-${retours.length}`, { courriel, verificateur }); },
    async lireLien(jeton, verificateur) {
      const l = liens.get(jeton); liens.delete(jeton);
      return l?.verificateur === verificateur ? { id: idDe(l.courriel), courriel: l.courriel } : null;
    },
  };
  return { courrier, retours };
}
async function entrer(courriel = "lea@exemple.ca", nom = "iPhone") {
  const { courrier } = poste(), id = await demanderLien(b.sql, courrier, courriel, "https://site.test");
  const code = await ouvrirLien(b.sql, courrier, id, "jeton-1");
  await b.sql`insert into auth.users (id, email) values (${idDe(courriel)}, ${courriel}) on conflict do nothing`;
  const jeton = await connecter(b.sql, id, code!, nom);
  return { jeton, session: (await lireSession(b.sql, jeton))! };
}
const appareil = (n: number) => inscrire(b.sql, { endpoint: `https://fcm.googleapis.com/fcm/send/${n}`, p256dh: "k", auth: "a" }, "Test");
const prefs = async (id: string) => (await b.sql`select secteurs, regions, distance, silence_nuit, (select compte_id from sessions where appareil_id = appareils.id) as compte_id from appareils where id = ${id}`)[0];
const QUEBEC: Preferences = { secteurs: ["vfx"], regions: ["QC"], distance: false, silenceNuit: true };
const autre = (code: string) => (code === "000000" ? "000001" : "000000");

test("le lien donne le code, et le code ouvre une session dont seule l'empreinte est gardée", async () => {
  const { courrier, retours } = poste(), id = await demanderLien(b.sql, courrier, "lea@exemple.ca", "https://site.test");
  expect(retours).toEqual([`https://site.test/connexion?d=${id}`]);
  await expect(connecter(b.sql, id, "123456", "iPhone")).rejects.toThrow("Ouvre d’abord le lien");
  const code = await ouvrirLien(b.sql, courrier, id, "jeton-1");
  expect(code).toMatch(/^\d{6}$/);
  expect(await ouvrirLien(b.sql, courrier, id, "jeton-1")).toBe(code); // page rechargée
  const jeton = await connecter(b.sql, id, code!, "iPhone");
  expect(await lireSession(b.sql, jeton)).toMatchObject({ compteId: LEA, courriel: "lea@exemple.ca", choixEnAttente: true, reglages: { palette: null, preferences: null } });
  expect(JSON.stringify(await b.sql`select * from sessions`)).not.toContain(jeton);
  await expect(connecter(b.sql, id, code!, "iPhone")).rejects.toThrow("expiré"); // un code ne sert qu'une fois
  expect(await lireSession(b.sql, "inventé")).toBeNull();
  expect(await lireSession(b.sql, undefined)).toBeNull();
});

test("le même lien ouvert deux fois en même temps donne le même code", async () => {
  const { courrier } = poste(), id = await demanderLien(b.sql, courrier, "lea@exemple.ca", "https://site.test");
  const lent: Courrier = { ...courrier, lireLien: async (...a) => { const r = await courrier.lireLien(...a); await new Promise((f) => setTimeout(f, r ? 0 : 60)); return r; } };
  const [x, y] = await Promise.all([ouvrirLien(b.sql, lent, id, "jeton-1"), ouvrirLien(b.sql, lent, id, "jeton-1")]);
  expect(x).toMatch(/^\d{6}$/);
  expect(y).toBe(x);
});

test("un appareil resté ouvert ne change que le réglage touché", async () => {
  const tel = await appareil(1);
  await changerPreferences(b.sql, tel.id, QUEBEC);
  expect((await changerPreferences(b.sql, tel.id, lirePreferences({ silenceNuit: false })))!.preferences).toEqual({ ...QUEBEC, silenceNuit: false });
  expect((await changerPreferences(b.sql, tel.id, lirePreferences({ secteurs: [], distance: true })))!.preferences).toEqual({ secteurs: [], regions: ["QC"], distance: true, silenceNuit: false });
  for (const x of [{ regions: "QC" }, { distance: 1 }, { secteurs: ["pirate"] }]) expect(() => lirePreferences(x)).toThrow("invalides");
});

test("un appareil retiré pendant qu'il s'ouvre ne se rattache pas, et ne suit plus le compte", async () => {
  const [tel, ordi] = [await appareil(1), await appareil(2)], un = await entrer(), deux = await entrer();
  await rattacher(b.sql, un.session, tel.id);
  await deconnecter(b.sql, deux.session, un.session.id);
  await rattacher(b.sql, un.session, tel.id);
  await changerPreferences(b.sql, ordi.id, QUEBEC);
  await rattacher(b.sql, deux.session, ordi.id, true);
  expect(await prefs(tel.id)).toMatchObject({ compte_id: null });
  expect((await prefs(tel.id)).regions).toHaveLength(5);
});

test("un lien ne vaut que pour sa propre demande", async () => {
  const { courrier } = poste();
  const lea = await demanderLien(b.sql, courrier, "lea@exemple.ca", "https://site.test"), max = await demanderLien(b.sql, courrier, "max@exemple.ca", "https://site.test");
  expect(await ouvrirLien(b.sql, courrier, lea, "jeton-2")).toBeNull();
  expect(await ouvrirLien(b.sql, courrier, lea, "inventé")).toBeNull();
  const code = await ouvrirLien(b.sql, courrier, lea, "jeton-1");
  expect(code).toMatch(/^\d{6}$/);
  expect(await ouvrirLien(b.sql, courrier, lea, "autre")).toBeNull();
  await expect(connecter(b.sql, max, code!, "x")).rejects.toThrow();
});

test("les essais sont limités, même simultanés", async () => {
  const { courrier } = poste(), id = await demanderLien(b.sql, courrier, "lea@exemple.ca", "https://site.test"), code = (await ouvrirLien(b.sql, courrier, id, "jeton-1"))!;
  const refus = await Promise.allSettled(Array.from({ length: ESSAIS_CODE }, () => connecter(b.sql, id, autre(code), "x")));
  expect(refus.every((r) => r.status === "rejected" && /ne correspond pas/.test(r.reason.message))).toBe(true);
  await expect(connecter(b.sql, id, code, "x")).rejects.toThrow("plus valable");
  expect(await b.sql`select 1 from sessions`).toHaveLength(0);
});

test("le code expire après 10 minutes, la demande après une heure", async () => {
  const { courrier } = poste(), id = await demanderLien(b.sql, courrier, "lea@exemple.ca", "https://site.test"), code = (await ouvrirLien(b.sql, courrier, id, "jeton-1"))!;
  await b.sql`update connexions set code_expire_le = now() - interval '1 second'`;
  expect(await ouvrirLien(b.sql, courrier, id, "jeton-1")).toBeNull();
  await expect(connecter(b.sql, id, code, "x")).rejects.toThrow("plus valable");
  await b.sql`update connexions set code_expire_le = now() + interval '1 minute', cree_le = now() - interval '2 hours'`;
  await expect(connecter(b.sql, id, code, "x")).rejects.toThrow("expiré");
});

test("un envoi refusé ne laisse aucune trace", async () => {
  const courrier: Courrier = { envoyerLien: async () => { throw new Error("refus"); }, lireLien: async () => null };
  await expect(demanderLien(b.sql, courrier, "lea@exemple.ca", "https://site.test")).rejects.toThrow("refus");
  expect(await b.sql`select 1 from connexions`).toHaveLength(0);
});

test("les réglages suivent d'un appareil à l'autre, sans toucher aux autres comptes", async () => {
  const [tel, ordi, voisin] = [await appareil(1), await appareil(2), await appareil(3)];
  await changerPreferences(b.sql, tel.id, QUEBEC);
  const un = await entrer("lea@exemple.ca", "iPhone"), max = await entrer("max@exemple.ca", "Edge sur Windows");
  await choisirPalette(b.sql, un.session, "brume");
  await rattacher(b.sql, un.session, tel.id);
  await rattacher(b.sql, max.session, voisin.id);
  const deux = await entrer("lea@exemple.ca", "Chrome sur Windows");
  expect(deux.session.reglages).toEqual({ palette: "brume", preferences: QUEBEC });
  await rattacher(b.sql, deux.session, ordi.id);
  expect(await prefs(ordi.id)).toMatchObject({ secteurs: ["vfx"], regions: ["QC"], distance: false, compte_id: LEA });
  await changerPreferences(b.sql, ordi.id, { ...QUEBEC, regions: ["ON"] });
  await partagerPreferences(b.sql, deux.session, ordi.id);
  expect((await prefs(tel.id)).regions).toEqual(["ON"]);
  expect((await prefs(voisin.id)).regions).toHaveLength(5);
  const compte = await lireCompte(b.sql, (await lireSession(b.sql, deux.jeton))!);
  expect(compte.appareils.map(({ nom, ici, alertes }) => ({ nom, ici, alertes }))).toEqual([{ nom: "Chrome sur Windows", ici: true, alertes: true }, { nom: "iPhone", ici: false, alertes: true }]);
});

test("garder les réglages de l'appareil les donne à tout le compte", async () => {
  const [tel, ordi] = [await appareil(1), await appareil(2)];
  const un = await entrer(); await rattacher(b.sql, un.session, tel.id);
  await changerPreferences(b.sql, ordi.id, QUEBEC);
  const deux = await entrer(); await rattacher(b.sql, deux.session, ordi.id, true);
  expect((await prefs(tel.id)).regions).toEqual(["QC"]);
});

test("on retire seulement ses propres appareils, et leurs alertes continuent", async () => {
  const tel = await appareil(1), un = await entrer(), deux = await entrer(), max = await entrer("max@exemple.ca");
  await rattacher(b.sql, un.session, tel.id);
  const s = (await lireSession(b.sql, un.jeton))!;
  await deconnecter(b.sql, max.session, s.id);
  expect(await lireSession(b.sql, un.jeton)).not.toBeNull();
  expect((await prefs(tel.id)).compte_id).toBe(LEA);
  await deconnecter(b.sql, deux.session, s.id);
  expect(await lireSession(b.sql, un.jeton)).toBeNull();
  expect(await prefs(tel.id)).toMatchObject({ compte_id: null });
});

test("supprimer le compte efface tout ce qui le concerne et garde les alertes", async () => {
  const tel = await appareil(1), un = await entrer(), max = await entrer("max@exemple.ca");
  await rattacher(b.sql, un.session, tel.id);
  await demanderLien(b.sql, poste().courrier, "lea@exemple.ca", "https://site.test");
  await supprimerCompte(b.sql, un.session);
  expect(await lireSession(b.sql, un.jeton)).toBeNull();
  for (const lignes of [await b.sql`select courriel from comptes`, await b.sql`select email as courriel from auth.users`]) expect(lignes.map((l) => l.courriel)).toEqual(["max@exemple.ca"]);
  expect(await b.sql`select 1 from connexions`).toHaveLength(0);
  expect(await prefs(tel.id)).toMatchObject({ compte_id: null });
  expect(await lireSession(b.sql, max.jeton)).not.toBeNull();
});

test("les courriels sont vérifiés et les appareils nommés", () => {
  expect(lireCourriel("  Lea@Exemple.CA ")).toBe("lea@exemple.ca");
  for (const x of ["", "lea", "lea@exemple", "a b@c.ca", null, {}, `${"a".repeat(250)}@b.ca`]) expect(() => lireCourriel(x)).toThrow("Vérifie ton courriel");
  expect(nommerAppareil("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0")).toBe("Edge sur Windows");
  expect(nommerAppareil("Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/140 Mobile Safari/537.36")).toBe("Téléphone Android");
  expect(nommerAppareil("")).toBe("Navigateur sur ordinateur");
});

test("l'échange avec Supabase envoie l'empreinte du vérificateur et explique ses refus", async () => {
  const appels: [string, Record<string, string>][] = [];
  let reponse = new Response("{}");
  vi.stubGlobal("fetch", async (url: string, o: RequestInit) => { appels.push([url, JSON.parse(o.body as string)]); return reponse; });
  await supabase.envoyerLien("lea@exemple.ca", "https://site.test/connexion?d=1", "secret");
  expect(appels[0][0]).toContain("/auth/v1/otp?redirect_to=https%3A%2F%2Fsite.test%2Fconnexion%3Fd%3D1");
  expect(appels[0][1]).toMatchObject({ code_challenge: "K7gNU3sdo-OL0wNhqoVWhr3g6s1xYv72ol_pe_Unols", code_challenge_method: "s256" });
  expect(JSON.stringify(appels[0])).not.toContain('"secret"');
  reponse = Response.json({ error_code: "email_address_not_authorized" }, { status: 400 });
  await expect(supabase.envoyerLien("max@exemple.ca", "https://site.test", "v")).rejects.toThrow("réservés");
  reponse = Response.json({ user: { id: LEA, email: "lea@exemple.ca" } });
  expect(await supabase.lireLien("j", "v")).toEqual({ id: LEA, courriel: "lea@exemple.ca" });
  reponse = Response.json({ error_code: "flow_state_expired" }, { status: 400 });
  expect(await supabase.lireLien("j", "v")).toBeNull();
});
