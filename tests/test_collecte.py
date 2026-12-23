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

    def test_candidatures_ouvertes_et_vieilles_annonces(self):
        offres = [o("A1", "Animator - Expression of Interest"), o("A2", "Animator", publiee="2019-04-30T00:00:00Z"), o("A3", "Animator", publiee=None)]
        self.assertEqual([x["cle"][-2:] for x in c.retenir(offres, SRC, TOUT, RIEN)], ["A3"])

    def test_mode_de_travail_colle_a_la_ville(self):
        self.assertEqual([(x["lieu"], x["distance"]) for x in (o(lieu="Vancouver-Onsite"), o(lieu="Canada-Remote / Spain-Remote"))], [("Vancouver", False), ("Canada / Spain", True)])

    def test_lieu_par_defaut(self):
        self.assertEqual(c.retenir([o(lieu="")], {**SRC, "lieu": "Halifax, NS"}, TOUT, RIEN)[0]["regions"], ["ATLANTIQUE"])
        self.assertEqual(c.retenir([o(lieu="Lieu inconnu")], {**SRC, "lieu": "Halifax, NS"}, TOUT, RIEN), [])


class Lecteurs(unittest.TestCase):
    """Chaque lecteur, sur un extrait de ce que renvoie le vrai site."""
    def lire(self, type_, id_, reponses):
        def telecharger(url, **_):
            return next((r for debut, r in reponses.items() if url.startswith(debut)), "")
        with mock.patch.object(c, "telecharger", telecharger):
            return [(x["cle"], x["titre"], x["lieu"], x["url"]) for x in c.ADAPTATEURS[type_]({"type": type_, "id": id_})]

    def test_jobvite_cherche_les_villes_dans_la_fiche(self):
        ligne = '<a href="/dn/job/{0}"><div class="jv-job-list-name"><p>{1}</p></div><div class="jv-job-list-location"><p>{2}</p></div></a>'
        lu = self.lire("jobvite", "dn", {"https://jobs.jobvite.com/dn/jobs": ligne.format("a1", "Animator", "2 Locations") + ligne.format("b2", "Compositor", "2 Locations") + ligne.format("c3", "Animator", " Mumbai, India "),
            "https://jobs.jobvite.com/dn/job/a1": '"jobLocation": [ {"address": {"addressCountry": "India"}}, {"address": {"addressLocality": "Montréal", "addressRegion": "Quebec", "addressCountry": "Canada"}} ], "title": "Animator"'})
        self.assertEqual([x[2] for x in lu], ["Montréal, Quebec, Canada / India", "2 Locations", "Mumbai, India"])

    def test_jazzhr_deux_mises_en_page(self):
        lu = self.lire("jazzhr", "s", {"https://s.applytojob.com": '<a href="https://s.applytojob.com/apply/Aa1/Animator" class="x">Animator</a></td><td class="resumator-job-location-column">Vancouver, BC, Canada</td>'
            "<a href=\"https://s.applytojob.com/apply/Bb2/Rigger\"> Rigger </a></h3><ul><li><i class='fa fa-map-marker'></i>Remote</li></ul>"})
        self.assertEqual([x[0:3] for x in lu], [("jazzhr:s:Aa1", "Animator", "Vancouver, BC, Canada"), ("jazzhr:s:Bb2", "Rigger", "Remote")])

    def test_zoho(self):
        champ = '[{&#34;id&#34;:&#34;9&#34;,&#34;Posting_Title&#34;:&#34;Animateur&#34;,&#34;City&#34;:&#34;Montréal&#34;,&#34;Country&#34;:&#34;Canada&#34;}]'
        self.assertEqual(self.lire("zoho", "s.zohorecruit.com", {"https://s.zoho": f'<input type="hidden" value="{champ}" id="jobs">'}),
                         [("zoho:s.zohorecruit.com:9", "Animateur", "Montréal, Canada", "https://s.zohorecruit.com/jobs/Careers/9")])

    def test_teamtailor(self):
        lu = self.lire("teamtailor", "s", {"https://s.team": "<item><title>Animator &amp;amp; Rigger</title><pubDate>Tue, 22 Dec 2026 13:51:41 +0100</pubDate><link>https://s.teamtailor.com/jobs/12-animator</link>"
            "<tt:location><tt:city>Paris</tt:city><tt:country>France</tt:country></tt:location><tt:location><tt:city>Montreal</tt:city><tt:country>Canada</tt:country></tt:location></item>"})
        self.assertEqual(lu, [("teamtailor:s:12", "Animator & Rigger", "Montreal, Canada / Paris, France", "https://s.teamtailor.com/jobs/12-animator")])

    def test_phenom_lit_toutes_les_pages(self):
        page = lambda n: '..."eagerLoadRefineSearch":' + c.json.dumps({"totalHits": 11, "data": {"jobs": [{"jobId": f"R{n}", "title": "Animator", "cityStateCountry": "Toronto, Ontario, Canada"}]}}) + ',"x":1}'
        lu = self.lire("phenom", "e.com/search-results?keywords=a", {"https://e.com/search-results?keywords=a&from=0&": page(0), "https://e.com/search-results?keywords=a&from=10&": page(1)})
        self.assertEqual([x[0] for x in lu], ["phenom:e.com:R0", "phenom:e.com:R1"])
        self.assertEqual(lu[0][3], "https://e.com/job/R0")

    def test_ea_lit_toutes_les_pages_et_toutes_les_villes(self):
        poste = lambda n: f'<a class="link link_result" href="https://jobs.ea.com/JobDetail/x/{n}">Animator</a><span class="list-item-location">Vancouver, Canada</span><span class="list-item-0">Montreal, Canada, Quebec</span></article>'
        base = "https://jobs.ea.com/en_US/careers/SearchJobs/animator?jobRecordsPerPage=20&jobOffset="
        lu = self.lire("ea", "jobs.ea.com", {base + "0": "".join(map(poste, range(20))), base + "20": poste(20)})
        self.assertEqual((len(lu), lu[20][2]), (21, "Vancouver, Canada / Montreal, Canada, Quebec"))

    def test_page_de_studio(self):
        lu = self.lire("page", "https://e.com/jobs/", {"https://e.com": """<nav><a href="/animation">Lead Animation</a></nav><p>We love animation, and every animator here does too.</p>
            <a href="/jobs/12/"><span>Senior Animator</span><span>Montréal, QC</span></a><h3>Animateur 3D</h3><h3>Animation Studio</h3><a href="/jobs/13">Programmer</a>"""})
        self.assertEqual(lu, [("page:e.com:jobs-12", "Senior Animator", "Montréal, QC", "https://e.com/jobs/12/"), ("page:e.com:animateur-3d", "Animateur 3D", "", "https://e.com/jobs/")])

    def test_cinesite_ne_confond_pas_ses_bureaux(self):
        postes = {"jobs": [{"fullJobTitle": "Animator -- Animateur", "location": "Montreal, QC", "link": "https://cinesitemontreal.bamboohr.com/careers/57"}, {"fullJobTitle": "Animator", "location": "London", "link": "https://cinesitelondon.bamboohr.com/careers/57"}]}
        lu = self.lire("cinesite", "https://cinesite.com/job-vacancies/", {"https://cinesite.com/job-vacancies/": '<input type="hidden" class="bamboo-endpoint" value="https://cinesite.com/api">', "https://cinesite.com/api": c.json.dumps(postes)})
        self.assertEqual(lu[0][1], "Animateur"); self.assertNotEqual(lu[0][0], lu[1][0])

    def test_netflix_retire_le_nom_du_studio_du_titre(self):
        poste = lambda n, titre: {"id": n, "name": titre + " - Netflix Animation Studios", "locations": ["Vancouver,Canada"], "t_create": 1794528000, "canonicalPositionUrl": f"https://n.net/{n}"}
        base = "https://explore.jobs.netflix.net/api/apply/v2/jobs?domain=netflix.com&location=Vancouver&start="
        pages = {base + "0&": {"count": 11, "positions": [poste(n, "Matte Painting Supervisor") for n in range(10)]}, base + "10&": {"count": 11, "positions": [poste(10, "Animator")]}}
        with mock.patch.object(c, "telecharger", lambda url, **_: next(c.json.dumps(r) for debut, r in pages.items() if url.startswith(debut))):
            lu = c.netflix({"type": "netflix", "id": "Vancouver"})
        self.assertEqual(len(lu), 11)
        self.assertEqual([(x["titre"], x["regions"], x["publiee"][:4]) for x in c.retenir(lu, SRC, TOUT, RIEN)], [("Animator", ["BC"], "2026")])

    def test_digital_domain_lit_le_bureau_et_donne_un_lien_https(self):
        poste = "<item><title>{0}</title><link>http://careers.digitaldomain.com/application.php?job_id={1}</link><pubDate> Mon, 09 Nov 2026 00:00:00 PST</pubDate></item>"
        lu = self.lire("digitaldomain", "http://d/rss", {"http://d/rss": poste.format("Animator : VC", "a") + poste.format("Animator : MR", "b") + poste.format("Animator : HY", "c")})
        self.assertEqual([x[:3] for x in lu], [("digitaldomain:digitaldomain:a", "Animator", "Vancouver, BC"), ("digitaldomain:digitaldomain:b", "Animator", "Montréal, QC"), ("digitaldomain:digitaldomain:c", "Animator", "Lieu inconnu")])
        self.assertTrue(all(x[3].startswith("https://") for x in lu))

    def test_wordpress_ne_garde_que_les_postes(self):
        articles = [{"id": 1, "title": {"rendered": "Animatrice/animateur s&#233;nior"}, "link": "https://e.com/1", "date": "2024-11-06T14:05:28"}, {"id": 2, "title": {"rendered": "Our new animation studio"}, "link": "https://e.com/2"}]
        self.assertEqual(self.lire("wordpress", "e.com", {"https://e.com/wp-json": c.json.dumps(articles)}), [("wordpress:e.com:1", "Animatrice/animateur sénior", "", "https://e.com/1")])

    def test_liens_toujours_en_https(self):
        lu = self.lire("page", "https://e.com/jobs", {"https://e.com": '<a href="mailto:rh@e.com">Animator</a><a href="http://e.com/jobs/2">Lead Animator</a>'})
        self.assertEqual([x[3] for x in lu], ["https://e.com/jobs", "https://e.com/jobs/2"])


class Catalogue(unittest.TestCase):
    def test_studios(self):
        studios = c.json.loads((Path(c.DOSSIER) / "studios.json").read_text(encoding="utf-8"))["studios"]
        ids = [c.identifiant(s["name"]) for s in studios]
        self.assertEqual(len(ids), len(set(ids)))
        for s in studios:
            source = c.source_de(s)
            if source:
                self.assertIn(source["type"], c.ADAPTATEURS, s["name"])
                for k in ("ville", "titre", "sauf"):
                    re.compile(source.get(k, ""))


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
