"""LessChase – pracovník na pozadí (beží v GitHub Actions každých 10 minút).

1. Stiahne nové e-maily s prílohami zo schránky kancelárie (IMAP, len číta, nič nemaže ani neoznačí).
2. Rozpozná doklad: klient, typ podkladu, obdobie. Istý doklad odškrtne sám, ostatné dá na potvrdenie.
3. Prečíta odpovede klientov bez dokladu (sľub, otázka, „tento mesiac netreba“) a podľa nich koná.
4. Prečíta platby z bankového výpisu a porovná ich s doručenými faktúrami (parovanie.py).
5. Raz denne pripraví urgencie, schválené urgencie odošle zo schránky kancelárie (SMTP).
6. Keď si nie je istý, položí otázku správcovi a pošle mu upozornenie e-mailom.

Premenné prostredia:
  LESSCHASE_DB_URL         pripojenie k databáze (Supabase, session pooler)
  SUPABASE_URL             adresa projektu (na ukladanie súborov)
  SUPABASE_SECRET_KEY      tajný kľúč projektu (service role / sb_secret_…)
  GEMINI_API_KEY           zapne AI cez Google Gemini (pozri ai.py)
  ANTHROPIC_API_KEY        alebo AI cez Anthropic Claude
  LESSCHASE_AI_PROVIDER    voliteľné: gemini | anthropic
  LESSCHASE_AI_MODEL       voliteľné: názov modelu
  LESSCHASE_LOCAL_STORAGE  len na testy: priečinok namiesto Supabase Storage
"""
from __future__ import annotations

import base64
import email
import email.policy
import imaplib
import io
import json
import mimetypes
import os
import urllib.parse
import re
import smtplib
import ssl
import sys
import traceback
import uuid
from datetime import date, datetime, timedelta, timezone
from email.message import EmailMessage
from email.utils import formataddr, parseaddr, parsedate_to_datetime, make_msgid
from zoneinfo import ZoneInfo

import psycopg
from psycopg.rows import dict_row

sys.path.insert(0, os.path.dirname(__file__))
from classify import Client, DocType, classify, default_period, find_icos, months_between, norm, open_periods  # noqa: E402
import ai as ailib  # noqa: E402
import parovanie as P  # noqa: E402

TZ = ZoneInfo("Europe/Bratislava")
DOC_EXT = {".pdf", ".jpg", ".jpeg", ".png", ".heic", ".webp", ".tif", ".tiff", ".xlsx", ".xls", ".csv", ".xml",
           ".isdoc", ".docx", ".doc", ".zip", ".txt", ".ods", ".odt"}
MAX_FILE = 25 * 1024 * 1024
MAX_MESSAGES_PER_RUN = 60
MAX_SEND_PER_RUN = 30


def log(*a):
    """Záznamy behu sú verejné (verejný repozitár): nikdy do nich nepatria mená, adresy, predmety, názvy súborov ani text chyby."""
    print(datetime.now(TZ).strftime("%H:%M:%S"), *a, flush=True)


def tag(o) -> str:
    return f"[{str(o['id'])[:8]}]"


def err(e: BaseException) -> str:
    """Chyba bez obsahu: text výnimky môže obsahovať údaje klienta, preto len typ, kód a riadky nášho kódu."""
    code = getattr(e, "sqlstate", None) or getattr(e, "smtp_code", None) or getattr(e, "status_code", None)
    if not code and isinstance(e, (RuntimeError, ailib.AIUnavailable)):
        m = re.match(r"(?:Gemini |[^()\d]*\()(\d{3})\b", str(e))
        code = m and m.group(1)
    here = os.path.dirname(os.path.abspath(__file__))
    lines = [f"{os.path.basename(f.filename)}:{f.lineno}" for f in traceback.extract_tb(e.__traceback__)
             if os.path.dirname(os.path.abspath(f.filename)) == here]
    return " ".join(x for x in (type(e).__name__, str(code or ""), "<".join(reversed(lines))) if x)


# ---------- úložisko súborov ----------
class SupabaseStorage:
    def __init__(self, url: str, key: str):
        import requests
        self.s = requests.Session()
        self.base = url.rstrip("/") + "/storage/v1"
        self.s.headers["apikey"] = key
        if key.startswith("eyJ"):
            self.s.headers["Authorization"] = "Bearer " + key

    def put(self, path: str, data: bytes, mime: str):
        r = self.s.post(f"{self.base}/object/doklady/{path}", data=data,
                        headers={"Content-Type": mime or "application/octet-stream", "x-upsert": "true"}, timeout=120)
        if r.status_code >= 300:
            raise RuntimeError(f"Uloženie súboru zlyhalo ({r.status_code}): {r.text[:200]}")

    def get(self, path: str) -> bytes:
        r = self.s.get(f"{self.base}/object/doklady/{path}", timeout=120)
        if r.status_code >= 300:
            raise RuntimeError(f"Načítanie súboru zlyhalo ({r.status_code})")
        return r.content


class LocalStorage:
    def __init__(self, root: str):
        self.root = root

    def put(self, path, data, mime):
        p = os.path.join(self.root, path)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, "wb") as f:
            f.write(data)

    def get(self, path):
        with open(os.path.join(self.root, path), "rb") as f:
            return f.read()


# ---------- text z dokladu ----------
def extract_text(data: bytes, filename: str, pages: int = 4, limit: int = 12000) -> str:
    ext = os.path.splitext(filename.lower())[1]
    try:
        if ext == ".pdf":
            from pypdf import PdfReader
            rd = PdfReader(io.BytesIO(data))
            return "\n".join((p.extract_text() or "") for p in rd.pages[:pages])[:limit]
        if ext in (".xml", ".isdoc", ".csv", ".txt"):
            for enc in ("utf-8", "cp1250", "latin-1"):
                try:
                    return data.decode(enc)[:limit]
                except UnicodeDecodeError:
                    continue
    except Exception as e:  # poškodený súbor nemá zastaviť spracovanie
        log("text z dokladu:", err(e))
    return ""


# ---------- pomocné ----------
def safe_name(name: str) -> str:
    base = norm(name)
    base = re.sub(r"[^a-z0-9._-]+", "-", base).strip("-")
    return base[:80] or "subor"


def imap_folder(name: str) -> str:
    """Názov priečinka pre IMAP: diakritika ide v upravenom UTF-7 (RFC 3501)."""
    out = re.sub(r"[^\x20-\x7e]+", lambda m: "&" + base64.b64encode(m[0].encode("utf-16-be")).decode().rstrip("=").replace("/", ",") + "-",
                 name.replace("&", "&-"))
    return '"' + out.replace("\\", "\\\\").replace('"', '\\"') + '"'


