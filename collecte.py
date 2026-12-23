"""Relève les offres des studios et les envoie à l'application (dossier application/).

Lancé par GitHub Actions. Sans APP_URL ni ROBOT_SECRET, ne fait rien.
Essai sans envoi : python collecte.py --essai"""
import html, json, os, re, sys, time, unicodedata, urllib.error, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime

DOSSIER = os.path.dirname(os.path.abspath(__file__))
# Régions du filtre. Le code de province compte seulement après une virgule (« London, ON »).
REGIONS = [(code, re.compile(rf"{noms}|,\s*({codes})\b", re.I)) for code, codes, noms in (
    ("QC", "qc|pq", r"qu[eé]bec|montr[eé]al|saguenay|chicoutimi|sherbrooke|\blaval\b|longueuil|gatineau|l[eé]vis\b|piedmont|trois-rivi"),
    ("ON", "on", r"ontario|toronto|ottawa|mississauga|hamilton, canada|london, canada|waterloo|kitchener|markham|oakville|sudbury"),
    ("BC", "bc", r"british columbia|colombie-britannique|vancouver|burnaby|kelowna|victoria, canada|surrey, canada|richmond, canada"),
    ("PRAIRIES", "ab|sk|mb|yt|nt|nu", r"alberta|saskatchewan|manitoba|calgary|edmonton|winnipeg|regina\b|saskatoon|yukon|nunavut"),
    ("ATLANTIQUE", "ns|nb|nl|pe", r"nova scotia|nouvelle-[eé]cosse|new brunswick|nouveau-brunswick|newfoundland|terre-neuve|prince edward|halifax|moncton|fredericton|charlottetown|st\.? john.s"))]
AILLEURS = re.compile(r"united states|[eé]tats-unis|\busa?\b|\bu\.s\.|washington|united kingdom|australia|,\s*wa\b", re.I)
CANADA = re.compile(r"\bcanada\b|canadien", re.I)
# Le mot « animation » apparaît aussi dans des titres qui ne sont pas des postes d'animation 3D.
HORS_SUJET = re.compile(r"engineer|ing[eé]nieur|programm|developer|d[eé]veloppeur|general application|spontan|talent (?:pool|community)|expression of interest|\bcrowds?\b application", re.I)

def telecharger(url, donnees=None, entetes=None, delai=20):
    requete = urllib.request.Request(url, data=donnees, headers={"User-Agent": "Mozilla/5.0 (veille-studios)", **(entetes or {})})
    with urllib.request.urlopen(requete, timeout=delai) as reponse:
        return reponse.read().decode("utf-8", "replace")


def telecharger_json(url, **options):
    return json.loads(telecharger(url, **options))


def identifiant(nom):
    simple = unicodedata.normalize("NFKD", nom).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", simple).strip("-")


def regions(lieu):
    """Régions canadiennes d'un lieu. Liste vide : au Canada sans précision. None : hors du Canada."""
    trouvees = []
    for partie in lieu.split(" / "):
        if not AILLEURS.search(partie):
            trouvees += [code for code, motif in REGIONS if motif.search(partie) and code not in trouvees]
    if trouvees or not lieu or CANADA.search(lieu):
        return trouvees
    return None


def date_iso(valeur):
    if not valeur:
        return None
    try:
        if isinstance(valeur, (int, float)):
            quand = datetime.fromtimestamp(valeur / 1000, timezone.utc)
        else:
            texte = valeur.replace(" UTC", "+00:00").replace("Z", "+00:00")
            quand = datetime.fromisoformat(texte)
        if quand.tzinfo is None:
            quand = quand.replace(tzinfo=timezone.utc)
        return quand.astimezone(timezone.utc).isoformat(timespec="seconds")
    except ValueError:
        return None


def type_emploi(texte):
    for motif, nom in ((r"intern|stage|co-?op", "Stage"), (r"contra|tempora|fixed|freelance|project", "Contrat"),
                       (r"part.?time|partiel", "Temps partiel"), (r"full|permanent|temps.?plein|regular", "Temps plein")):
        if re.search(motif, texte or "", re.I):
            return nom
    return None


def lieux(liste):
    """Un poste peut être offert dans plusieurs villes : on les garde toutes, celles du Canada en premier."""
    uniques = list(dict.fromkeys(filter(None, liste)))
    return " / ".join(sorted(uniques, key=lambda l: not regions(l)))


