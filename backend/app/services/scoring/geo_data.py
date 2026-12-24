"""Small local gazetteer. Add a row/alias here to extend geographic coverage.

Regions are administrative regions, not commuting areas. No coordinates or
estimated distances are supplied. Ambiguous foreign uses remain unknown.
"""

import re
import unicodedata
from typing import Literal

from app.schemas.location import Place

COUNTRY_ALIASES = {
    "france": ("France", {"france", "fr"}),
    "germany": ("Germany", {"germany", "allemagne", "deutschland"}),
    "belgium": ("Belgium", {"belgium", "belgique"}),
    "netherlands": ("Netherlands", {"netherlands", "pays bas"}),
    "spain": ("Spain", {"spain", "espagne", "espana"}),
    "italy": ("Italy", {"italy", "italie", "italia"}),
    "portugal": ("Portugal", {"portugal"}),
    "ireland": ("Ireland", {"ireland", "irlande"}),
    "luxembourg": ("Luxembourg", {"luxembourg"}),
    "switzerland": ("Switzerland", {"switzerland", "suisse"}),
    "united kingdom": (
        "United Kingdom",
        {"united kingdom", "uk", "u.k.", "royaume uni"},
    ),
    "united states": (
        "United States",
        {"united states", "united states of america", "usa", "u.s.a.", "etats unis"},
    ),
    "canada": ("Canada", {"canada"}),
    "india": ("India", {"india", "inde"}),
    "sri lanka": ("Sri Lanka", {"sri lanka"}),
    "malaysia": ("Malaysia", {"malaysia", "malaisie"}),
    "singapore": ("Singapore", {"singapore", "singapour"}),
    "norway": ("Norway", {"norway", "norvege"}),
    "iceland": ("Iceland", {"iceland", "islande"}),
    "liechtenstein": ("Liechtenstein", {"liechtenstein"}),
}
# Membership is only asserted for countries in this deliberately small registry.
EU_COUNTRIES = {
    "france",
    "germany",
    "belgium",
    "netherlands",
    "spain",
    "italy",
    "portugal",
    "ireland",
    "luxembourg",
}
EEA_COUNTRIES = EU_COUNTRIES | {"norway", "iceland", "liechtenstein"}
EUROPE_COUNTRIES = EEA_COUNTRIES | {"united kingdom", "switzerland"}
REGIONS = {
    "ile-de-france": (
        "Île-de-France",
        {
            "ile de france",
            "idf",
            "region parisienne",
            "paris region",
            "paris area",
            "greater paris",
            "grand paris",
        },
    ),
    "auvergne-rhone-alpes": ("Auvergne-Rhône-Alpes", {"auvergne rhone alpes", "aura"}),
    "provence-alpes-cote-d-azur": (
        "Provence-Alpes-Côte d’Azur",
        {"provence alpes cote d azur", "paca", "cote d azur"},
    ),
    "occitanie": ("Occitanie", {"occitanie"}),
    "nouvelle-aquitaine": ("Nouvelle-Aquitaine", {"nouvelle aquitaine"}),
    "pays-de-la-loire": ("Pays de la Loire", {"pays de la loire"}),
    "hauts-de-france": ("Hauts-de-France", {"hauts de france"}),
    "bretagne": ("Bretagne", {"bretagne", "brittany"}),
    "grand-est": ("Grand Est", {"grand est"}),
    "normandie": ("Normandie", {"normandie", "normandy"}),
    "bourgogne-franche-comte": ("Bourgogne-Franche-Comté", {"bourgogne franche comte"}),
    "centre-val-de-loire": ("Centre-Val de Loire", {"centre val de loire"}),
    "corse": ("Corse", {"corse", "corsica"}),
}
# canonical key: (display name, region, country, aliases)
CITIES = {
    "paris": ("Paris", "ile-de-france", "france", {"paris"}),
    "versailles": ("Versailles", "ile-de-france", "france", {"versailles"}),
    "nanterre": ("Nanterre", "ile-de-france", "france", {"nanterre"}),
    "courbevoie": ("Courbevoie", "ile-de-france", "france", {"courbevoie"}),
    "puteaux": ("Puteaux", "ile-de-france", "france", {"puteaux"}),
    "boulogne-billancourt": (
        "Boulogne-Billancourt",
        "ile-de-france",
        "france",
        {"boulogne billancourt"},
    ),
    "issy-les-moulineaux": (
        "Issy-les-Moulineaux",
        "ile-de-france",
        "france",
        {"issy les moulineaux"},
    ),
    "rueil-malmaison": (
        "Rueil-Malmaison",
        "ile-de-france",
        "france",
        {"rueil malmaison"},
    ),
    "lyon": ("Lyon", "auvergne-rhone-alpes", "france", {"lyon", "lyons"}),
    "grenoble": ("Grenoble", "auvergne-rhone-alpes", "france", {"grenoble"}),
    "saint-etienne": (
        "Saint-Étienne",
        "auvergne-rhone-alpes",
        "france",
        {"saint etienne", "st etienne"},
    ),
    "annecy": ("Annecy", "auvergne-rhone-alpes", "france", {"annecy"}),
    "clermont-ferrand": (
        "Clermont-Ferrand",
        "auvergne-rhone-alpes",
        "france",
        {"clermont ferrand"},
    ),
    "marseille": (
        "Marseille",
        "provence-alpes-cote-d-azur",
        "france",
        {"marseille", "marseilles"},
    ),
    "nice": ("Nice", "provence-alpes-cote-d-azur", "france", {"nice"}),
    "aix-en-provence": (
        "Aix-en-Provence",
        "provence-alpes-cote-d-azur",
        "france",
        {"aix en provence"},
    ),
    "toulon": ("Toulon", "provence-alpes-cote-d-azur", "france", {"toulon"}),
    "toulouse": ("Toulouse", "occitanie", "france", {"toulouse"}),
    "montpellier": ("Montpellier", "occitanie", "france", {"montpellier"}),
    "nimes": ("Nîmes", "occitanie", "france", {"nimes"}),
    "bordeaux": ("Bordeaux", "nouvelle-aquitaine", "france", {"bordeaux"}),
    "poitiers": ("Poitiers", "nouvelle-aquitaine", "france", {"poitiers"}),
    "limoges": ("Limoges", "nouvelle-aquitaine", "france", {"limoges"}),
    "la-rochelle": ("La Rochelle", "nouvelle-aquitaine", "france", {"la rochelle"}),
    "nantes": ("Nantes", "pays-de-la-loire", "france", {"nantes"}),
    "angers": ("Angers", "pays-de-la-loire", "france", {"angers"}),
    "le-mans": ("Le Mans", "pays-de-la-loire", "france", {"le mans"}),
    "lille": ("Lille", "hauts-de-france", "france", {"lille"}),
    "amiens": ("Amiens", "hauts-de-france", "france", {"amiens"}),
    "rennes": ("Rennes", "bretagne", "france", {"rennes"}),
    "brest": ("Brest", "bretagne", "france", {"brest"}),
    "strasbourg": ("Strasbourg", "grand-est", "france", {"strasbourg"}),
    "reims": ("Reims", "grand-est", "france", {"reims"}),
    "nancy": ("Nancy", "grand-est", "france", {"nancy"}),
    "metz": ("Metz", "grand-est", "france", {"metz"}),
    "rouen": ("Rouen", "normandie", "france", {"rouen"}),
    "caen": ("Caen", "normandie", "france", {"caen"}),
    "le-havre": ("Le Havre", "normandie", "france", {"le havre"}),
    "dijon": ("Dijon", "bourgogne-franche-comte", "france", {"dijon"}),
    "besancon": ("Besançon", "bourgogne-franche-comte", "france", {"besancon"}),
    "orleans": ("Orléans", "centre-val-de-loire", "france", {"orleans"}),
    "tours": ("Tours", "centre-val-de-loire", "france", {"tours"}),
    "ajaccio": ("Ajaccio", "corse", "france", {"ajaccio"}),
    "bastia": ("Bastia", "corse", "france", {"bastia"}),
    "berlin": ("Berlin", "berlin", "germany", {"berlin"}),
    "london": ("London", "greater-london", "united kingdom", {"london", "londres"}),
    "brussels": ("Brussels", "brussels-capital", "belgium", {"brussels", "bruxelles"}),
    "amsterdam": ("Amsterdam", "north-holland", "netherlands", {"amsterdam"}),
    "geneva": ("Geneva", "geneva", "switzerland", {"geneva", "geneve"}),
}
GROUP_ALIASES: dict[Literal["europe", "eu", "eea"], set[str]] = {
    "europe": {"europe"},
    "eu": {"eu", "european union", "union europeenne"},
    "eea": {"eea", "european economic area", "espace economique europeen"},
}


