"""Baut aus dem privaten Repository Pokemarkt die Verlaufsdateien für die App (nach dist/verlauf/).

Öffentlich werden nur: TCGplayer-Verläufe (USD) aller Karten und Cardmarket-Verläufe (EUR)
der Produkte aus data/watchlist.json und data/merkliste.json. Nie die ganze Cardmarket-Datei.
Aufruf: python3 scripts/build-history.py <pokemarkt-ordner> <ziel> [data-ordner]
"""
import csv, gzip, json, sys
from pathlib import Path

CM_FIELDS = ["trend", "avg7", "avg30", "low"]


def rows(path):
    with gzip.open(path, "rt", newline="") as f:
        yield from csv.DictReader(f)


def cents(value):
    return round(float(value) * 100) or None if value else None


def dump(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")))


def wanted_ids(data):
    ids = set()
    for name in ("watchlist.json", "merkliste.json"):
        f = data / name
        if f.exists():
            ids |= {str(e["cardmarketId"]) for e in json.loads(f.read_text()) if e.get("cardmarketId")}
    return ids


def cardmarket(src, out, ids):
    cards = {i: [] for i in ids}
    for f in sorted((src / "cardmarket/daily").glob("*.csv.gz")):
        for r in rows(f):
            if r["idProduct"] in cards:
                values = [cents(r.get(k)) for k in CM_FIELDS]
                if any(values):
                    cards[r["idProduct"]].append([f.name[:10], *values])
    dump(out / "cardmarket.json", {"fields": ["date", *CM_FIELDS], "cards": {k: v for k, v in sorted(cards.items()) if v}})


def tcgplayer(src, out):
    catalog = {(r["categoryId"], r["productId"]): r for r in rows(src / "tcgplayer/catalog.csv.gz")}
    files = {}  # Datum -> Datei; ein Tagesstand ersetzt den Wochenstand desselben Tages
    for folder in ("history", "daily"):
        files.update({f.name[:10]: f for f in (src / "tcgplayer" / folder).glob("*.csv.gz")})
    dates = sorted(files)
    groups = {}  # groupId -> productId -> Ausführung -> Preise je Datum (US-Cent)
    for i, day in enumerate(dates):
        for r in rows(files[day]):
            price = cents(r["marketPrice"])
            if price is None or (r["categoryId"], r["productId"]) not in catalog:
                continue
            product = groups.setdefault(r["groupId"], {}).setdefault(r["productId"], {})
            product.setdefault(r["subTypeName"], [None] * len(dates))[i] = price
    sets, search = [], []
    for (cat, pid), r in sorted(catalog.items()):
        if pid in groups.get(r["groupId"], {}):
            search.append([int(pid), int(r["groupId"]), r["name"], r["number"]])
    for gid, products in sorted(groups.items()):
        info = next(catalog[k] for k in ((c, next(iter(products))) for c in ("3", "85")) if k in catalog)
        sets.append([int(gid), int(info["categoryId"]), info["groupName"], info["publishedOn"]])
        dump(out / f"tcg/{gid}.json", products)
    dump(out / "tcg/index.json", {"dates": dates, "sets": sets})
    dump(out / "tcg/search.json", search)
    return len(sets), len(search), len(dates)


def main(src, out, data=Path("data")):
    src = src / "data"
    ids = wanted_ids(data)
    cardmarket(src, out, ids)
    n_sets, n_cards, n_dates = tcgplayer(src, out)
    print(f"{n_cards} Produkte in {n_sets} Sets, {n_dates} Stände; Cardmarket-Auswahl: {len(ids)} Nummern")


if __name__ == "__main__":
    main(*map(Path, sys.argv[1:]))
