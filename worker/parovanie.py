"""Úplnosť podkladov: platby z bankového výpisu a ich párovanie s doručenými faktúrami.

Bez databázy a bez AI volaní. Zásady:
- Výpis je „overený“, len keď sedí počiatočný zostatok + pohyby = konečný zostatok (alebo ide o úplný export CSV).
- Sám sa spáruje len istý pár: suma a k nej variabilný symbol, IBAN alebo názov. Všetko ostatné posúdi kancelária.
"""
from __future__ import annotations

import csv
import io
import re
import xml.etree.ElementTree as ET
from collections import Counter
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal, InvalidOperation

from classify import norm

AMOUNT = r"[-+−–]?\s?(?:\d{1,3}(?:[ \u00a0\u202f.]\d{3})+,\d{2}|\d{1,3}(?:,\d{3})+\.\d{2}|\d+[.,]\d{2})(?!\d)-?"
DAY = r"(\d{1,2})\.\s?(\d{1,2})\.\s?(20\d{2})"


@dataclass
class Payment:
    amount: Decimal               # záporná = odišla z účtu
    day: date
    party: str = ""
    iban: str = ""
    vs: str = ""
    note: str = ""
    currency: str = "EUR"
    id: str = ""


@dataclass
class Statement:
    payments: list[Payment] = field(default_factory=list)
    verified: bool = False
    start: date | None = None
    end: date | None = None
    iban: str = ""


@dataclass
class Doc:
    id: str
    key: str                      # pf | pk | vf
    amount: Decimal | None
    day: date | None = None
    number: str = ""
    vs: str = ""
    supplier: str = ""
    customer: str = ""
    iban: str = ""
    accepted: bool = True         # False = čaká v Doručených na potvrdenie
    label: str = ""


@dataclass
class Match:
    status: str                   # sparovane | na_kontrolu | chyba | netreba
    doc_id: str | None = None
    reason: str = ""


# ---------- čísla, dátumy, názvy ----------
def parse_amount(v) -> Decimal | None:
    s = re.sub(r"[^\d.,+\-−–]", "", str(v if v is not None else ""))
    if not re.search(r"\d", s):
        return None
    neg = bool(re.match(r"^[-−–]", s) or re.search(r"[-−–]$", s))
    s = re.sub(r"[^\d.,]", "", s).strip(".,")
    m = re.match(r"^(.*)[.,](\d{1,2})$", s)
    whole, dec = (m.group(1), m.group(2)) if m else (s, "0")
    try:
        d = Decimal(re.sub(r"\D", "", whole) or "0") + Decimal(dec.ljust(2, "0")) / 100
    except InvalidOperation:
        return None
    return -d if neg else d


def parse_day(v) -> date | None:
    s = str(v or "")
    m = re.search(r"(20\d{2})-(\d{2})-(\d{2})", s)
    if m:
        y, mo, d = m.groups()
    else:
        m = re.search(DAY, s)
        if not m:
            return None
        d, mo, y = m.groups()
    try:
        return date(int(y), int(mo), int(d))
    except ValueError:
        return None


def clean_iban(v) -> str:
    s = re.sub(r"\s", "", str(v or "")).upper()
    return s if re.fullmatch(r"[A-Z]{2}\d{2}[A-Z0-9]{8,30}", s) else ""


def clean_vs(v) -> str:
    return re.sub(r"\D", "", str(v or "")).lstrip("0")[:20]


NAME_STOP = {"spol", "sro", "as", "ks", "vos", "slovensko", "slovakia", "slovenska", "slovenske", "republika", "slovak", "bratislava", "kosice",
             "zilina", "trnava", "nitra", "ltd", "gmbh", "inc", "group", "company", "stores", "firma", "obchod", "obchodna", "spolocnost", "the"}


def name_words(s: str) -> set[str]:
    s = re.sub(r"\b(s\.?\s?r\.?\s?o|a\.?\s?s|k\.?\s?s|spol)\b\.?", " ", norm(s))
    return {w for w in re.findall(r"[a-z0-9]+", s) if len(w) >= 3 and not w.isdigit() and w not in NAME_STOP}


def same_party(a: str, b: str) -> bool:
    x, y = name_words(a), name_words(b)
    if not x or not y:
        return False
    common = x & y
    return len(common) * 2 >= min(len(x), len(y)) and any(len(w) >= 3 for w in common)