def offre(source, ref, titre, lieu, url, publiee=None, emploi=None, distance=False, langue=""):
    distance = distance or bool(re.search(r"canada-remote", lieu, re.I))
    lieu = re.sub(r"-(?:onsite|hybrid|remote)\b", "", lieu, flags=re.I)  # « Vancouver-Onsite »
    url = re.sub(r"^http:", "https:", url)  # L'application refuse tout le relevé si un seul lien n'est pas en https.
    return {"cle": f"{source['type']}:{source['id'].lower()}:{ref}", "titre": re.sub(r"\s+", " ", titre).strip(), "lieu": lieu.strip(", "), "url": url,
            "publiee": date_iso(publiee), "emploi": type_emploi(emploi), "distance": bool(distance), "langue": langue}


def smartrecruiters(source):
    resultat, debut = [], 0
    while True:
        page = telecharger_json(f"https://api.smartrecruiters.com/v1/companies/{source['id']}/postings?country=ca&limit=100&offset={debut}")
        for p in page["content"]:
            lieu = p.get("location") or {}
            resultat.append(offre(source, p.get("refNumber") or p["id"], p["name"], ", ".join(filter(None, [lieu.get("city"), lieu.get("region")])),
                                  f"https://jobs.smartrecruiters.com/{source['id']}/{p['id']}", p.get("releasedDate"),
                                  (p.get("typeOfEmployment") or {}).get("label"), lieu.get("remote"), (p.get("language") or {}).get("code", "")))
        debut += len(page["content"])
        if not page["content"] or debut >= page["totalFound"]:
            return resultat


def greenhouse(source):
    page = telecharger_json(f"https://boards-api.greenhouse.io/v1/boards/{source['id']}/jobs")
    return [offre(source, p["id"], p["title"], lieux(re.split(r"\s*;\s*", (p.get("location") or {}).get("name") or "")), p["absolute_url"], p.get("first_published"), langue=p.get("language") or "")
            for p in page["jobs"]]


def lever(source):
    page = telecharger_json(f"https://api.lever.co/v0/postings/{source['id']}?mode=json")
    return [offre(source, p["id"], p["text"], lieux((p.get("categories") or {}).get("allLocations") or [(p.get("categories") or {}).get("location")]), p["hostedUrl"], p.get("createdAt"),
                  (p.get("categories") or {}).get("commitment"), p.get("workplaceType") == "remote") for p in page]


def recruitee(source):
    page = telecharger_json(f"https://{source['id']}.recruitee.com/api/offers/")
    return [offre(source, p["id"], p["title"], lieux([", ".join(filter(None, [l.get("city"), l.get("state"), l.get("country")])) for l in p.get("locations") or [p]]), p["careers_url"], p.get("published_at"),
                  p.get("employment_type_code"), p.get("remote")) for p in page["offers"]]


def bamboohr(source):
    page = telecharger_json(f"https://{source['id']}.bamboohr.com/careers/list", entetes={"Accept": "application/json"})
    resultat = []
    for p in page["result"]:
        lieu = p.get("location") or {}
        resultat.append(offre(source, p["id"], p["jobOpeningName"], ", ".join(filter(None, [lieu.get("city"), lieu.get("state")])),
                              f"https://{source['id']}.bamboohr.com/careers/{p['id']}", None, p.get("employmentStatusLabel"), p.get("isRemote")))
    return resultat


def workable(source):
    page = telecharger_json(f"https://apply.workable.com/api/v3/accounts/{source['id']}/jobs", donnees=b"{}", entetes={"Content-Type": "application/json"})
    return [offre(source, p["shortcode"], p["title"], lieux([", ".join(filter(None, [l.get("city"), l.get("region"), l.get("country")])) for l in p.get("locations") or [p.get("location") or {}]]),
                  f"https://apply.workable.com/{source['id']}/j/{p['shortcode']}/", p.get("published"), p.get("type"), p.get("remote"), p.get("language") or "") for p in page["results"]]


def breezy(source):
    resultat = []
    for p in telecharger_json(f"https://{source['id']}.breezy.hr/json"):
        lieu = p.get("location") or {}
        resultat.append(offre(source, p["id"], p["name"], ", ".join(filter(None, [lieu.get("city"), (lieu.get("state") or {}).get("name"), (lieu.get("country") or {}).get("name")])),
                              p["url"], p.get("published_date"), (p.get("type") or {}).get("name"), lieu.get("is_remote")))
    return resultat


