"""Relève les offres des studios et les envoie à l'application (dossier application/).

Lancé après watcher.py par GitHub Actions. Sans APP_URL ni ROBOT_SECRET, ne fait rien.
Essai sans envoi : python collecte.py --essai"""
import json, os, re, sys, time, unicodedata, urllib.error, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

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
HORS_SUJET = re.compile(r"engineer|ing[eé]nieur|programm|developer|d[eé]veloppeur|general application|spontan|talent pool|\bcrowds?\b application", re.I)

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
    return [offre(source, p["id"], p["title"], (p.get("location") or {}).get("name", ""), p["absolute_url"], p.get("first_published"), langue=p.get("language") or "")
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


ADAPTATEURS = {f.__name__: f for f in (smartrecruiters, greenhouse, lever, recruitee, bamboohr)}


def source_de(studio):
    """« source » sert à ce collecteur seul ; type/id/enabled restent ceux de watcher.py.
    ville, titre et sauf départagent les studios qui partagent le même tableau d'offres."""
    if studio.get("source"):
        return studio["source"]
    if studio.get("enabled") and studio.get("id"):
        return {"type": studio["type"], "id": studio["id"]}
    return None


def retenir(offres, source, inclure, exclure):
    """Garde l'animation 3D au Canada, et une seule version quand le poste est publié en français et en anglais."""
    ville = re.compile(source["ville"], re.I) if source.get("ville") else None
    titre, sauf = (re.compile(source[k], re.I) if source.get(k) else None for k in ("titre", "sauf"))
    gardees = {}
    for o in offres:
        if (titre and not titre.search(o["titre"])) or (sauf and sauf.search(o["titre"])):
            continue
        if not inclure.search(o["titre"]) or exclure.search(o["titre"]) or HORS_SUJET.search(o["titre"]):
            continue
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
    with ThreadPoolExecutor(8) as groupe:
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