# ---------- výpis ----------
def _balanced(start, end, payments) -> bool:
    return start is not None and end is not None and start + sum((p.amount for p in payments), Decimal(0)) == end


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def _find(el, *path):
    for name in path:
        el = next((c for c in el if _local(c.tag) == name), None) if el is not None else None
    return el


def _text(el, *path) -> str:
    x = _find(el, *path)
    return (x.text or "").strip() if x is not None else ""


def _deep(el, name):
    return [x for x in el.iter() if _local(x.tag) == name]


def _xml(data: bytes):
    if b"<!DOCTYPE" in data or b"<!ENTITY" in data:  # cudzí súbor z mailu: entity nerozbaľujeme
        return None
    try:
        return ET.fromstring(data)
    except (ET.ParseError, ValueError):
        return None


def _camt(root) -> Statement | None:
    stmts = _deep(root, "Stmt")
    if not stmts:
        return None
    out, ok = Statement(), True
    for st in stmts:
        out.iban = out.iban or clean_iban(_text(st, "Acct", "Id", "IBAN"))
        a, b = parse_day(_text(st, "FrToDt", "FrDtTm")), parse_day(_text(st, "FrToDt", "ToDtTm"))
        out.start = min(filter(None, (out.start, a)), default=None)
        out.end = max(filter(None, (out.end, b)), default=None)
        bal, pays = {}, []
        for b_ in (x for x in st if _local(x.tag) == "Bal"):
            v = parse_amount(_text(b_, "Amt"))
            bal[_text(b_, "Tp", "CdOrPrtry", "Cd")] = -v if v is not None and _text(b_, "CdtDbtInd") == "DBIT" else v
        for n in (x for x in st if _local(x.tag) == "Ntry"):
            if _text(n, "Sts") == "PDNG" or _text(n, "Sts", "Cd") == "PDNG":
                continue
            sign = -1 if _text(n, "CdtDbtInd") == "DBIT" else 1
            total = parse_amount(_text(n, "Amt"))
            day = parse_day(_text(n, "BookgDt", "Dt") or _text(n, "BookgDt", "DtTm") or _text(n, "ValDt", "Dt"))
            if total is None or day is None:
                ok = False
                continue
            txs = _deep(n, "TxDtls")
            parts = [parse_amount(_text(t, "Amt") or _text(t, "AmtDtls", "TxAmt", "Amt")) for t in txs]
            if len(txs) < 2 or None in parts or sum(parts) != total:  # hromadnú platbu rozpíšeme, len keď súčet sedí
                txs, parts = [txs[0] if txs else n], [total]
            amt = _find(n, "Amt")
            for t, v in zip(txs, parts):
                side = "Cdtr" if sign < 0 else "Dbtr"
                name = next((x for x in (_text(p, side, "Nm") or _text(p, side, "Pty", "Nm") for p in _deep(t, "RltdPties")) if x), "")
                iban = next((x for x in (_text(p, side + "Acct", "Id", "IBAN") for p in _deep(t, "RltdPties")) if x), "")
                note = " ".join(filter(None, [*((x.text or "").strip() for x in _deep(t, "Ustrd")), _text(n, "AddtlNtryInf")]))
                refs = " ".join((x.text or "") for r in _deep(t, "Refs") for x in r) + " " + note
                m = re.search(r"/VS(\d+)", refs) or re.search(r"\bVS[:\s]*(\d{1,10})\b", refs)
                pays.append(Payment(sign * v, day, name, clean_iban(iban), clean_vs(m.group(1)) if m else "", note[:300],
                                    (amt.get("Ccy") if amt is not None else "") or "EUR"))
        ok = ok and _balanced(bal.get("OPBD", bal.get("PRCD")), bal.get("CLBD"), pays)
        out.payments += pays
    out.verified = ok
    return out


CSV_COLS = {"day": ("datum zauct", "datum uctov", "datum transak", "datum spracov", "datum", "date"), "amount": ("suma", "ciastka", "objem", "amount"),
            "party": ("nazov protistr", "nazov partner", "nazov protiuctu", "protistrana", "partner", "prijemca", "nazov"),
            "iban": ("iban protistr", "iban partner", "ucet protistr", "protiucet", "cislo protiuctu", "ucet partner"),
            "vs": ("variabilny", "vs"), "note": ("poznamka", "sprava", "informacia", "popis", "ucel"), "currency": ("mena", "currency"),
            "side": ("debet/kredit", "kredit/debet", "smer", "typ pohybu", "cd")}