def workday(source):
    """id : « locataire.wd5/Site »."""
    hote, site = source["id"].split("/")
    base, recherche = f"https://{hote}.myworkdayjobs.com", {"appliedFacets": {}, "limit": 20, "offset": 0, "searchText": "animator"}
    page = telecharger_json(f"{base}/wday/cxs/{hote.split('.')[0]}/{site}/jobs", donnees=json.dumps(recherche).encode(), entetes={"Content-Type": "application/json"})
    resultat = []
    for p in page["jobPostings"]:
        lieu = p.get("locationsText") or ""
        if re.match(r"\d+ ", lieu):  # « 2 Locations » : la première ville est dans l'adresse.
            lieu = p["externalPath"].split("/")[2].replace("-", " ")
        resultat.append(offre(source, p["externalPath"].rsplit("_", 1)[-1], p["title"], lieu, f"{base}/{site}{p['externalPath']}"))
    return resultat


def texte(morceau):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", morceau))).strip()


def jobvite(source):
    page = telecharger(f"https://jobs.jobvite.com/{source['id']}/jobs")
    motif = rf'<a href="(/{re.escape(source["id"])}/job/(\w+))".*?jv-job-list-name">(.*?)</div>.*?jv-job-list-location">(.*?)</div>'
    resultat = []
    for chemin, ref, titre, lieu in re.findall(motif, page, re.S):
        url, lieu = "https://jobs.jobvite.com" + chemin, texte(lieu)
        if re.search("animat", titre, re.I) and (not lieu or re.match(r"\d+ ", lieu)):  # « 2 Locations » : les villes sont dans la fiche du poste.
            fiche = re.search(r'"jobLocation"\s*:\s*(\[.*?\])\s*,\s*"title"', telecharger(url), re.S)
            adresses = [l["address"] for l in json.loads(fiche.group(1))] if fiche else []
            lieu = lieux([", ".join(filter(None, [a.get("addressLocality"), a.get("addressRegion"), a.get("addressCountry")])) for a in adresses]) or "Lieu inconnu"
        resultat.append(offre(source, ref, texte(titre), lieu, url))
    return resultat


def jazzhr(source):
    page = telecharger(f"https://{source['id']}.applytojob.com/apply")
    motif = r'<a href="(https://[\w-]+\.applytojob\.com/apply/(\w+)/[^"]*)"[^>]*>([^<]+)</a>(.*?)(?=<a href="https://[\w-]+\.applytojob|$)'
    resultat = []
    for url, ref, titre, suite in re.findall(motif, page, re.S):
        lieu = re.search(r'job-location-column">(.*?)</td>|fa-map-marker[^>]*></i>(.*?)</li>', suite, re.S)
        resultat.append(offre(source, ref, texte(titre), texte(lieu.group(1) or lieu.group(2) or "") if lieu else "", url))
    return resultat


def zoho(source):
    """id : l'hôte du portail, par exemple « studio.zohorecruit.com »."""
    page = telecharger(f"https://{source['id']}/jobs/Careers")
    champ = re.search(r'<input type="hidden" value="([^"]*)" id="jobs">', page)
    return [offre(source, p["id"], p.get("Posting_Title") or p["Job_Opening_Name"], ", ".join(filter(None, [p.get("City"), p.get("State"), p.get("Country")])),
                  f"https://{source['id']}/jobs/Careers/{p['id']}", p.get("Date_Opened"), p.get("Job_Type"), p.get("Remote_Job")) for p in json.loads(html.unescape(champ.group(1)))]


def teamtailor(source):
    page, resultat = telecharger(f"https://{source['id']}.teamtailor.com/jobs.rss"), []
    for poste in re.findall(r"<item>(.*?)</item>", page, re.S):
        champ = lambda nom, ou=poste: texte(html.unescape((re.search(rf"<{nom}>(.*?)</{nom}>", ou, re.S) or ["", ""])[1]))
        villes = [", ".join(filter(None, [champ("tt:city", l), champ("tt:country", l)])) for l in re.findall(r"<tt:location>(.*?)</tt:location>", poste, re.S)]
        jour = parsedate_to_datetime(champ("pubDate")).isoformat() if champ("pubDate") else None
        resultat.append(offre(source, champ("link").rsplit("/", 1)[-1].split("-")[0], champ("title"), lieux(villes), champ("link"), jour, distance=champ("remoteStatus") == "fully"))
    return resultat


