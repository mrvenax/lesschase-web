"""Rozpoznanie dokladu bez AI: klient podľa odosielateľa alebo IČO, typ podľa kľúčových slov, obdobie podľa dátumov."""
from __future__ import annotations

import re
import unicodedata
from collections import Counter
from dataclasses import dataclass, field
from datetime import date

FREE_DOMAINS = {
    "gmail.com", "googlemail.com", "azet.sk", "centrum.sk", "post.sk", "zoznam.sk", "atlas.sk", "pobox.sk",
    "outlook.com", "outlook.sk", "hotmail.com", "live.com", "yahoo.com", "icloud.com", "me.com", "seznam.cz",
    "email.cz", "gmx.net", "gmx.com", "proton.me", "protonmail.com", "inmail.sk", "orangemail.sk", "stonline.sk",
}

MONTHS = {"januar": 1, "februar": 2, "marec": 3, "april": 4, "maj": 5, "jun": 6, "jul": 7, "august": 8,
          "september": 9, "oktober": 10, "november": 11, "december": 12}


def norm(s: str) -> str:
    s = unicodedata.normalize("NFKD", s or "")
    return "".join(c for c in s if not unicodedata.combining(c)).lower()


def split_emails(s: str) -> list[str]:
    return [x.strip().lower() for x in re.split(r"[,;\s]+", s or "") if "@" in x or x.startswith("@")]


def find_icos(text: str) -> list[str]:
    """IČO: 8 číslic, aj s medzerami (36 811 274). Vráti v poradí výskytu bez duplikátov."""
    out: list[str] = []
    for m in re.finditer(r"(?<![\d])(\d{2}\s?\d{3}\s?\d{3})(?![\d])", text or ""):
        v = re.sub(r"\s", "", m.group(1))
        if v not in out:
            out.append(v)
    return out


def find_periods(text: str) -> list[str]:
    found = []
    for m in re.finditer(r"(?<!\d)(\d{1,2})\.\s?(\d{1,2})\.\s?(20\d{2})(?!\d)", text or ""):
        d, mo, y = int(m.group(1)), int(m.group(2)), int(m.group(3))
        if 1 <= d <= 31 and 1 <= mo <= 12:
            found.append(f"{y:04d}-{mo:02d}")
    t = norm(text)
    for name, mo in MONTHS.items():
        for m in re.finditer(name + r"[a-z]*\s+(20\d{2})", t):
            found.append(f"{int(m.group(1)):04d}-{mo:02d}")
    for m in re.finditer(r"(?<!\d)(0?[1-9]|1[0-2])\s?/\s?(20\d{2})(?!\d)", t):
        found.append(f"{int(m.group(2)):04d}-{int(m.group(1)):02d}")
    return found


def default_period(today: date) -> str:
    """Doklady prichádzajúce do 20. dňa patria spravidla za predchádzajúci mesiac."""
    if today.day <= 20:
        y, m = (today.year - 1, 12) if today.month == 1 else (today.year, today.month - 1)
    else:
        y, m = today.year, today.month
    return f"{y:04d}-{m:02d}"


def open_periods(today: date) -> list[str]:
    """Mesiace, ktoré sa práve zbierajú: po 20. dni už beží nový, ale minulý sa ešte dourgúva."""
    prev = default_period(today.replace(day=1))
    cur = default_period(today)
    return [prev] if prev == cur else [prev, cur]


def months_between(a: str, b: str) -> int:
    return (int(a[:4]) * 12 + int(a[5:7])) - (int(b[:4]) * 12 + int(b[5:7]))


@dataclass
class Client:
    id: str
    name: str
    ico: str
    email: str
    sender_emails: str


@dataclass
class DocType:
    id: str
    key: str
    label: str
    keywords: str


@dataclass
class Result:
    client_id: str | None = None
    doc_type_id: str | None = None
    period: str | None = None
    confidence: int = 0
    reasons: list[str] = field(default_factory=list)
    fields: list[dict] = field(default_factory=list)
    sender_known: bool = False   # adresa je uložená pri klientovi alebo súbor prišiel cez jeho odkaz
    period_found: bool = False   # mesiac je z dátumov na doklade, nie len predpoklad