def _csv(data: bytes) -> Statement | None:
    text = None
    for enc in ("utf-8-sig", "cp1250"):
        try:
            text = data.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    if not text:
        return None
    lines = text.splitlines()
    for i, line in enumerate(lines[:20]):
        sep = max(";,\t|", key=line.count)
        head = [norm(h).strip().strip('"') for h in next(csv.reader([line], delimiter=sep), [])]
        cols = {}
        for k, names in CSV_COLS.items():
            for n in names:
                j = next((j for j, h in enumerate(head) if (h == n if len(n) <= 2 else h.startswith(n)) and j not in cols.values()), None)
                if j is not None:
                    cols[k] = j
                    break
        if "day" in cols and "amount" in cols and len(cols) >= 3:
            break
    else:
        return None
    out, ok = Statement(), True
    for row in csv.reader(io.StringIO("\n".join(lines[i + 1:])), delimiter=sep):
        if not any(c.strip() for c in row):
            continue
        get = lambda k: row[cols[k]].strip() if k in cols and cols[k] < len(row) else ""
        amount, day = parse_amount(get("amount")), parse_day(get("day"))
        if amount is None or day is None:
            ok = False
            continue
        if amount > 0 and re.match(r"d(ebet|bit)?$|odch|vydaj", norm(get("side"))):
            amount = -amount
        out.payments.append(Payment(amount, day, get("party"), clean_iban(get("iban")), clean_vs(get("vs")), get("note")[:300], get("currency") or "EUR"))
    # export bez jediného mínusu a bez stĺpca so smerom: nevieme, čo odišlo a čo prišlo
    out.verified = ok and bool(out.payments) and ("side" in cols or any(p.amount < 0 for p in out.payments))
    return out if out.payments else None


def _pdf_text(text: str) -> Statement | None:
    """Jednoduchá tabuľka v texte. Vráti výsledok, len keď sedia zostatky, inak nech výpis číta AI."""
    t = norm(text)
    bal = lambda word: next((parse_amount(m.group(1)) for m in re.finditer(rf"{word}[a-z]*\s+(?:zostatok|stav)[^\d\n+−–-]{{0,40}}({AMOUNT})", t)), None)
    start, end = bal("pociatocn"), bal("konecn")
    if start is None or end is None:
        return None
    pays = []
    for raw in text.splitlines():
        m = re.match(rf"^\s*{DAY}\s+(.*?)\s*({AMOUNT})\s*(?:EUR|€)?\s*$", raw)
        if not m:
            continue
        day, amount = parse_day(raw), parse_amount(m.group(5))
        if day is None or amount is None:
            continue
        rest = re.sub(rf"^\s*{DAY}\s+", "", m.group(4))
        vs = re.search(r"\bVS[:\s]*(\d{1,10})\b", rest)
        iban = re.search(r"\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,7}\b", rest)
        party = rest
        for x in filter(None, (vs, iban)):
            party = party.replace(x.group(0), " ")
        pays.append(Payment(amount, day, re.sub(r"\s+", " ", party).strip(" ,;"), clean_iban(iban.group(0)) if iban else "", clean_vs(vs.group(1)) if vs else "", rest[:300]))
    if not _balanced(start, end, pays):
        return None
    m = re.search(rf"obdobie[^\d\n]{{0,20}}{DAY}\s*(?:-|–|az|do)+\s*{DAY}", t)
    a, b = (parse_day(".".join(m.groups()[:3])), parse_day(".".join(m.groups()[3:]))) if m else (None, None)
    return Statement(pays, True, a, b)


def statement_from_file(data: bytes, filename: str, text: str) -> Statement | None:
    ext = filename.lower().rsplit(".", 1)[-1]
    if ext == "xml":
        root = _xml(data)
        return _camt(root) if root is not None else None
    if ext == "csv":
        return _csv(data)
    return _pdf_text(text) if text else None


def statement_from_ai(ai: dict) -> Statement | None:
    pays = []
    for t in ai.get("transactions") or []:
        amount, day = parse_amount(t.get("amount")), parse_day(t.get("date"))
        if amount is None or day is None:
            return None
        pays.append(Payment(amount, day, (t.get("counterparty") or "").strip()[:200], clean_iban(t.get("iban")), clean_vs(t.get("vs")),
                            (t.get("note") or "").strip()[:300], (t.get("currency") or "EUR").strip()[:3].upper() or "EUR"))
    ok = _balanced(parse_amount(ai.get("opening_balance")), parse_amount(ai.get("closing_balance")), pays)
    return Statement(pays, ok, parse_day(ai.get("from")), parse_day(ai.get("to")), clean_iban(ai.get("account_iban")))