def decode_header(v) -> str:
    return str(v or "").strip()


def attachments_of(msg) -> list[tuple[str, str, bytes]]:
    out = []
    for part in msg.walk():
        if part.is_multipart():
            continue
        fn = part.get_filename()
        ctype = part.get_content_type()
        if not fn:
            if ctype == "application/pdf":
                fn = "doklad.pdf"
            else:
                continue
        fn = decode_header(fn)
        ext = os.path.splitext(fn.lower())[1]
        if ext not in DOC_EXT:
            continue
        data = part.get_payload(decode=True) or b""
        if not data or len(data) > MAX_FILE:
            continue
        if ctype.startswith("image/") and len(data) < 30_000:  # logá a podpisy v pätičke
            continue
        mime = ctype if ctype != "application/octet-stream" else (mimetypes.guess_type(fn)[0] or ctype)
        out.append((fn, mime, data))
    return out


def body_excerpt(msg) -> str:
    try:
        part = msg.get_body(preferencelist=("plain", "html"))
        if part is None:
            return ""
        t = part.get_content()
        if part.get_content_type() == "text/html":
            t = re.sub(r"<[^>]+>", " ", t)
        return re.sub(r"\s+", " ", t).strip()[:500]
    except Exception:
        return ""


MON = ["január", "február", "marec", "apríl", "máj", "jún", "júl", "august", "september", "október", "november", "december"]


def period_label(p: str) -> str:
    return f"{MON[int(p[5:]) - 1]} {p[:4]}"


def platieb(n: int, gen: bool = False) -> str:
    return f"{n} platieb" if gen else f"{n} {'platba' if n == 1 else 'platby' if 2 <= n <= 4 else 'platieb'}"


def message_text(msg) -> str:
    """Text správy bez citovanej pôvodnej správy."""
    try:
        part = msg.get_body(preferencelist=("plain", "html"))
        if part is None:
            return ""
        t = part.get_content()
        if part.get_content_type() == "text/html":
            t = re.sub(r"<br\s*/?>|</p>", "\n", t, flags=re.I)
            t = re.sub(r"<[^>]+>", " ", t)
    except Exception:
        return ""
    out = []
    for line in t.splitlines():
        s = line.strip()
        if s.startswith(">") or re.match(r"^(On .+wrote:|Dňa .+napísal|.*napísal\(a\):|-----Original Message|---------- Forwarded)", s):
            break
        out.append(s)
    return re.sub(r"\n{3,}", "\n\n", "\n".join(out)).strip()


IMAP_ERR = ("Prihlásenie do schránky zlyhalo: e-mail alebo heslo nie je správne. Pri Gmaile zadajte heslo "
            "aplikácie (16 znakov), nie bežné heslo, a v Gmaile musí byť zapnutý prístup IMAP.")