def normalize_text(text: str) -> str:
    text = "".join(
        char
        for char in unicodedata.normalize("NFKD", text.casefold())
        if not unicodedata.combining(char)
    )
    text = re.sub(r"[’'‐‑–—-]", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def contains_phrase(text: str, phrase: str) -> bool:
    return bool(
        re.search(
            rf"(?<!\w){re.escape(normalize_text(phrase))}(?!\w)", normalize_text(text)
        )
    )


def extract_places(text: str) -> tuple[list[Place], bool]:
    text = re.sub(r"\S+@\S+|https?://\S+|www\.\S+", " ", text)
    normalized = normalize_text(text)
    aliases: list[tuple[str, Place]] = []
    for key, (label, region, country, names) in CITIES.items():
        aliases.extend(
            (
                normalize_text(alias),
                Place(key=key, label=label, city=key, region=region, country=country),
            )
            for alias in names
        )
    for key, (label, names) in REGIONS.items():
        aliases.extend(
            (
                normalize_text(alias),
                Place(key=key, label=label, region=key, country="france"),
            )
            for alias in names
        )
    for key, (label, names) in COUNTRY_ALIASES.items():
        aliases.extend(
            (normalize_text(alias), Place(key=key, label=label, country=key))
            for alias in names
        )
    for key, names in GROUP_ALIASES.items():
        aliases.extend(
            (
                normalize_text(alias),
                Place(
                    key=key,
                    label=key.upper() if key != "europe" else "Europe",
                    group=key,
                ),
            )
            for alias in names
        )
    found: dict[str, Place] = {}
    occupied: list[tuple[int, int]] = []
    explicit_countries: set[str] = set()
    for alias, place in sorted(aliases, key=lambda value: len(value[0]), reverse=True):
        for match in re.finditer(rf"(?<!\w){re.escape(alias)}(?!\w)", normalized):
            if any(
                start < match.end() and end > match.start() for start, end in occupied
            ):
                continue
            occupied.append((match.start(), match.end()))
            found[place.key] = place
            if not place.city and not place.region and place.country:
                explicit_countries.add(place.country)
    places = list(found.values())
    inferred_countries = {
        place.country for place in places if place.city or place.region
    }
    conflict = bool(
        explicit_countries
        and inferred_countries
        and not explicit_countries & inferred_countries
    )
    # An unqualified local Paris must not be interpreted as Paris, France when
    # the explicit address says USA. A mixed list of cities is handled by callers.
    if conflict:
        return [], True
    places = [
        place
        for place in places
        if not (
            (
                not place.city
                and not place.region
                and place.country in inferred_countries
            )
            or (
                not place.city
                and place.region
                and any(other.city and other.region == place.region for other in places)
            )
        )
    ]
    return sorted(places, key=lambda place: place.key), False


def extract_options(text: str) -> tuple[list[Place], bool]:
    """Keep explicit alternative work sites distinct from city/country addresses."""
    found: dict[str, Place] = {}
    conflict = False
    for option in re.split(r"\b(?:or|ou)\b", text, flags=re.I):
        places, bad = extract_places(option)
        conflict |= bad
        found.update((place.key, place) for place in places)
    return sorted(found.values(), key=lambda place: place.key), conflict


def extract_locations(text: str) -> set[str]:
    return {place.key for place in extract_places(text)[0]}


def match_area(candidate: Place, target: Place) -> bool | None:
    if target.group:
        if not candidate.country:
            return None
        allowed = {
            "europe": EUROPE_COUNTRIES,
            "eu": EU_COUNTRIES,
            "eea": EEA_COUNTRIES,
        }[target.group]
        return candidate.country in allowed
    for level in ("city", "region", "country"):
        expected = getattr(target, level)
        if expected:
            actual = getattr(candidate, level)
            if actual:
                return bool(actual == expected)
            if (
                candidate.country
                and target.country
                and candidate.country != target.country
            ):
                return False
            return None
    return None