def subtract_known(payments: list[Payment], known: list[tuple]) -> list[Payment]:
    """Ten istý výpis poslaný dvakrát (alebo PDF aj CSV) nesmie platby zdvojiť. known = (deň, suma, VS) už uložených platieb."""
    have, out = Counter(known), []
    for p in payments:
        k = (p.day, p.amount, p.vs)
        if have[k] > 0:
            have[k] -= 1
        else:
            out.append(p)
    return out


# ---------- údaje z faktúry ----------
def _amount_after(text: str, words: str, skip: str = "") -> Decimal | None:
    best = None
    for m in re.finditer(words, text):
        seg = text[m.end():m.end() + 70]
        a = re.search(AMOUNT, seg)
        if not a or (skip and re.search(skip, seg[:a.start()])):
            continue
        v = parse_amount(a.group(0))
        if v and (best is None or v > best):
            best = v
    return best


def invoice_data(text: str, ai: dict | None) -> dict:
    ai, text = ai or {}, text or ""
    t = norm(text)
    amount = number = vs = None
    if "<" in text[:200] and "isdoc" in t[:2000]:
        root = _xml(text.encode())
        if root is not None:
            pay = _deep(root, "PayableAmount") or _deep(root, "TaxInclusiveAmount")
            amount, number = parse_amount(pay[0].text) if pay else None, _text(root, "ID")
            vs = next((x.text for x in _deep(root, "VariableSymbol")), None)
    else:
        amount = (_amount_after(t, r"na uhradu|k uhrade|zostava uhradit|amount due")
                  or _amount_after(t, r"\b(?:celkom|spolu|celkova suma|suma|total)\b", r"bez dph|zaklad|\bdph\b|vat"))
        m = re.search(r"(?:faktura|invoice|danovy doklad|doklad)[ \t]*(?:c\.|cislo|no\.?|number|#)?[ \t:]*([a-z]{0,4}[-/ ]?\d[\w/-]*)", t)
        number = m.group(1).strip().upper() if m else ""
        m = re.search(r"variabilny symbol[\s:]*(\d{1,10})|\bvs[\s:]+(\d{1,10})\b", t)
        vs = (m.group(1) or m.group(2)) if m else ""

    def party(word):
        m = re.search(rf"^\s*{word}[ \t]*:[ \t]*(.+)$", text, re.I | re.M)
        return re.split(r",?\s*I[ČC]O\b", m.group(1))[0].strip(" ,;")[:200] if m else ""

    def day():
        for w in ("vystaven", "dodani", ""):
            m = re.search(rf"{w}[^\d\n]{{0,20}}{DAY}", t)
            if m:
                return parse_day(".".join(m.groups()))
        return None

    ib = re.search(r"\bSK\d{2}(?:\s?\d{4}){5}\b", text)
    a = parse_amount(ai.get("total"))
    a = a if a is not None else amount
    d = parse_day(ai.get("issue_date")) or parse_day(ai.get("delivery_date")) or day()
    return {"suma": f"{abs(a):.2f}" if a else None, "cislo": (ai.get("number") or number or "").strip()[:60],
            "vs": clean_vs(ai.get("variable_symbol") or vs), "dodavatel": (ai.get("supplier_name") or party(r"dod[aá]vate[lľ]")).strip()[:200],
            "odberatel": (ai.get("customer_name") or party(r"odberate[lľ]")).strip()[:200],
            "iban": clean_iban(ai.get("supplier_iban") or (ib.group(0) if ib else "")), "datum": d.isoformat() if d else None}


# ---------- párovanie ----------
def needs_no_invoice(p: Payment, client_name: str) -> tuple[str, str] | None:
    who, what = norm(p.party), norm(f"{p.party} {p.note}")
    if p.amount == 0:
        return "netreba", "Nulový pohyb."
    if p.party and name_words(p.party) and name_words(p.party) == name_words(client_name):
        return "netreba", "Prevod medzi vlastnými účtami."
    if not p.iban and re.search(r"poplat|vedenie uctu|\burok|dan z urok", what):
        return "netreba", "Bankový poplatok alebo úrok."
    if re.search(r"vyber z bankomatu|vyber hotovosti|\batm\b|vklad hotovosti", what):
        return "netreba", "Výber alebo vklad hotovosti."
    if p.amount < 0:
        if re.search(r"socialna poistovna|zdravotna poistovna|financna sprava|danovy urad|colny urad|financne riaditelstvo", who):
            return "netreba", "Dane a odvody."
        if re.search(r"\bmzd[ay]\b|\bvyplat[ay]\b", norm(p.note)):
            return "netreba", "Mzda."
        if re.search(r"splatka (uveru|istiny|pozicky)", what):
            return "netreba", "Splátka úveru."
        if p.iban[4:8] == "8180":
            return "na_kontrolu", "Účet v Štátnej pokladnici, pravdepodobne daň alebo odvod."
    else:
        if re.search(r"vrateni|refund|dobropis|storno|reklamaci", what):
            return "na_kontrolu", "Vyzerá to na vrátené peniaze, nie na vašu faktúru."
        if re.search(r"(trzby|zuctovanie|vyuctovanie)\s.*(pos|kart|terminal)|platobny terminal", what):
            return "netreba", "Tržby z platobného terminálu."
    return None