def match_client(from_email: str, text: str, clients: list[Client], own_ico: str = "") -> tuple[Client | None, int, str]:
    fe = (from_email or "").lower().strip()
    dom = fe.split("@")[-1] if "@" in fe else ""
    icos = [i for i in find_icos(text) if i != own_ico]
    by_ico = [c for i in icos for c in clients if c.ico and re.sub(r"\s", "", c.ico) == i]
    known = [c for c in clients if fe and fe in [c.email.lower()] + split_emails(c.sender_emails)]
    if len(known) > 1:  # jedna adresa pre viac firiem: rozhodne IČO na doklade, inak kancelária
        hit = list(dict.fromkeys(c.id for c in by_ico if c in known))
        if len(hit) == 1:
            c = next(c for c in known if c.id == hit[0])
            return c, 60, f"Odosielateľ {fe} posiela za viac klientov, IČO na doklade patrí klientovi {c.name}."
        return None, 0, f"Adresa {fe} je uložená pri viacerých klientoch ({', '.join(c.name for c in known)}) a IČO na doklade medzi nimi nerozhodlo."
    if known:
        c = known[0]
        if by_ico and c.ico and c not in by_ico:
            return c, 40, f"Odosielateľ {fe} je uložený pri klientovi {c.name}, ale IČO na doklade patrí klientovi {by_ico[0].name}."
        return c, 60, f"Odosielateľ {fe} je uložený pri klientovi {c.name}."
    if dom and dom not in FREE_DOMAINS:
        for c in clients:
            doms = {a.split("@")[-1] for a in [c.email.lower()] + split_emails(c.sender_emails) if "@" in a}
            if dom in doms:
                return c, 45, f"Doména @{dom} patrí klientovi {c.name}."
    if by_ico:
        c = by_ico[0]
        return c, 50, f"Na doklade je IČO {c.ico}, ktoré patrí klientovi {c.name}."
    return None, 0, ""


def match_type(subject: str, filename: str, text: str, types: list[DocType], client: Client | None) -> tuple[DocType | None, int, str]:
    head = norm(f"{subject} {filename}")
    body = norm(text[:4000])
    by_key = {t.key: t for t in types}
    best, score = None, 0
    for t in types:
        kws = [norm(k.strip()) for k in t.keywords.split(",") if k.strip()]
        s = 0
        for k in kws:
            if len(k) <= 2:
                if re.search(r"(?<![a-z])" + re.escape(k) + r"(?![a-z])", head):
                    s += 2
                continue
            if k in head:
                s += 3
            if k in body:
                s += 1
        if s > score:
            best, score = t, s
    if best is None:
        return None, 0, ""
    # faktúra: vydaná, ak je klient na doklade dodávateľ (jeho IČO je prvé)
    if best.key in ("pf", "vf") and client and client.ico:
        icos = find_icos(text)
        ci = re.sub(r"\s", "", client.ico)
        if "vf" in by_key and icos and icos[0] == ci and "prijat" not in head:
            best = by_key["vf"]
        elif "pf" in by_key and icos and ci in icos[1:] and "vydan" not in head:
            best = by_key["pf"]
    pts = 25 if score >= 3 else 15
    return best, pts, f"Typ „{best.label}“ podľa {'názvu súboru alebo predmetu' if score >= 3 else 'obsahu'}."


def classify(*, from_email: str, subject: str, filename: str, text: str, clients: list[Client], types: list[DocType],
             today: date, own_ico: str = "", known_client_id: str | None = None, shared_subject: bool = False) -> Result:
    r = Result()
    client = None
    if known_client_id:
        client = next((c for c in clients if c.id == known_client_id), None)
        if client:
            r.confidence += 60
            r.sender_known = True
            r.reasons.append(f"Klient {client.name} nahral súbor cez svoj odkaz.")
    if client is None:
        client, pts, why = match_client(from_email, f"{text}", clients, own_ico)
        r.confidence += pts
        r.sender_known = pts == 60
        if why:
            r.reasons.append(why)
    if client:
        r.client_id = client.id
    # pri maile s viacerými prílohami predmet opisuje všetky naraz, rozhoduje preto najprv samotný súbor
    t, pts, why = match_type("" if shared_subject else subject, filename, text, types, client)
    if t is None and shared_subject:
        t, pts, why = match_type(subject, filename, text, types, client)
        pts = min(pts, 15)
    if t:
        r.doc_type_id = t.id
        r.confidence += pts
        r.reasons.append(why)
    base = default_period(today)
    found = find_periods(f"{subject} {filename} {text[:6000]}")
    periods = [p for p in found if 0 <= months_between(base, p) <= 3]
    if not periods:  # všetky dátumy sú už z bežiaceho mesiaca (napr. prvá januárová faktúra 8. januára)
        periods = [p for p in found if p == f"{today:%Y-%m}"]
    if periods:
        r.period = Counter(periods).most_common(1)[0][0]
        r.confidence += 10
        r.period_found = True
        r.reasons.append(f"Obdobie podľa dátumov na doklade.")
    else:
        r.period = base
    r.confidence = min(r.confidence, 99)
    return r
