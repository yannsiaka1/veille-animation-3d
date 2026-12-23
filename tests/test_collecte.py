import re, sys, unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).parent.parent))
import collecte as c

SRC = {"type": "smartrecruiters", "id": "Studio"}
TOUT, RIEN = re.compile("animat", re.I), re.compile("comptab", re.I)


def o(ref="A1", titre="Senior Animator", lieu="Montreal, QC", langue="en", **k):
    return c.offre(SRC, ref, titre, lieu, "https://exemple.ca/" + langue, langue=langue, **k)


class Lieux(unittest.TestCase):
    def test_regions(self):
        for lieu, attendu in {"Montreal, QC": ["QC"], "MONTRÉAL, Quebec": ["QC"], "Québec City, QC": ["QC"], "Toronto, ON": ["ON"], "London, ON": ["ON"], "Vancouver, British Columbia, Canada": ["BC"],
                              "Winnipeg, MB": ["PRAIRIES"], "Halifax, NS": ["ATLANTIQUE"], "Canada": [], "Remote, Canada": [], "": [],
                              "Mumbai, India / Montréal, Québec, Canada / Vancouver, BC": ["QC", "BC"]}.items():
            self.assertEqual(c.regions(lieu), attendu, lieu)

    def test_hors_du_canada(self):
        for lieu in ("Mumbai, India", "London, United Kingdom", "Vancouver, WA", "Los Angeles, CA", "Ontario, CA, United States", "Paris, France", "Remote"):
            self.assertIsNone(c.regions(lieu), lieu)


class Tri(unittest.TestCase):
    def test_version_francaise_gardee_dans_les_deux_ordres(self):
        fr, en = o(titre="Animateur sénior", langue="fr-CA"), o()
        for paire in ([fr, en], [en, fr]):
            r = c.retenir(paire, SRC, TOUT, RIEN)
            self.assertEqual([x["titre"] for x in r], ["Animateur sénior"])
            self.assertNotIn("langue", r[0])

    def test_postes_differents_gardes(self):
        self.assertEqual(len(c.retenir([o("A1"), o("A2")], SRC, TOUT, RIEN)), 2)

    def test_studios_sur_le_meme_tableau(self):
        offres = [o("A1", "Animator"), o("A2", "Animator - Hybride VFX"), o("A3", "Animator", "Saguenay, QC")]
        refs = lambda **k: [x["cle"][-2:] for x in c.retenir(offres, {**SRC, **k}, TOUT, RIEN)]
        self.assertEqual(refs(ville="montr", sauf="hybride"), ["A1"])
        self.assertEqual(refs(titre="hybride"), ["A2"])
        self.assertEqual(refs(ville="saguenay", sauf="hybride"), ["A3"])


    def test_hors_sujet(self):
        titres = ("Senior Software Engineer, Avatar Animation", "Animation Programmer", "General Application - Animation/Crowds", "Animator")
        r = c.retenir([o(str(i), x) for i, x in enumerate(titres)], SRC, TOUT, RIEN)
        self.assertEqual([x["titre"] for x in r], ["Animator"])

    def test_villes_etrangeres_retirees(self):
        r = c.retenir([o(lieu="Montréal, QC / Mumbai, India")], SRC, TOUT, RIEN)
        self.assertEqual((r[0]["lieu"], r[0]["regions"]), ("Montréal, QC", ["QC"]))


class Divers(unittest.TestCase):
    def test_dates(self):
        self.assertEqual(c.date_iso("2026-12-18T15:07:55.720Z"), "2026-12-18T15:07:55+00:00")
        self.assertEqual(c.date_iso("2022-10-17T19:00:26-04:00"), "2022-10-17T23:00:26+00:00")
        self.assertEqual(c.date_iso("2026-12-22 11:48:20 UTC"), "2026-12-22T11:48:20+00:00")
        self.assertEqual(c.date_iso(1000), "1970-01-01T00:00:01+00:00")
        self.assertIsNone(c.date_iso("bientôt"))

    def test_emploi(self):
        self.assertEqual([c.type_emploi(x) for x in ("Contract", "Permanent Full-Time", "fulltime_fixed_term", None)], ["Contrat", "Temps plein", "Contrat", None])

    def test_une_panne_ne_touche_pas_les_autres(self):
        config = {"keywords_include": "animat", "keywords_exclude": "comptab", "studios": [
            {"name": "Bon", "sectors": ["jeu"], "source": {"type": "ok", "id": "x"}}, {"name": "Panne", "sectors": ["jeu"], "source": {"type": "ko", "id": "x"}}, {"name": "À venir", "sectors": ["vfx"]}]}
        def ko(source): raise TimeoutError("trop long")
        with mock.patch.dict(c.ADAPTATEURS, {"ok": lambda s: [o()], "ko": ko}), mock.patch.object(c.time, "sleep"):
            bon, panne, venir = c.collecter(config)["studios"]
        self.assertEqual(len(bon["offres"]), 1)
        self.assertIn("trop long", panne["erreur"]); self.assertNotIn("offres", panne)
        self.assertEqual((venir["id"], venir["surveille"]), ("a-venir", False))


if __name__ == "__main__":
    unittest.main()
