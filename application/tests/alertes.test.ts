import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { composer, endpointValide, envoyerAttente, estLaNuit, ESSAIS_MAX, type Envoyer, type Message } from "../lib/alertes.ts";
import { changerPreferences, inscrire, lireAbonnement, lirePreferences, reserverEssai } from "../lib/appareils.ts";
import { lireDonnees } from "../lib/donnees.ts";
import { enregistrer, lireReleve, type OffreRelevee, type StudioReleve } from "../lib/releve.ts";
import { baseDeTest } from "./base-de-test.ts";

let b: Awaited<ReturnType<typeof baseDeTest>>;
beforeAll(async () => { b = await baseDeTest(54431); });
afterAll(() => b.fermer());
beforeEach(() => b.vider());

const recent = () => new Date(Date.now() - 3600_000).toISOString();
const offre = (cle: string, plus: Partial<OffreRelevee> = {}): OffreRelevee => ({ cle, titre: `Animateur ${cle}`, lieu: "Montréal, QC", regions: ["QC"], url: `https://exemple.ca/${cle}`, publiee: recent(), emploi: "Contrat", distance: false, ...plus });
const studio = (offres: OffreRelevee[] | undefined, plus: Partial<StudioReleve> = {}): StudioReleve => ({ id: "rodeo-fx", nom: "Rodeo FX", secteurs: ["vfx"], region: "Montréal", site: "https://exemple.ca", surveille: true, offres, ...plus });
const appareil = (n = 1) => inscrire(b.sql, { endpoint: `https://fcm.googleapis.com/fcm/send/${n}`, p256dh: "k", auth: "a" }, "Test");
const passer = (...studios: StudioReleve[]) => enregistrer(b.sql, { studios });
const boite = () => { const recus: Message[] = []; const envoyer: Envoyer = async (_, m) => { recus.push(m); }; return { recus, envoyer }; };
const echec = (statusCode: number): Envoyer => async () => { throw Object.assign(new Error("refus"), { statusCode }); };
const dans = (minutes: number) => new Date(Date.now() + minutes * 60_000);

test("premier relevé silencieux, puis une seule alerte par nouvelle offre", async () => {
  await appareil();
  expect(await passer(studio([offre("a")]))).toBe(0);
  expect(await passer(studio([offre("a"), offre("b")]))).toBe(1);
  expect(await passer(studio([offre("a"), offre("b")]))).toBe(0);
  const { recus, envoyer } = boite();
  expect(await envoyerAttente(b.sql, envoyer)).toEqual({ envoyees: 1, aReessayer: 0, abandonnees: 0 });
  expect(await envoyerAttente(b.sql, envoyer)).toEqual({ envoyees: 0, aReessayer: 0, abandonnees: 0 });
  expect(recus[0]).toMatchObject({ titre: "Rodeo FX recrute", texte: "Animateur b\nMontréal, QC, Contrat" });
});

test("ajouter un studio ne déclenche pas une rafale", async () => {
  await appareil();
  await passer(studio([]));
  expect(await passer(studio([]), studio([offre("x"), offre("y")], { id: "ubisoft", nom: "Ubisoft" }))).toBe(0);
});

test("une panne garde les offres ouvertes ; une offre retirée se ferme et ne sonne pas à son retour", async () => {
  await appareil();
  await passer(studio([offre("a")]));
  await passer(studio(undefined, { erreur: "délai dépassé" }));
  expect((await lireDonnees(b.sql)).offres).toHaveLength(1);
  await passer(studio([]));
  expect((await lireDonnees(b.sql)).offres).toHaveLength(0);
  expect(await passer(studio([offre("a")]))).toBe(0);
  expect((await lireDonnees(b.sql)).offres).toHaveLength(1);
});

test("une vieille offre qui apparaît est affichée sans alerte", async () => {
  await passer(studio([]));
  expect(await passer(studio([offre("vieille", { publiee: "2022-10-17T00:00:00Z" }), offre("sans-date", { publiee: null })]))).toBe(1);
});