def _idents(d: Doc) -> set[str]:
    return {x for x in ([clean_vs(d.vs)] if d.vs else [clean_vs(d.number), clean_vs(re.sub(r"\D", "", d.number)[-10:])]) if x}


def _level(p: Payment, d: Doc) -> int:
    """3 = istý pár, 2 a 1 = návrh pre kanceláriu, 0 = nepatria k sebe."""
    ids = _idents(d)
    vs_ok = bool(p.vs and p.vs in ids) or any(len(i) >= 4 and re.search(rf"(?<!\d)0*{i}(?!\d)", p.note) for i in ids)
    gap = (p.day - d.day).days if d.day else 0
    if not (-60 <= gap <= 400 if vs_ok else -35 <= gap <= 150):
        return 0
    same = d.amount is not None and abs(p.amount) == d.amount
    party = same_party(p.party, d.supplier if p.amount < 0 else d.customer) or bool(p.amount < 0 and p.iban and p.iban == d.iban)
    if vs_ok:
        return 3 if same else 2
    if same:
        return (2 if p.vs and ids else 3) if party else 1
    return 2 if d.amount is None and party else 0


def match(payments: list[Payment], docs: list[Doc], client_name: str) -> list[Match]:
    pool, seen = [], set()
    for d in sorted(docs, key=lambda d: not d.accepted):
        k = (d.key, norm(d.number), d.amount, norm(d.supplier))
        if d.number and d.amount is not None:
            if k in seen:
                continue  # tá istá faktúra poslaná dvakrát
            seen.add(k)
        pool.append(d)
    out: list[Match | None] = [None] * len(payments)
    for i, p in enumerate(payments):
        r = needs_no_invoice(p, client_name)
        if r and r[0] == "netreba":
            out[i] = Match("netreba", None, r[1])
    pairs = []
    for i, p in enumerate(payments):
        if out[i]:
            continue
        for d in pool:
            if (d.key == "vf") != (p.amount > 0):
                continue
            lv = _level(p, d)
            if lv:
                pairs.append((-lv, abs((p.day - d.day).days) if d.day else 0, i, d))
    used = set()
    for lv, _, i, d in sorted(pairs, key=lambda x: x[:3]):
        if out[i] or d.id in used:
            continue
        used.add(d.id)
        if not d.accepted:
            out[i] = Match("na_kontrolu", d.id, "Faktúra prišla, ale čaká v Doručených na potvrdenie.")
        elif lv == -3:
            out[i] = Match("sparovane", d.id, "Sedí suma a variabilný symbol, účet alebo názov.")
        elif d.amount is None:
            out[i] = Match("na_kontrolu", d.id, "Faktúra prišla, ale nevedel som z nej prečítať sumu.")
        elif d.amount != abs(payments[i].amount):
            out[i] = Match("na_kontrolu", d.id, "Variabilný symbol sedí, suma nie. Môže ísť o čiastočnú úhradu.")
        else:
            out[i] = Match("na_kontrolu", d.id, "Suma sedí, variabilný symbol alebo názov nie.")
    for i, p in enumerate(payments):
        if out[i]:
            continue
        r = needs_no_invoice(p, client_name)
        unread = next((d for d in pool if d.amount is None and d.id not in used and (d.key == "vf") == (p.amount > 0)
                       and (d.day is None or -35 <= (p.day - d.day).days <= 150)), None)
        if r:
            out[i] = Match(r[0], None, r[1])
        elif unread:
            out[i] = Match("na_kontrolu", None, f"Môže patriť k dokladu {unread.label or 'bez sumy'}, z ktorého som nevedel prečítať sumu.")
        else:
            out[i] = Match("chyba")
    return out