def ea(source):
    """Electronic Arts et ses studios. Le site ne donne que les résultats d'une recherche."""
    resultat = {}
    for mot in ("animator", "animation"):
        for debut in range(0, 200, 20):
            page = telecharger(f"https://{source['id']}/en_US/careers/SearchJobs/{mot}?jobRecordsPerPage=20&jobOffset={debut}")
            postes = re.findall(r'link_result" href="([^"]+)"[^>]*>(.*?)</a>(.*?)</article>', page, re.S)
            for url, titre, suite in postes:
                villes = [texte(l) for l in re.findall(r'list-item-(?:location|\d+)">([^<]*)<', suite)]
                contrat = re.search(r'list-item-workerType">([^<]*)<', suite)
                ref = url.rsplit("/", 1)[-1]
                resultat[ref] = offre(source, ref, texte(titre), lieux(villes), url, None, contrat and contrat.group(1))
            if len(postes) < 20:
                break
    return list(resultat.values())


def phenom(source):
    """id : adresse de la page de résultats, sans https://. Les offres sont dans les données de la page, 10 à la fois."""
    hote, resultat, debut = source["id"].split("/")[0], [], 0
    while True:
        page = telecharger(f"https://{source['id']}{'&' if '?' in source['id'] else '?'}from={debut}&s=1")
        releve = json.JSONDecoder().raw_decode(page, page.index('"eagerLoadRefineSearch":') + 24)[0]
        postes = releve["data"]["jobs"]
        for p in postes:
            resultat.append(offre({"type": "phenom", "id": hote}, p["jobId"], p["title"], lieux(p.get("multi_location") or [p.get("cityStateCountry") or ""]),
                                  f"https://{source['id'].split('?')[0].rsplit('/', 1)[0]}/job/{p['jobId']}", p.get("postedDate"), p.get("type")))
        debut += 10
        if not postes or debut >= min(releve["totalHits"], 100):
            return resultat


# Sur le site d'un studio, « animation » est partout : on ne garde que ce qui se lit comme un titre de poste.
POSTE = re.compile(r"\banimat(?:or|eur|rice)\b|\b(?:lead|directors?|direct(?:eur|rice)|supervis\w+|head|chef|artiste?|td|intern|stage|stagiaire)\b.{0,25}\banimation\b"
                   r"|\banimation\b.{0,25}\b(?:lead|director|supervisor|artist|td|intern)\b", re.I)


def page(source):
    """Page d'offres d'un studio sans système connu. id : son adresse. « lieu » complète les titres sans ville."""
    contenu = re.sub(r"<(script|style|noscript|nav|footer)\b.*?</\1>", " ", telecharger(source["id"]), flags=re.S | re.I)
    hote, resultat = urllib.parse.urlsplit(source["id"]).netloc, {}

    def ajouter(morceaux, url):
        titre = next((m for m in morceaux if POSTE.search(m) and len(m) <= 110 and not m.endswith((".", "!", "?"))), None)
        if titre:
            autres = " ".join(m for m in morceaux if m != titre)
            ref = identifiant(titre) if url == source["id"] else identifiant(urllib.parse.urlsplit(url).path)
            resultat.setdefault(ref, offre({"type": "page", "id": hote}, ref, titre, autres if regions(autres) else "", url))

    def lien(m):
        url = urllib.parse.urljoin(source["id"], html.unescape(m.group(1)))
        ajouter([x for x in (texte(b) for b in re.split(r"<[^>]+>", m.group(2))) if x], url if url.startswith("http") else source["id"])  # « mailto: »
        return " "

    reste = re.sub(r"""<a\b[^>]*?href=["']([^"']+)["'][^>]*>(.*?)</a>""", lien, contenu, flags=re.S | re.I)
    for bloc in re.findall(r"<(?:h[1-6]|li|strong|span|div|button)\b[^>]*>([^<]{4,140})<", reste):
        ajouter([texte(bloc)], source["id"])
    return list(resultat.values())


def ukg(source):
    """id : « société/ein »."""
    societe, ein = source["id"].split("/")
    base = "https://secure.ukgready.ca/ta"
    releve = telecharger_json(f"{base}/rest/ui/recruitment/companies/%7C{societe}/job-requisitions?offset=1&size=100&sort=desc&ein_id={ein}&lang=en-US", entetes={"Accept": "application/json"})
    return [offre(source, p["id"], p["job_title"], ", ".join(filter(None, [(p.get("location") or {}).get(k) for k in ("city", "state")])).title().replace("Bc", "BC"),
                  f"{base}/{societe}.careers?ShowJob={p['id']}&ein_id={ein}", None, (p.get("employee_type") or {}).get("name")) for p in releve["job_requisitions"]]