test("les préférences de l'appareil sont respectées", async () => {
  const jeu = await appareil(1), presence = await appareil(2);
  await changerPreferences(b.sql, jeu.id, { secteurs: ["jeu"], regions: ["QC", "ON", "BC", "PRAIRIES", "ATLANTIQUE"], distance: true, silenceNuit: false });
  await changerPreferences(b.sql, presence.id, { secteurs: ["vfx"], regions: ["QC", "ON", "BC", "PRAIRIES", "ATLANTIQUE"], distance: false, silenceNuit: false });
  await passer(studio([]));
  await passer(studio([offre("a"), offre("b", { distance: true })]));
  const envois = await b.sql`select appareil_id from envois`;
  expect(envois.map((e) => e.appareil_id)).toEqual([presence.id]);
});

test("les régions choisies filtrent les alertes ; un poste sans région précise sonne partout", async () => {
  const { id } = await appareil();
  await changerPreferences(b.sql, id, { secteurs: ["vfx"], regions: ["QC"], distance: true, silenceNuit: false });
  await passer(studio([]));
  await passer(studio([offre("qc"), offre("bc", { regions: ["BC"] }), offre("deux", { regions: ["BC", "QC"] }), offre("canada", { regions: [] })]));
  const envois = await b.sql`select cle from envois join offres on offres.id = offre_id order by cle`;
  expect(envois.map((e) => e.cle)).toEqual(["canada", "deux", "qc"]);
});

test("une offre sans date, déjà là au premier relevé, n'est pas présentée comme nouvelle", async () => {
  await passer(studio([offre("ancienne", { publiee: null })]));
  await passer(studio([offre("ancienne", { publiee: null }), offre("neuve", { publiee: null })]));
  expect((await lireDonnees(b.sql)).offres.map((o) => [o.titre, o.dateConnue])).toEqual([["Animateur neuve", true], ["Animateur ancienne", false]]);
});

test("un échec est renvoyé plus tard, sans perte", async () => {
  await appareil();
  await passer(studio([])); await passer(studio([offre("a")]));
  expect(await envoyerAttente(b.sql, echec(503))).toMatchObject({ aReessayer: 1 });
  const { recus, envoyer } = boite();
  expect(await envoyerAttente(b.sql, envoyer)).toMatchObject({ envoyees: 0 });
  expect(await envoyerAttente(b.sql, envoyer, dans(5))).toMatchObject({ envoyees: 1 });
  expect(recus).toHaveLength(1);
});

test("on arrête après le nombre maximal d'essais", async () => {
  await appareil();
  await passer(studio([])); await passer(studio([offre("a")]));
  let bilan;
  for (let i = 0; i < ESSAIS_MAX; i++) bilan = await envoyerAttente(b.sql, echec(500), dans(i * 300));
  expect(bilan).toMatchObject({ abandonnees: 1 });
  expect(await envoyerAttente(b.sql, boite().envoyer, dans(1e5))).toMatchObject({ envoyees: 0 });
});

test("un appareil désinstallé est retiré sans bloquer les autres", async () => {
  await appareil(1); await appareil(2);
  await passer(studio([])); await passer(studio([offre("a")]));
  const { recus, envoyer } = boite();
  const bilan = await envoyerAttente(b.sql, (c, m) => (c.endpoint.endsWith("1") ? echec(410) : envoyer)(c, m));
  expect(bilan).toEqual({ envoyees: 1, aReessayer: 0, abandonnees: 1 });
  expect(recus).toHaveLength(1);
  expect(await b.sql`select 1 from appareils`).toHaveLength(1);
});

test("beaucoup d'offres d'un coup donnent un seul résumé", async () => {
  await appareil();
  await passer(studio([])); await passer(studio(["a", "b", "c", "d"].map((c) => offre(c))));
  const { recus, envoyer } = boite();
  expect(await envoyerAttente(b.sql, envoyer)).toMatchObject({ envoyees: 4 });
  expect(recus.map((r) => r.titre)).toEqual(["4 nouvelles offres en animation 3D"]);
});