# ---------- hlavná práca ----------
class Worker:
    def __init__(self, db, storage, ai, today: date | None = None, now: datetime | None = None):
        self.db = db
        self.storage = storage
        self.ai = ai
        self.now = now or datetime.now(TZ)
        self.today = today or self.now.date()
        self.ai_down = False
        self.new_statements = []

    def use_ai(self, o) -> bool:
        return bool(self.ai) and bool(o["ai_enabled"]) and not self.ai_down

    def ai_may_read(self, o, row) -> bool:
        """Bezplatné Gemini: Google môže obsah čítať, preto doň idú len doklady od klientov zadaných v aplikácii."""
        if getattr(self.ai, "provider", "") != "gemini" or os.environ.get("LESSCHASE_AI_PAID") == "1":
            return True
        return bool(row["client_id"] or self.client_by_sender(o, (row["from_email"] or "").lower()))

    def ai_call(self, fn, *a, **k):
        try:
            return fn(*a, **k)
        except ailib.AIUnavailable as e:
            log("AI nedostupná, pokračujem bez nej:", err(e))
            self.ai_down = True
        except Exception as e:
            log("AI:", err(e))
        return None

    def handbook(self, o) -> list[str]:
        return [r["text"] for r in self.q("select text from public.handbook where office_id=%s and active order by created_at", (o["id"],))]

    def report(self, o, text: str):
        """Správa od LessChase do rozhovoru – správca vidí, čo urobil sám."""
        self.q("insert into public.chat_messages(office_id, role, content, user_id) values (%s,'assistant',%s,null)", (o["id"], text))

    def ask(self, o, text: str, options: list[dict], inbox_id=None, client_id=None, kind="doklad"):
        if inbox_id and self.q("select 1 from public.questions where inbox_id=%s and status='otvorena'", (inbox_id,)):
            return
        self.q("insert into public.questions(office_id, inbox_id, client_id, kind, text, options) values (%s,%s,%s,%s,%s,%s::jsonb)",
               (o["id"], inbox_id, client_id, kind, text, json.dumps(options, ensure_ascii=False)))

    def q(self, sql, args=None):
        with self.db.cursor(row_factory=dict_row) as cur:
            cur.execute(sql, args or ())
            return cur.fetchall() if cur.description else []

    def run(self):
        self.q("update public.offices set ai_available = %s where ai_available is distinct from %s", (bool(self.ai), bool(self.ai)))
        for o in self.q("select * from public.offices order by created_at"):
            for step in (self.fetch_mail, self.classify_pending, self.read_data, self.pair_payments, self.handle_messages, self.apply_rules, self.reminders, self.send_approved, self.notify):
                try:
                    step(o)
                except Exception as e:
                    log(step.__name__, tag(o), err(e))

    # 1) schránka
    def fetch_mail(self, o):
        mb = self.q("select m.*, s.password from public.mailbox m left join public.mailbox_secret s using (office_id) where m.office_id=%s", (o["id"],))
        if not mb or not mb[0]["enabled"] or not mb[0]["password"]:
            return
        mb = mb[0]
        try:
            imap = imaplib.IMAP4_SSL(mb["imap_host"], int(mb["imap_port"]), timeout=60)
        except Exception as e:
            self.q("update public.mailbox set last_error=%s where office_id=%s", (f"Server {mb['imap_host']} neodpovedá: {e}", o["id"]))
            return
        try:
            try:
                imap.login(mb["username"] or mb["email"], mb["password"])
            except imaplib.IMAP4.error:
                self.q("update public.mailbox set last_error=%s where office_id=%s", (IMAP_ERR, o["id"]))
                return
            typ, data = imap.select(imap_folder(mb["imap_folder"]), readonly=True)
            if typ != "OK":
                self.q("update public.mailbox set last_error=%s where office_id=%s", (f"Priečinok {mb['imap_folder']} v schránke neexistuje.", o["id"]))
                return
            uv = imap.response("UIDVALIDITY")[1]
            uidvalidity = int(uv[0]) if uv and uv[0] else 0
            last = int(mb["last_uid"])
            if uidvalidity != int(mb["uid_validity"]) or last == 0:
                since = (self.today - timedelta(days=14)).strftime("%d-%b-%Y")
                typ, data = imap.uid("search", None, "SINCE", since)
                last = 0
            else:
                typ, data = imap.uid("search", None, "UID", f"{last + 1}:*")
            uids = sorted(int(x) for x in (data[0] or b"").split() if int(x) > last)[:MAX_MESSAGES_PER_RUN]
            own = (mb["email"] or "").lower()
            new = 0
            for uid in uids:
                typ, msgdata = imap.uid("fetch", str(uid), "(BODY.PEEK[])")
                raw = next((p[1] for p in msgdata if isinstance(p, tuple)), None)
                if raw:
                    new += self.store_message(o, raw, own)
                last = uid
            self.q("update public.mailbox set last_uid=%s, uid_validity=%s, last_sync=now(), last_error='' where office_id=%s",
                   (last, uidvalidity, o["id"]))
            if new:
                log(tag(o), f"nové doklady zo schránky: {new}")
        finally:
            try:
                imap.logout()
            except Exception:
                pass

    def store_message(self, o, raw: bytes, own: str) -> int:
        msg = email.message_from_bytes(raw, policy=email.policy.default)
        from_name, from_email = parseaddr(str(msg.get("From", "")))
        from_email = from_email.lower()
        if own and from_email == own:
            return 0
        atts = attachments_of(msg)
        mid = str(msg.get("Message-ID", "")).strip() or f"uid-{uuid.uuid4()}"
        if not atts:
            return self.store_text_message(o, msg, mid, from_email, from_name)
        try:
            received = parsedate_to_datetime(str(msg.get("Date")))
        except Exception:
            received = datetime.now(timezone.utc)
        # každá príloha je samostatný doklad – v jednom maile býva faktúra aj výpis
        new = 0
        for i, (fn, mime, data) in enumerate(atts, 1):
            key = mid if len(atts) == 1 else f"{mid} #{i}"
            if self.q("select 1 from public.inbox where office_id=%s and message_id in (%s,%s)", (o["id"], mid, key)):
                continue
            inbox_id = str(uuid.uuid4())
            path = f"{o['id']}/email/{inbox_id}/1-{safe_name(fn)}"
            self.storage.put(path, data, mime)
            with self.db.transaction():
                self.q("""insert into public.inbox(id, office_id, source, message_id, from_email, from_name, subject, excerpt, received_at, status, processed)
                          values (%s,%s,'email',%s,%s,%s,%s,%s,%s,'na_potvrdenie',false)""",
                       (inbox_id, o["id"], key, from_email, from_name[:200], str(msg.get("Subject", ""))[:300], body_excerpt(msg), received))
                self.q("insert into public.attachments(office_id, inbox_id, filename, mime, size, storage_path) values (%s,%s,%s,%s,%s,%s)",
                       (o["id"], inbox_id, fn[:200], mime[:100], len(data), path))
            new += 1
        return new

    def client_by_sender(self, o, sender: str):
        if not sender:
            return None
        rows = self.q("""select * from public.clients where office_id=%s and active and
                         (lower(email)=%s or position(%s in lower(sender_emails)) > 0) order by created_at limit 1""",
                      (o["id"], sender, sender))
        return rows[0] if rows else None

    def store_text_message(self, o, msg, mid, from_email, from_name) -> int:
        """Správa bez prílohy: zapíše sa len vtedy, keď je od známeho klienta (odpoveď na urgenciu a pod.)."""
        if str(msg.get("Auto-Submitted", "no")).lower() not in ("", "no") or msg.get("List-Id") or msg.get("Precedence") in ("bulk", "list"):
            return 0
        c = self.client_by_sender(o, from_email)
        if not c:
            return 0
        if self.q("select 1 from public.inbox where office_id=%s and message_id=%s", (o["id"], mid)):
            return 0
        try:
            received = parsedate_to_datetime(str(msg.get("Date")))
        except Exception:
            received = datetime.now(timezone.utc)
        text = message_text(msg)
        self.q("""insert into public.inbox(office_id, source, kind, message_id, from_email, from_name, subject, excerpt, received_at, status, processed, client_id)
                  values (%s,'email','sprava',%s,%s,%s,%s,%s,%s,'ignorovane',false,%s)""",
               (o["id"], mid, from_email, from_name[:200], str(msg.get("Subject", ""))[:300], text[:2000], received, c["id"]))
        return 1

    # 2b) odpovede klientov bez dokladu
    def handle_messages(self, o):
        rows = self.q("select i.*, c.name as client_name from public.inbox i join public.clients c on c.id=i.client_id "
                      "where i.office_id=%s and i.kind='sprava' and not i.processed order by i.received_at limit 30", (o["id"],))
        if not rows:
            return
        current = default_period(self.today)
        types = [DocType(str(t["id"]), t["key"], t["label"], t["keywords"])
                 for t in self.q("select * from public.doc_types where office_id=%s order by position", (o["id"],))]
        hb = self.handbook(o)
        for m in rows:
            # po 20. dni sa odpoveď týka ešte minulého mesiaca, kým v ňom klientovi niečo chýba
            period = next((p for p in open_periods(self.today) if self.q(
                "select 1 from public.requirements where client_id=%s and period=%s and status in ('chyba','ciastocne','vratene') limit 1",
                (m["client_id"], p))), current)
            missing = [r["label"] for r in self.q(
                "select d.label from public.requirements r join public.doc_types d on d.id=r.doc_type_id "
                "where r.client_id=%s and r.period=%s and r.status in ('chyba','vratene') order by d.position", (m["client_id"], period))]
            missing += [f"faktúra k platbe {r['t']}" for r in self.q(
                "select public.app_payment_text(b) as t from public.bank_payments b where client_id=%s and period=%s and status='chyba' order by day limit 20",
                (m["client_id"], period))]
            res = None
            # adresa patrí viacerým klientom: nevieme, za ktorého píše, rozhodne kancelária
            shared = len(self.q("select 1 from public.clients where office_id=%s and active and (lower(email)=%s or position(%s in lower(sender_emails)) > 0) limit 2",
                                (o["id"], m["from_email"], m["from_email"]))) > 1
            if self.use_ai(o) and not shared:
                res = self.ai_call(self.ai.read_message, m["excerpt"], m["subject"], m["client_name"], missing, types, self.today, hb)
                if res is None and self.ai_down:
                    break  # skúsi sa pri ďalšom behu
            self.act_on_message(o, m, res, types, period)
            self.q("update public.inbox set processed=true where id=%s", (m["id"],))

    def act_on_message(self, o, m, res, types, period):
        name, cid = m["client_name"], m["client_id"]
        quote = (m["excerpt"] or "").strip()
        quote = (quote[:300] + "…") if len(quote) > 300 else quote
        if not res:
            self.ask(o, f"{name} poslal správu bez dokladu: „{quote}“. Pozrite sa na ňu, prosím.",
                     [{"label": "Beriem na vedomie", "action": "none"}], inbox_id=m["id"], client_id=cid, kind="sprava")
            return
        summary = (res.get("summary") or "").strip() or quote
        self.q("insert into public.events(office_id, client_id, period, kind, text, actor) values (%s,%s,%s,'sprava',%s,null)",
               (o["id"], cid, period, f"Klient napísal: {summary}"))
        intent = res.get("intent")
        done = []
        if intent == "slubuje_poslat":
            until = None
            try:
                until = date.fromisoformat((res.get("promised_date") or "").strip())
            except ValueError:
                pass
            if until is None or until <= self.today:
                until = self.today + timedelta(days=int(o["reminder_gap_days"]))
            until = min(until, self.today + timedelta(days=21))
            self.q("select public.pause_reminders(%s,%s,%s)", (cid, until, "klient sľúbil poslať podklady"))
            done.append(f"Urgencie som pozastavil do {until.day}. {until.month}.")
        if intent == "netreba" or res.get("not_needed"):
            keys = set(res.get("not_needed") or [])
            for t in types:
                if t.key in keys and self.q("select 1 from public.requirements where client_id=%s and period=%s and doc_type_id=%s and status='chyba'",
                                            (cid, period, t.id)):
                    self.q("select public.set_requirement(%s,%s,%s,'netreba','')", (cid, t.id, period))
                    done.append(f"{t.label} som označil, že tento mesiac netreba.")
        if res.get("needs_office") or intent in ("otazka", "poslal_inak"):
            q = (res.get("question_for_office") or "").strip()
            self.ask(o, f"{name}: {summary}" + (f" {q}" if q else ""),
                     [{"label": "Vybavím to sám", "action": "none"},
                      {"label": "Beriem na vedomie", "action": "none"}], inbox_id=m["id"], client_id=cid, kind="sprava")
        if done:
            self.report(o, f"{name} napísal: {summary} " + " ".join(done))

    # 2) rozpoznanie
    def classify_pending(self, o):
        rows = self.q("select * from public.inbox where office_id=%s and kind='doklad' and not processed order by received_at limit 40", (o["id"],))
        if not rows:
            return
        clients = [Client(str(c["id"]), c["name"], c["ico"], c["email"], c["sender_emails"])
                   for c in self.q("select * from public.clients where office_id=%s and active", (o["id"],))]
        types = [DocType(str(t["id"]), t["key"], t["label"], t["keywords"])
                 for t in self.q("select * from public.doc_types where office_id=%s order by position", (o["id"],))]
        own_ico = re.sub(r"\s", "", o["ico"] or "")
        hb = self.handbook(o)
        for row in rows:
            atts = self.q("select * from public.attachments where inbox_id=%s order by created_at", (row["id"],))
            text, first = "", None
            names = []
            for a in atts:
                names.append(a["filename"])
                if first is None:
                    first = a
                if len(text) < 12000 and os.path.splitext(a["filename"].lower())[1] in (".pdf", ".xml", ".isdoc", ".csv", ".txt"):
                    try:
                        text += "\n" + extract_text(self.storage.get(a["storage_path"]), a["filename"])
                    except Exception as e:
                        log("súbor:", err(e))
            res = classify(from_email=row["from_email"], subject=row["subject"], filename=" ".join(names), text=text,
                           clients=clients, types=types, today=self.today, own_ico=own_ico, shared_subject=" #" in row["message_id"],
                           known_client_id=str(row["client_id"]) if row["client_id"] else None)
            fields, ai = [], None
            if self.use_ai(o) and first is not None and self.ai_may_read(o, row) and first["size"] <= 15 * 1024 * 1024:
                try:
                    blob = self.storage.get(first["storage_path"])
                except Exception as e:
                    log("súbor:", err(e))
                    blob = None
                ai = self.ai_call(self.ai.read_document, blob, first["mime"], first["filename"], types, hb) if blob else None
                if ai:
                    fields = self.merge_ai(res, ai, clients, types, own_ico)
            if not fields:
                icos = find_icos(text)
                if icos:
                    fields.append({"label": "IČO na doklade", "value": ", ".join(icos[:3])})
            tname = next((t.label for t in types if t.id == res.doc_type_id), "")
            cname = next((c.name for c in clients if c.id == res.client_id), "")
            data = None
            if next((t.key for t in types if t.id == res.doc_type_id), "") in ("pf", "vf", "pk"):
                data = P.invoice_data(text, ai)
                if data["suma"] is None and not ai:
                    data = None  # skúsi to ešte read_data
            auto = res.client_id and res.doc_type_id and res.confidence >= int(o["auto_threshold"])
            status = "priradene" if auto else ("na_potvrdenie" if res.client_id else "neznamy")
            if not res.client_id:
                res.reasons.append("Odosielateľa ani IČO nepoznám. Priraďte klienta, nabudúce to LessChase urobí sám.")
            self.q("""update public.inbox set client_id=%s, doc_type_id=%s, period=%s, confidence=%s, reason=%s, fields=%s::jsonb,
                      status=%s, data=%s::jsonb, processed=true where id=%s""",
                   (res.client_id, res.doc_type_id, res.period, res.confidence, " ".join(res.reasons), json.dumps(fields, ensure_ascii=False),
                    status, json.dumps(data, ensure_ascii=False) if data else None, row["id"]))
            if auto:
                self.q("select public.accept_doc(%s,%s,%s)", (res.client_id, res.doc_type_id, res.period))
                self.q("insert into public.events(office_id, client_id, period, kind, text, actor) values (%s,%s,%s,'doklad',%s,null)",
                       (o["id"], res.client_id, res.period, f"{tname} prijaté automaticky: {row['subject'] or 'doklad'}" +
                        (f" ({row['from_email']})" if row["from_email"] else "")))
            if not auto:
                self.ask_about_doc(o, row, res, cname, tname)
            log(tag(o), f"doklad {str(row['id'])[:8]}: {res.confidence} %, {status}")

    def ask_about_doc(self, o, row, res, cname, tname):
        who = row["from_name"] or row["from_email"] or "klient"
        what = f"„{row['subject']}“" if row["subject"] else "bez predmetu"
        if " #" in row["message_id"]:  # mail s viacerými prílohami: povedať, o ktorú ide
            f = self.q("select filename from public.attachments where inbox_id=%s limit 1", (row["id"],))
            what += f", súbor {f[0]['filename']}" if f else ""
        per = res.period or default_period(self.today)
        plabel = f"{MON[int(per[5:]) - 1]} {per[:4]}"
        opts = []
        if res.client_id and res.doc_type_id:
            text = f"Doklad od {who} ({what}) vyzerá ako {tname.lower()} klienta {cname} za {plabel}. Mám ho tak zaradiť?"
            opts.append({"label": "Áno, zaradiť", "action": "confirm", "client_id": res.client_id, "doc_type_id": res.doc_type_id, "period": per})
        elif res.client_id:
            text = f"Doklad od {who} ({what}) patrí klientovi {cname}, ale neviem, aký je to podklad. Pozriete sa naň?"
        else:
            text = f"Neviem, ktorému klientovi patrí doklad od {who} ({what}). Priraďte ho, prosím, nabudúce to už budem vedieť."
        opts.append({"label": "Pozriem sa sám", "action": "open"})
        opts.append({"label": "Nie je to doklad", "action": "ignore"})
        self.ask(o, text, opts, inbox_id=row["id"], client_id=res.client_id)

    def merge_ai(self, res, ai: dict, clients, types, own_ico) -> list[dict]:
        t = next((t for t in types if t.key == ai.get("doc_type")), None)
        if t:
            if res.doc_type_id == t.id:
                res.confidence += 10
            elif res.doc_type_id is None:
                res.doc_type_id = t.id
                res.confidence += 25 if ai.get("doc_type_sure") else 15
            elif ai.get("doc_type_sure"):
                res.doc_type_id = t.id
            res.reasons.append(f"AI: {ai.get('summary', '').strip()}")
        if not res.client_id:
            for key in ("customer_ico", "supplier_ico"):
                ico = re.sub(r"\D", "", ai.get(key) or "")
                c = next((c for c in clients if ico and re.sub(r"\D", "", c.ico) == ico and ico != own_ico), None)
                if c:
                    res.client_id = c.id
                    res.confidence += 50
                    res.reasons.append(f"IČO {ico} na doklade patrí klientovi {c.name}.")
                    if key == "supplier_ico" and t and t.key == "pf":
                        vf = next((x for x in types if x.key == "vf"), None)
                        if vf:
                            res.doc_type_id = vf.id
                    break
        # smer faktúry určuje IČO, nie AI: tá nevie, z pohľadu ktorého klienta sa na doklad pozerá
        client = next((c for c in clients if c.id == res.client_id), None)
        by_key = {x.key: x for x in types}
        cur = next((x for x in types if x.id == res.doc_type_id), None)
        if client and client.ico and cur and cur.key in ("pf", "vf"):
            ci, sup, cust = (re.sub(r"\D", "", v or "") for v in (client.ico, ai.get("supplier_ico"), ai.get("customer_ico")))
            right = "vf" if ci == sup != cust else "pf" if ci == cust != sup else None
            if right in by_key:
                res.doc_type_id = by_key[right].id
                t = by_key[right]
        p = (ai.get("period") or "").strip()
        if re.fullmatch(r"20\d{2}-(0[1-9]|1[0-2])", p) and p != res.period:
            res.period = p
        if self.ai_confirms_period(res, ai, client, clients, types, p):
            res.confidence += 10
            res.reasons.append("Odosielateľa poznám a obdobie je na doklade.")
        res.confidence = min(res.confidence, 99)
        labels = [("Typ dokladu", t.label if t else ai.get("doc_type")), ("Dodávateľ", ai.get("supplier_name")),
                  ("IČO dodávateľa", ai.get("supplier_ico")), ("Odberateľ", ai.get("customer_name")),
                  ("IČO odberateľa", ai.get("customer_ico")), ("Číslo dokladu", ai.get("number")),
                  ("Dátum vystavenia", ai.get("issue_date")), ("Dátum dodania", ai.get("delivery_date")),
                  ("Splatnosť", ai.get("due_date")), ("Suma spolu", ai.get("total")), ("DPH", ai.get("vat"))]
        return [{"label": a, "value": str(b)} for a, b in labels if b]

    def ai_confirms_period(self, res, ai, client, clients, types, p) -> bool:
        """Sken alebo fotka: mesiac prečítala AI. Ráta sa len pri známom odosielateľovi, istom type a keď IČO neprotirečí."""
        if not (client and res.sender_known and not res.period_found and ai.get("doc_type_sure") and ai.get("period_sure")
                and res.doc_type_id and re.fullmatch(r"20\d{2}-(0[1-9]|1[0-2])", p)):
            return False
        if not (0 <= months_between(default_period(self.today), p) <= 3 or p == f"{self.today:%Y-%m}"):
            return False
        digits = lambda v: re.sub(r"\D", "", v or "")
        own, seen = digits(client.ico), {digits(ai.get("supplier_ico")), digits(ai.get("customer_ico"))} - {""}
        if own in seen:
            return True
        if any(digits(c.ico) in seen for c in clients if c.id != client.id):
            return False  # doklad patrí inému klientovi
        key = next((t.key for t in types if t.id == res.doc_type_id), "")
        return not (key in ("pf", "vf") and len(seen) == 2)  # faktúra medzi dvoma cudzími firmami

    # 2a) údaje z prijatých dokladov: suma a symbol z faktúry, pohyby z výpisu
    MAX_TRIES = 36  # výpadok AI sa skúša asi 6 hodín, nečitateľný doklad trikrát

    def read_data(self, o):
        rows = self.q("""select i.*, d.key as type_key, c.name as client_name from public.inbox i join public.doc_types d on d.id=i.doc_type_id
                         join public.clients c on c.id=i.client_id where i.office_id=%s and i.kind='doklad' and i.processed and i.data is null
                         and i.status in ('priradene','potvrdene') and d.key in ('pf','vf','pk','bv') and i.received_at > %s
                         order by i.data_tries, i.received_at limit 20""", (o["id"], self.now - timedelta(days=120)))
        for row in rows:
            try:
                data, final = self.read_statement(o, row) if row["type_key"] == "bv" else self.read_invoice(o, row)
            except Exception as e:
                log("čítanie dokladu:", err(e))
                data, final = None, False
            if data is None:
                tries = row["data_tries"] + (1 if self.ai_down else self.MAX_TRIES if final else self.MAX_TRIES // 3)
                self.q("update public.inbox set data_tries=%s where id=%s", (tries, row["id"]))
                if tries < self.MAX_TRIES:
                    continue
                data = {"vypis": {"precitany": False}} if row["type_key"] == "bv" else P.invoice_data("", None)
            self.q("update public.inbox set data=%s::jsonb where id=%s", (json.dumps(data, ensure_ascii=False), row["id"]))
            if row["type_key"] == "bv":
                self.q("select public.refresh_completeness(%s,%s)", (row["client_id"], row["period"]))
                if not data["vypis"]["precitany"]:
                    self.ask(o, f"Výpis klienta {row['client_name']} za {period_label(row['period'])} som nevedel prečítať, faktúry k platbám preto neviem skontrolovať. "
                                "Pomôže výpis v PDF z internetbankingu alebo export XML či CSV.",
                             [{"label": "Pozriem sa sám", "action": "open"}, {"label": "Beriem na vedomie", "action": "none"}],
                             inbox_id=row["id"], client_id=row["client_id"], kind="ine")

    def doc_file(self, row):
        a = self.q("select * from public.attachments where inbox_id=%s order by created_at limit 1", (row["id"],))
        return (a[0], self.storage.get(a[0]["storage_path"])) if a else (None, None)

    def may_ai(self, o, row, att) -> bool:
        return self.use_ai(o) and self.ai_may_read(o, row) and att["size"] <= 15 * 1024 * 1024

    def read_invoice(self, o, row):
        """Vráti (údaje, je_to_konečné)."""
        att, blob = self.doc_file(row)
        if not att:
            return None, True
        data = P.invoice_data(extract_text(blob, att["filename"]), None)
        if data["suma"] is not None:
            return data, True
        if not self.may_ai(o, row, att):
            return None, not self.ai_down
        types = [DocType(str(t["id"]), t["key"], t["label"], t["keywords"])
                 for t in self.q("select * from public.doc_types where office_id=%s order by position", (o["id"],))]
        ai = self.ai_call(self.ai.read_document, blob, att["mime"], att["filename"], types, self.handbook(o))
        return (P.invoice_data(extract_text(blob, att["filename"]), ai), True) if ai else (None, False)

    def read_statement(self, o, row):
        att, blob = self.doc_file(row)
        if not att:
            return None, True
        st = P.statement_from_file(blob, att["filename"], extract_text(blob, att["filename"], 60, 400_000))
        if (st is None or not st.verified) and self.may_ai(o, row, att):
            ai = self.ai_call(self.ai.read_statement, blob, att["mime"], att["filename"])
            got = P.statement_from_ai(ai) if ai else None
            st = got if got and (got.verified or st is None) else st
            if st is None:
                return None, False
        if st is None:
            return None, not self.ai_down
        with self.db.transaction():
            # platby, ktoré už poznáme z iného výpisu toho istého účtu (alebo z predošlého čítania), sa nezdvoja
            known = self.q("""select b.day, b.amount, b.vs from public.bank_payments b join public.inbox i on i.id=b.inbox_id where b.client_id=%s
                              and (%s = '' or coalesce(i.data->'vypis'->>'iban','') in ('', %s))""", (row["client_id"], st.iban, st.iban))
            new = P.subtract_known(st.payments, [(k["day"], k["amount"], k["vs"]) for k in known])
            for p in new:
                self.q("""insert into public.bank_payments(office_id, client_id, period, inbox_id, day, amount, currency, party, iban, vs, note, reason)
                          values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,'')""",
                       (o["id"], row["client_id"], row["period"], row["id"], p.day, p.amount, p.currency, p.party, p.iban, p.vs, p.note))
        self.new_statements.append(row)
        log(tag(o), f"výpis: {len(st.payments)} pohybov, {'overený' if st.verified else 'neoverený'}")
        return {"vypis": {"precitany": True, "overeny": st.verified, "od": st.start.isoformat() if st.start else None,
                          "do": st.end.isoformat() if st.end else None, "iban": st.iban, "pohyby": len(st.payments)}}, True

    # 2b) platby z výpisu a faktúry k nim
    def pair_payments(self, o):
        since = self.today - timedelta(days=200)
        for c in self.q("""select distinct c.id, c.name from public.clients c join public.bank_payments b on b.client_id=c.id
                           where c.office_id=%s and b.day > %s""", (o["id"], since)):
            self.pair_client(o, c, since)
        new, self.new_statements = self.new_statements, []
        for row in new:
            self.report_statement(o, row)
        n = self.q("select public.refresh_drafts(%s) as n", (o["id"],))[0]["n"]
        if n:
            log(tag(o), f"neodoslané urgencie zosúladené so stavom: {n}")

    def pair_client(self, o, c, since):
        rows = self.q("""select b.*, coalesce((i.data->'vypis'->>'overeny')::boolean, false) as verified from public.bank_payments b
                         join public.inbox i on i.id=b.inbox_id where b.client_id=%s and b.day > %s order by b.day, b.created_at, b.id""", (c["id"], since))
        taken = {r["doc_id"] for r in rows if r["decided_by"] == "clovek" and r["doc_id"]}
        docs = []
        for d in self.q("""select i.id, i.data, i.status, i.subject, t.key, (select filename from public.attachments a where a.inbox_id=i.id order by created_at limit 1) as filename
                           from public.inbox i join public.doc_types t on t.id=i.doc_type_id where i.client_id=%s and i.kind='doklad' and i.processed
                           and t.key in ('pf','vf','pk') and i.status in ('priradene','potvrdene','na_potvrdenie') and i.received_at > %s order by i.received_at""",
                        (c["id"], self.now - timedelta(days=400))):
            if d["id"] in taken:
                continue
            x = d["data"] or {}
            docs.append(P.Doc(str(d["id"]), d["key"], P.parse_amount(x.get("suma")), P.parse_day(x.get("datum")), x.get("cislo") or "", x.get("vs") or "",
                              x.get("dodavatel") or "", x.get("odberatel") or "", x.get("iban") or "", d["status"] != "na_potvrdenie", d["filename"] or d["subject"]))
        never = [r for r in rows if r["remember"] and r["status"] == "netreba"]
        # „faktúra chýba“ od kancelárie platí, kým faktúra naozaj nepríde
        open_ = [r for r in rows if r["decided_by"] == "robot" or r["status"] == "chyba"]
        res = P.match([P.Payment(r["amount"], r["day"], r["party"], r["iban"], r["vs"], r["note"], r["currency"]) for r in open_], docs, c["name"])
        touched = set()
        for r, m in zip(open_, res):
            if r["decided_by"] == "clovek" and m.status != "sparovane":
                continue
            if m.status in ("chyba", "na_kontrolu") and any((n["amount"] < 0) == (r["amount"] < 0) and (
                    (n["iban"] and n["iban"] == r["iban"]) or (n["party"] and norm(n["party"]) == norm(r["party"]))) for n in never):
                m = P.Match("netreba", None, "Podľa vášho rozhodnutia pri tomto príjemcovi.")
            if m.status == "chyba" and not r["verified"]:
                m = P.Match("na_kontrolu", None, "Vo výpise nesedia zostatky, overte si túto platbu.")
            if (r["status"], str(r["doc_id"]) if r["doc_id"] else None, r["reason"], r["decided_by"]) == (m.status, m.doc_id, m.reason, "robot"):
                continue
            self.q("update public.bank_payments set status=%s, doc_id=%s, reason=%s, decided_by='robot' where id=%s", (m.status, m.doc_id, m.reason, r["id"]))
            touched.add(r["period"])
        for p in touched:
            self.q("select public.refresh_completeness(%s,%s)", (c["id"], p))

    def report_statement(self, o, row):
        """Čo vyšlo z nového výpisu: do rozhovoru, a keď treba rozhodnutie, aj ako otázka."""
        n = {r["status"]: r["n"] for r in self.q("select status, count(*) as n from public.bank_payments where inbox_id=%s group by 1", (row["id"],))}
        if not n:
            return
        miss = [r["t"] for r in self.q("select public.app_payment_text(b) as t from public.bank_payments b where inbox_id=%s and status='chyba' order by day, id limit 6", (row["id"],))]
        head = f"{row['client_name']}, výpis za {period_label(row['period'])}: {platieb(sum(n.values()))}. " \
               f"Faktúru má {n.get('sparovane', 0)}, nepotrebuje ju {n.get('netreba', 0)}, chýba pri {n.get('chyba', 0)}, na vašu kontrolu {n.get('na_kontrolu', 0)}."
        more = n.get("chyba", 0) - len(miss)
        self.report(o, head + ("\nChýba faktúra k platbám:\n" + "\n".join("– " + t for t in miss) + (f"\n– a ďalšie ({more})" if more > 0 else "") if miss else ""))
        if n.get("na_kontrolu"):
            self.ask(o, f"{row['client_name']}: pri {n['na_kontrolu']} z {platieb(sum(n.values()), True)} na výpise za {period_label(row['period'])} si nie som istý, či k nim máme faktúru. Pozriete sa na ne?",
                     [{"label": "Otvoriť platby", "action": "payments", "client_id": str(row["client_id"]), "period": row["period"]},
                      {"label": "Beriem na vedomie", "action": "none"}], inbox_id=row["id"], client_id=row["client_id"], kind="ine")

    # 2c) pravidlá z príručky, ktoré posúvajú termín urgencie
    def apply_rules(self, o):
        if not self.use_ai(o):
            return
        rules = self.q("select * from public.handbook where office_id=%s and active and checked_at is null order by created_at limit 10", (o["id"],))
        if not rules:
            return
        clients = self.q("select id, name from public.clients where office_id=%s and active order by name", (o["id"],))
        types = [DocType(str(t["id"]), t["key"], t["label"], t["keywords"])
                 for t in self.q("select * from public.doc_types where office_id=%s order by position", (o["id"],))]
        for rule in rules:
            res = self.ai_call(self.ai.read_rule, rule["text"], [c["name"] for c in clients], types)
            if res is None and self.ai_down:
                return  # skúsi sa pri ďalšom behu
            self.q("update public.handbook set checked_at=now() where id=%s", (rule["id"],))
            day = int((res or {}).get("from_day") or 0)
            if not res or not res.get("timing") or not 1 <= day <= 31:
                continue
            wanted = {norm(n).strip() for n in res.get("clients") or []}
            who = [c for c in clients if res.get("all_clients") or norm(c["name"]).strip() in wanted]
            keys = set(res.get("doc_types") or [])
            tids = [t.id for t in types if not keys or t.key in keys]
            done = {}
            for c in who:
                rows = self.q("""update public.client_doc_types set remind_from_day=%s, remind_rule_id=%s
                                 where client_id=%s and doc_type_id = any(%s::uuid[]) returning doc_type_id""", (day, rule["id"], c["id"], tids))
                if rows:
                    got = {str(r["doc_type_id"]) for r in rows}
                    done[c["name"]] = ", ".join(t.label.lower() for t in types if t.id in got)
                    self.q("insert into public.events(office_id, client_id, kind, text, actor) values (%s,%s,'urgencia',%s,null)",
                           (o["id"], c["id"], f"Podľa príručky neurgovať pred {day}. dňom v mesiaci: {done[c['name']]}"))
            if done:
                self.report(o, f"Podľa pravidla „{rule['text']}“ som nastavil, že pred {day}. dňom v mesiaci neurgujem: "
                               + "; ".join(f"{n} ({d})" for n, d in done.items()) + ". Zmeníte to v úprave klienta.")
            else:
                self.report(o, f"Pravidlo „{rule['text']}“ posúva urgencie, ale nenašiel som k nemu klienta s takým podkladom. "
                               "Nastavte, prosím, „Neurgovať pred dňom“ v úprave klienta.")
            log(tag(o), f"pravidlo o urgenciách: deň {day}, klientov {len(done)}")

    # 3) urgencie
    def reminders(self, o):
        period = default_period(self.today)
        self.q("select public.ensure_period(%s,%s)", (o["id"], period))
        if o["reminder_mode"] == "vypnute":
            return
        if self.now.hour < int(o["send_hour"]) or o["last_reminder_run"] == self.today:
            return
        if self.today.weekday() >= 5:
            return
        n = sum(self.q("select public.prepare_reminders(%s,%s,false) as n", (o["id"], p))[0]["n"] for p in open_periods(self.today))
        self.q("update public.offices set last_reminder_run=%s where id=%s", (self.today, o["id"]))
        if n:
            log(tag(o), f"pripravené urgencie: {n}")

    def send_approved(self, o):
        rows = self.q("select r.*, c.name as client_name from public.reminders r join public.clients c on c.id=r.client_id "
                      "where r.office_id=%s and r.status='schvalena' order by r.approved_at limit %s", (o["id"], MAX_SEND_PER_RUN))
        if not rows:
            return
        mb = self.q("select m.*, s.password from public.mailbox m left join public.mailbox_secret s using (office_id) where m.office_id=%s", (o["id"],))
        if not mb or not mb[0]["password"] or not mb[0]["email"]:
            for r in rows:
                self.q("update public.reminders set status='chyba', error=%s where id=%s",
                       ("Schránka kancelárie nie je nastavená. Doplňte ju v Nastaveniach a urgenciu schváľte znova.", r["id"]))
            return
        mb = mb[0]
        try:
            smtp = self.smtp_connect(mb)
        except smtplib.SMTPAuthenticationError:
            err = "Prihlásenie na odosielanie zlyhalo: e-mail alebo heslo nie je správne. Pri Gmaile použite heslo aplikácie."
            for r in rows:
                self.q("update public.reminders set status='chyba', error=%s where id=%s", (err, r["id"]))
            return
        try:
            for r in rows:
                m = EmailMessage()
                m["From"] = formataddr((o["name"], mb["email"]))
                m["To"] = r["to_email"]
                m["Subject"] = r["subject"]
                m["Reply-To"] = mb["email"]
                m["Message-ID"] = make_msgid(domain=mb["email"].split("@")[-1])
                m.set_content(r["body"])
                try:
                    smtp.send_message(m)
                    self.q("update public.reminders set status='odoslana', sent_at=now(), error='' where id=%s", (r["id"],))
                    self.q("insert into public.events(office_id, client_id, period, kind, text, actor) values (%s,%s,%s,'urgencia',%s,null)",
                           (o["id"], r["client_id"], r["period"], f"Odoslaná {r['stage']}. pripomienka na {r['to_email']}"))
                    log(tag(o), f"odoslaná urgencia {str(r['id'])[:8]}")
                except Exception as e:
                    self.q("update public.reminders set status='chyba', error=%s where id=%s", (f"Odoslanie zlyhalo: {e}"[:300], r["id"]))
        finally:
            try:
                smtp.quit()
            except Exception:
                pass

    # 5) upozornenie správcovi
    def notify(self, o):
        if not o.get("notify_questions", True):
            return
        new = self.q("select * from public.questions where office_id=%s and status='otvorena' and notified_at is null order by created_at", (o["id"],))
        if not new:
            return
        recent = self.q("select 1 from public.questions where office_id=%s and notified_at > now() - interval '30 minutes' limit 1", (o["id"],))
        if recent:
            return
        mb = self.q("select m.*, s.password from public.mailbox m left join public.mailbox_secret s using (office_id) where m.office_id=%s", (o["id"],))
        if not mb or not mb[0]["password"] or not mb[0]["email"]:
            return
        mb = mb[0]
        to = (o.get("notify_email") or o.get("email") or mb["email"]).strip()
        total = self.q("select count(*) as n from public.questions where office_id=%s and status='otvorena'", (o["id"],))[0]["n"]
        m = EmailMessage()
        m["From"] = formataddr(("LessChase", mb["email"]))
        m["To"] = to
        m["Subject"] = f"LessChase: {total} {'otázka čaká' if total == 1 else 'otázky čakajú' if total < 5 else 'otázok čaká'} na vaše rozhodnutie"
        lines = [f"– {q['text']}" for q in new[:10]]
        m.set_content("Dobrý deň,\n\npri týchto veciach si nie som istý a potrebujem vaše rozhodnutie:\n\n" + "\n".join(lines) +
                      "\n\nOdpovedať môžete jedným kliknutím v aplikácii: https://lesschase.sk/app/#lesschase\n\nLessChase")
        try:
            smtp = self.smtp_connect(mb)
            try:
                smtp.send_message(m)
            finally:
                try:
                    smtp.quit()
                except Exception:
                    pass
        except Exception as e:
            log(tag(o), "upozornenie sa nepodarilo odoslať:", err(e))
            return
        self.q("update public.questions set notified_at=now() where id = any(%s)", ([q["id"] for q in new],))
        log(tag(o), f"upozornenie správcovi: {len(new)} otázok")

    @staticmethod
    def smtp_connect(mb):
        ctx = ssl.create_default_context()
        port = int(mb["smtp_port"])
        if port == 465:
            s = smtplib.SMTP_SSL(mb["smtp_host"], port, context=ctx, timeout=60)
        else:
            s = smtplib.SMTP(mb["smtp_host"], port, timeout=60)
            s.starttls(context=ctx)
        s.login(mb["username"] or mb["email"], mb["password"])
        return s


def main():
    url = os.environ.get("LESSCHASE_DB_URL") or "postgresql://%s:%s@%s:5432/postgres?sslmode=require" % (
        os.environ["LESSCHASE_DB_USER"], urllib.parse.quote(os.environ["LESSCHASE_DB_PASSWORD"].strip(), safe=""), os.environ["LESSCHASE_DB_HOST"])
    db = psycopg.connect(url, autocommit=True, prepare_threshold=None)
    db.execute("select set_config('request.jwt.claim.role','service_role',false)")
    if os.environ.get("LESSCHASE_LOCAL_STORAGE"):
        storage = LocalStorage(os.environ["LESSCHASE_LOCAL_STORAGE"])
    else:
        storage = SupabaseStorage(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SECRET_KEY"])
    ai = ailib.from_env()
    log("AI:", f"{ai.provider} / {ai.model}" if ai else "vypnutá (chýba kľúč)")
    Worker(db, storage, ai).run()
    log("hotovo")


if __name__ == "__main__":
    try:
        main()
    except Exception as e:  # výpis výnimky by šiel do verejného záznamu
        log("beh zlyhal:", err(e))
        sys.exit(1)