def keywords(source):
    """Keywords Studios. id : l'adresse de sa page d'offres, qui donne celle de la liste complète."""
    flux = re.search(r"data_url: '([^']+)'", telecharger(source["id"])).group(1)
    return [offre({"type": "keywords", "id": "keywordsstudios"}, p["id"], html.unescape(p["title"]), html.unescape(p.get("location_text") or "Lieu inconnu"), p["url"])
            for p in telecharger_json(f"{flux}?offset=0&limit=1000")]


def cinesite(source):
    """Cinesite. id : sa page d'offres, qui donne l'adresse de la liste. Les titres français et anglais sont séparés par « -- »."""
    champ = re.search(r"<input[^>]*bamboo-endpoint[^>]*>", telecharger(source["id"])).group(0)
    postes = telecharger_json(html.unescape(re.search(r'value="([^"]+)"', champ).group(1)))["jobs"]
    return [offre({"type": "cinesite", "id": "cinesite"}, identifiant(p["link"].split("//")[-1]), p["fullJobTitle"].split("--")[-1], p.get("location") or "Lieu inconnu", p["link"]) for p in postes]


def netflix(source):
    """Netflix Animation Studios. id : la ville. Le nom du studio, ajouté à la fin de chaque titre, ferait passer tous les postes pour de l'animation."""
    resultat, debut = {}, 0
    while True:
        page = telecharger_json(f"https://explore.jobs.netflix.net/api/apply/v2/jobs?domain=netflix.com&location={urllib.parse.quote(source['id'])}&start={debut}&num=10")
        for p in page["positions"]:
            titre = re.sub(r"\s*-\s*Netflix Animation Studios\s*$", "", p["name"], flags=re.I)
            creee = p.get("t_create")
            resultat[p["id"]] = offre(source, p["id"], titre, lieux([l.replace(",", ", ") for l in p.get("locations") or [p.get("location") or "Lieu inconnu"]]), p["canonicalPositionUrl"], creee and creee * 1000)
        debut += 10
        if not page["positions"] or debut >= min(page["count"], 100):
            return list(resultat.values())


def digitaldomain(source):
    """Digital Domain. id : son flux d'offres. Le code du bureau est à la fin du titre : « Animator : VC ».
    Ses fiches n'existent pas en https : l'offre mène au site du studio (lien Careers)."""
    bureaux, resultat = {"VC": "Vancouver, BC", "MR": "Montréal, QC"}, []
    for poste in re.findall(r"<item>(.*?)</item>", telecharger(source["id"]), re.S):
        titre, lien, jour = (texte(html.unescape((re.search(rf"<{c}>(.*?)</{c}>", poste, re.S) or ["", ""])[1])) for c in ("title", "link", "pubDate"))
        titre, _, code = titre.rpartition(" : ")
        publiee = parsedate_to_datetime(jour).isoformat() if jour else None
        resultat.append(offre({"type": "digitaldomain", "id": "digitaldomain"}, lien.rsplit("=", 1)[-1], titre, bureaux.get(code, "Lieu inconnu"), "https://digitaldomain.com/", publiee))
    return resultat


def wordpress(source):
    """Site WordPress où chaque offre est un article daté, ce qui permet d'écarter les annonces oubliées. id : l'hôte."""
    articles = telecharger_json(f"https://{source['id']}/wp-json/wp/v2/posts?per_page=50")
    return [offre(source, a["id"], texte(a["title"]["rendered"]), "", a["link"], a.get("date")) for a in articles if POSTE.search(texte(a["title"]["rendered"]))]


ADAPTATEURS = {f.__name__: f for f in (smartrecruiters, greenhouse, lever, recruitee, bamboohr, workable, breezy, workday, jobvite, jazzhr, zoho, teamtailor, ea, phenom, page, ukg, keywords, cinesite, netflix, digitaldomain, wordpress)}