test("le silence de nuit retarde l'alerte jusqu'au matin", async () => {
  const { id } = await appareil();
  await changerPreferences(b.sql, id, { secteurs: ["vfx"], regions: ["QC", "ON", "BC", "PRAIRIES", "ATLANTIQUE"], distance: true, silenceNuit: true });
  await passer(studio([])); await passer(studio([offre("a")]));
  const demain = new Date(Date.now() + 864e5).toISOString().slice(0, 10), { envoyer } = boite();
  expect(await envoyerAttente(b.sql, envoyer, new Date(`${demain}T07:00:00Z`))).toMatchObject({ envoyees: 0 });
  expect(await envoyerAttente(b.sql, envoyer, new Date(`${demain}T15:00:00Z`))).toMatchObject({ envoyees: 1 });
});

test("la nuit suit l'heure du Québec, hiver comme été", () => {
  expect(["2026-12-23T02:59Z", "2026-12-23T03:00Z", "2026-12-23T11:59Z", "2026-12-23T12:00Z", "2026-07-01T02:00Z", "2026-07-01T11:00Z"].map((d) => estLaNuit(new Date(d)))).toEqual([false, true, true, false, true, false]);
});

test("réinscrire un appareil garde ses préférences ; un changement d'adresse ne crée pas de doublon", async () => {
  const { id } = await appareil(1);
  await changerPreferences(b.sql, id, { secteurs: [], regions: ["QC", "ON", "BC", "PRAIRIES", "ATLANTIQUE"], distance: false, silenceNuit: true });
  expect(await appareil(1)).toEqual({ id, preferences: { secteurs: [], regions: ["QC", "ON", "BC", "PRAIRIES", "ATLANTIQUE"], distance: false, silenceNuit: true } });
  const deplace = await inscrire(b.sql, { endpoint: "https://fcm.googleapis.com/fcm/send/neuf", p256dh: "k", auth: "a" }, "T", "https://fcm.googleapis.com/fcm/send/1");
  expect(deplace.id).toBe(id);
  expect(await b.sql`select 1 from appareils`).toHaveLength(1);
});

test("un essai toutes les 10 secondes", async () => {
  const { id } = await appareil();
  expect(await reserverEssai(b.sql, id)).toMatchObject({ endpoint: expect.any(String) });
  expect(await reserverEssai(b.sql, id)).toBe("trop-tot");
  expect(await reserverEssai(b.sql, crypto.randomUUID())).toBeNull();
});

test("seuls les vrais services d'alerte sont acceptés", () => {
  for (const ok of ["https://fcm.googleapis.com/fcm/send/x", "https://web.push.apple.com/x", "https://wns2-bl2p.notify.windows.com/w/?token=x", "https://updates.push.services.mozilla.com/wpush/v2/x"]) expect(endpointValide(ok), ok).toBe(true);
  for (const non of ["http://fcm.googleapis.com/x", "https://localhost/x", "https://169.254.169.254/", "https://fcm.googleapis.com.pirate.com/x", "https://fcm.googleapis.com:8443/x", "https://pirate.com/fcm.googleapis.com", null]) expect(endpointValide(non), String(non)).toBe(false);
});

test("les saisies mal formées sont refusées", () => {
  expect(() => lireAbonnement({ endpoint: "https://web.push.apple.com/x", keys: { p256dh: "court", auth: "x" } })).toThrow();
  expect(() => lirePreferences({ secteurs: ["pirate"], regions: [], distance: true, silenceNuit: true })).toThrow();
  for (const mauvais of [null, {}, { studios: [] }, { studios: [studio([]), studio([])] }, { studios: [studio([offre("a", { url: "javascript:alert(1)" })])] }, { studios: [studio([offre("a", { publiee: "hier" })])] }]) expect(() => lireReleve(mauvais)).toThrow();
  expect(lireReleve({ studios: [studio([offre("a")])] }).studios).toHaveLength(1);
});

test("un résumé cite au plus quatre studios", () => {
  expect(composer("ABCDE".split("").map((s) => ({ offre_id: s, titre: s, lieu: "", emploi: null, studio: s }))).texte).toBe("A, B, C, D…");
});
