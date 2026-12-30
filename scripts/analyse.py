"""Kennzahlen für die Analyseseite: je Produkt, typische Verläufe nach Alter und Rückvergleich der Signale."""
import re
from bisect import bisect_right
from datetime import date, timedelta
from statistics import median

SEALED = [("Elite Trainer Box", r"elite trainer box"), ("Booster Bundle", r"booster bundle"),
          ("Booster Box", r"booster box"), ("Booster Pack", r"booster pack"), ("Kollektion / Tin", r"collection|\btin\b")]
MIN_NOW = 300      # US-Cent: darunter lohnt sich kein Einzelkauf
MIN_TEST = 500
HORIZON = 182      # Tage für den Rückvergleich
COSTS = 15         # % Gebühren und Versand beim Wiederverkauf (grobe Annahme)

SIGNALS = {
    "boden": lambda f: f["drop"] <= -35 and f["c1"] is not None and f["c1"] >= 0 and f["months"] >= 3,
    "trend": lambda f: f["c3"] is not None and f["c3"] >= 10 and f["c1"] is not None and f["c1"] >= 0,
    "rutsch": lambda f: f["c1"] is not None and f["c1"] <= -20,
    "alle": lambda f: True,
}


def kind_of(entry):
    """Art eines Produkts; None = nicht auswerten (Codekarten, ganze Kartons)."""
    name = entry["name"].lower()
    if "code card" in name or re.search(r"\bcase\b|\bdisplay case\b", name) or entry["rarity"] == "Code Card":
        return None, False
    if entry["number"] or entry["rarity"]:
        return (entry["rarity"] if entry["rarity"] not in ("", "None") else "Ohne Seltenheit"), False
    for label, pattern in SEALED:
        if re.search(pattern, name):
            return label, True
    return None, False


def primary(printings):
    """Die maßgebliche Ausführung: Normal, sonst Holo, sonst die erste."""
    for key in ("Normal", "Holofoil"):
        if key in printings:
            return printings[key]
    return next(iter(printings.values()))


class Series:
    def __init__(self, days, prices):
        self.days = [d for d, p in zip(days, prices) if p]
        self.prices = [p for p in prices if p]
        self.stands = days

    def at(self, day, tolerance=12):
        """Letzter Preis bis zu diesem Tag, höchstens `tolerance` Tage alt."""
        i = bisect_right(self.days, day) - 1
        return self.prices[i] if i >= 0 and (day - self.days[i]).days <= tolerance else None

    def thin(self, day, published):
        """Dünner Handel: in den letzten 6 Monaten fehlt an mehr als jedem fünften Stand ein Preis."""
        start = max(day - timedelta(182), published)
        stands = bisect_right(self.stands, day) - bisect_right(self.stands, start - timedelta(1))
        have = bisect_right(self.days, day) - bisect_right(self.days, start - timedelta(1))
        return stands > 0 and have < 0.8 * stands

    def features(self, day, published):
        now = self.at(day)
        if not now:
            return None
        def change(back):
            old = self.at(day - timedelta(back))
            return round((now / old - 1) * 100) if old else None
        high = max(self.prices[: bisect_right(self.days, day)])
        return {"now": now, "c1": change(30), "c3": change(91), "c12": change(365),
                "drop": round((now / high - 1) * 100), "thin": int(self.thin(day, published)), "months": max(0, (day - published).days // 30)}


def analyse(catalog, groups, dates):
    days = [date.fromisoformat(d) for d in dates]
    last = days[-1]
    rows, kinds, items = [], [], []
    for (cat, pid), entry in sorted(catalog.items()):
        printings = groups.get(entry["groupId"], {}).get(pid)
        kind, sealed = kind_of(entry)
        if not printings or not kind:
            continue
        try:
            published = date.fromisoformat(entry["publishedOn"])
        except ValueError:
            continue
        series = Series(days, primary(printings))
        if not series.prices:
            continue
        items.append((int(cat), int(entry["groupId"]), kind, sealed, published, series))
        f = series.features(last, published)
        if f and f["now"] >= MIN_NOW:
            if [kind, sealed] not in kinds:
                kinds.append([kind, sealed])
            rows.append([int(pid), int(entry["groupId"]), kinds.index([kind, sealed]), entry["name"], entry["number"],
                         f["now"], f["c1"], f["c3"], f["c12"], f["drop"], f["months"], f["thin"]])
    return {"stand": dates[-1], "fields": ["id", "set", "kind", "name", "number", "now", "c1", "c3", "c12", "drop", "months", "thin"],
            "kinds": kinds, "rows": rows, "curves": curves(items, last), "backtest": backtest(items, days)}


def curves(items, last):
    """Median-Preis je Art im Monat m nach Erscheinen, Monat 1 = 100 (englische Sets ab Datenbeginn)."""
    values = {}  # Art -> Monat -> [(Verhältnis, Set)]
    for cat, gid, kind, _, published, series in items:
        if cat != 3 or published < series.days[0] - timedelta(21):
            continue
        base = series.at(published + timedelta(35))
        if not base or base < 100:
            continue
        for month in range(1, 37):
            day = published + timedelta(35 + (month - 1) * 30)
            if day > last:
                break
            price = series.at(day)
            if price:
                values.setdefault(kind, {}).setdefault(month, []).append((price / base * 100, gid))
    out = {}
    for kind, months in values.items():
        points = []
        for month in sorted(months):
            got = months[month]
            sets = len({g for _, g in got})
            if len(got) < 8 or sets < 3:
                break
            points.append([month, round(median(v for v, _ in got)), len(got), sets])
        if len(points) >= 3:
            out[kind] = points
    return out


def backtest(items, days):
    """Was passierte 6 Monate, nachdem ein Signal galt? Stichtage alle 4 Wochen, nur englisch."""
    last, t, stamps = days[-1], days[0] + timedelta(91), []
    while t <= last - timedelta(HORIZON):
        stamps.append(t)
        t += timedelta(28)
    found = {(s, g): [] for s in SIGNALS for g in ("karten", "sealed")}
    for cat, _, _, sealed, published, series in items:
        if cat != 3:
            continue
        for t in stamps:
            if t < published:
                continue
            f = series.features(t, published)
            later = series.at(t + timedelta(HORIZON))
            if not f or not later or f["now"] < MIN_TEST or f["thin"]:
                continue
            change = (later / f["now"] - 1) * 100
            for name, rule in SIGNALS.items():
                if rule(f):
                    found[(name, "sealed" if sealed else "karten")].append(change)
    result = {"horizon": HORIZON, "costs": COSTS, "von": str(stamps[0]) if stamps else None,
              "bis": str(stamps[-1]) if stamps else None, "signals": {}}
    for (name, group), values in found.items():
        if values:
            result["signals"].setdefault(name, {})[group] = {
                "n": len(values), "median": round(median(values)),
                "plus": round(100 * sum(v > COSTS for v in values) / len(values))}
    return result