def source_de(studio):
    """« source » sert à ce collecteur seul ; type/id/enabled restent ceux d’origine.
    ville, titre et sauf départagent les studios qui partagent le même tableau d'offres.
    lieu sert aux offres publiées sans ville."""
    if studio.get("source"):
        return studio["source"]
    if studio.get("enabled") and studio.get("id"):
        return {"type": studio["type"], "id": studio["id"]}
    return None


def retenir(offres, source, inclure, exclure):
    """Garde l'animation 3D au Canada, et une seule version quand le poste est publié en français et en anglais."""
    ville = re.compile(source["ville"], re.I) if source.get("ville") else None
    titre, sauf = (re.compile(source[k], re.I) if source.get(k) else None for k in ("titre", "sauf"))
    gardees, limite = {}, (datetime.now(timezone.utc) - timedelta(days=730)).isoformat()
    for o in offres:
        if (titre and not titre.search(o["titre"])) or (sauf and sauf.search(o["titre"])):
            continue
        if not inclure.search(o["titre"]) or exclure.search(o["titre"]) or HORS_SUJET.search(o["titre"]):
            continue
        if o["publiee"] and o["publiee"] < limite:  # Annonce oubliée en ligne depuis des années.
            continue
        o = {**o, "lieu": o["lieu"] or source.get("lieu", "")}
        ou = regions(o["lieu"])
        if ou is None or (ville and not ville.search(o["lieu"])):
            continue
        o = {**o, "regions": ou, "lieu": " / ".join(l for l in o["lieu"].split(" / ") if regions(l) is not None)}
        deja = gardees.get(o["cle"])
        if not deja or (o["langue"].startswith("fr") and not deja["langue"].startswith("fr")):
            gardees[o["cle"]] = o
    return [{k: v for k, v in o.items() if k != "langue"} for o in gardees.values()]


def relever(tableau):
    type_, id_ = tableau
    for essai in (1, 2):
        try:
            return ADAPTATEURS[type_]({"type": type_, "id": id_}), None
        except Exception as erreur:
            message = f"{type(erreur).__name__}: {erreur}"[:200]
            if essai == 1:
                time.sleep(2)
    return None, message


def collecter(config):
    inclure, exclure = re.compile(config["keywords_include"], re.I), re.compile(config["keywords_exclude"], re.I)
    sources = [(s, source_de(s)) for s in config["studios"]]
    tableaux = sorted({(src["type"], src["id"]) for _, src in sources if src})
    with ThreadPoolExecutor(12) as groupe:
        releves = dict(zip(tableaux, groupe.map(relever, tableaux)))
    studios = []
    for s, src in sources:
        fiche = {"id": identifiant(s["name"]), "nom": s["name"], "secteurs": s["sectors"], "region": s.get("region") or "", "site": s.get("careers") or "", "surveille": bool(src)}
        if src:
            offres, erreur = releves[(src["type"], src["id"])]
            if erreur:
                fiche["erreur"] = erreur
            else:
                fiche["offres"] = retenir(offres, src, inclure, exclure)
        studios.append(fiche)
    return {"studios": studios}


def envoyer(donnees, adresse, secret):
    corps = json.dumps(donnees, ensure_ascii=False).encode()
    entetes = {"Content-Type": "application/json", "Authorization": f"Bearer {secret}"}
    for essai in (1, 2, 3):
        try:
            return telecharger(adresse.rstrip("/") + "/api/robot", donnees=corps, entetes=entetes, delai=70)
        except urllib.error.HTTPError as erreur:
            if erreur.code < 500 or essai == 3:
                raise
        except (urllib.error.URLError, TimeoutError):
            if essai == 3:
                raise
        time.sleep(5 * essai)


def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    adresse, secret, essai = os.environ.get("APP_URL"), os.environ.get("ROBOT_SECRET"), "--essai" in sys.argv
    if not essai and not (adresse and secret):
        print("APP_URL ou ROBOT_SECRET absent : rien à envoyer.")
        return
    with open(os.path.join(DOSSIER, "studios.json"), encoding="utf-8") as fichier:
        donnees = collecter(json.load(fichier))
    for s in donnees["studios"]:
        if s["surveille"]:
            print(s["nom"], "->", s.get("erreur") or f"{len(s['offres'])} offre(s)")
            for o in s.get("offres", []) if essai else []:
                print("   ", o["titre"], "|", o["lieu"], o["regions"], "|", o["publiee"], "|", o["emploi"])
    if not essai:
        print(envoyer(donnees, adresse, secret))


if __name__ == "__main__":
    main()
