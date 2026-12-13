"""LessChase – pracovník na pozadí (beží v GitHub Actions každých 10 minút).

1. Stiahne nové e-maily s prílohami zo schránky kancelárie (IMAP, len číta, nič nemaže ani neoznačí).
2. Rozpozná doklad: klient, typ podkladu, obdobie. Istý doklad odškrtne sám, ostatné dá na potvrdenie.
3. Raz denne pripraví urgencie, schválené urgencie odošle zo schránky kancelárie (SMTP).

Premenné prostredia:
  LESSCHASE_DB_URL         pripojenie k databáze (Supabase, session pooler)
  SUPABASE_URL             adresa projektu (na ukladanie súborov)
  SUPABASE_SECRET_KEY      tajný kľúč projektu (service role / sb_secret_…)
  ANTHROPIC_API_KEY        voliteľné, zapne čítanie dokladov cez AI
  LESSCHASE_AI_MODEL       voliteľné, predvolene claude-opus-5-5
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
from classify import Client, DocType, classify, default_period, find_icos, norm  # noqa: E402

TZ = ZoneInfo("Europe/Bratislava")
DOC_EXT = {".pdf", ".jpg", ".jpeg", ".png", ".heic", ".webp", ".tif", ".tiff", ".xlsx", ".xls", ".csv", ".xml",
           ".isdoc", ".docx", ".doc", ".zip", ".txt", ".ods", ".odt"}
MAX_FILE = 25 * 1024 * 1024
MAX_MESSAGES_PER_RUN = 60
MAX_SEND_PER_RUN = 30


def log(*a):
    print(datetime.now(TZ).strftime("%H:%M:%S"), *a, flush=True)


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
def extract_text(data: bytes, filename: str) -> str:
    ext = os.path.splitext(filename.lower())[1]
    try:
        if ext == ".pdf":
            from pypdf import PdfReader
            rd = PdfReader(io.BytesIO(data))
            return "\n".join((p.extract_text() or "") for p in rd.pages[:4])[:12000]
        if ext in (".xml", ".isdoc", ".csv", ".txt"):
            for enc in ("utf-8", "cp1250", "latin-1"):
                try:
                    return data.decode(enc)[:12000]
                except UnicodeDecodeError:
                    continue
    except Exception as e:  # poškodený súbor nemá zastaviť spracovanie
        log("text:", filename, e)
    return ""


# ---------- AI ----------
AI_SCHEMA = {
    "type": "object",
    "properties": {
        "doc_type": {"type": "string", "description": "kľúč typu podkladu zo zoznamu, alebo 'iny'"},
        "doc_type_sure": {"type": "boolean"},
        "summary": {"type": "string"},
        "supplier_name": {"type": "string"},
        "supplier_ico": {"type": "string"},
        "customer_name": {"type": "string"},
        "customer_ico": {"type": "string"},
        "number": {"type": "string"},
        "issue_date": {"type": "string"},
        "delivery_date": {"type": "string"},
        "due_date": {"type": "string"},
        "total": {"type": "string"},
        "vat": {"type": "string"},
        "period": {"type": "string", "description": "YYYY-MM, za ktorý mesiac doklad je"},
    },
    "required": ["doc_type", "doc_type_sure", "summary", "supplier_name", "supplier_ico", "customer_name",
                 "customer_ico", "number", "issue_date", "delivery_date", "due_date", "total", "vat", "period"],
    "additionalProperties": False,
}


class AI:
    def __init__(self, key: str, model: str):
        import anthropic
        self.client = anthropic.Anthropic(api_key=key)
        self.model = model

    def read(self, data: bytes, mime: str, filename: str, types: list[DocType]) -> dict | None:
        if mime == "application/pdf" or filename.lower().endswith(".pdf"):
            block = {"type": "document", "source": {"type": "base64", "media_type": "application/pdf",
                                                    "data": base64.b64encode(data).decode()}}
        elif mime in ("image/jpeg", "image/png", "image/webp", "image/gif"):
            block = {"type": "image", "source": {"type": "base64", "media_type": mime,
                                                 "data": base64.b64encode(data).decode()}}
        else:
            return None
        kinds = ", ".join(f"{t.key} = {t.label}" for t in types)
        prompt = (
            "Si asistent slovenskej účtovnej kancelárie. Prečítaj priložený doklad a vyplň údaje. "
            f"Typ podkladu vyber z: {kinds}; ak nesedí žiadny, napíš 'iny'. "
            "IČO píš bez medzier (8 číslic). Dátumy ako D. M. RRRR. Sumy s menou, napr. 1 284,60 €. "
            "Obdobie je mesiac, za ktorý doklad patrí do účtovníctva (pri faktúre dátum dodania, pri výpise obdobie výpisu). "
            "Čo na doklade nie je, nechaj prázdne. summary = jedna krátka veta po slovensky."
        )
        resp = self.client.beta.messages.create(
            model=self.model, max_tokens=4000,
            betas=["server-side-fallback-2026-07-01"], fallbacks="default",
            messages=[{"role": "user", "content": [block, {"type": "text", "text": prompt}]}],
            output_config={"effort": "low", "format": {"type": "json_schema", "schema": AI_SCHEMA}},
        )
        if resp.stop_reason == "refusal":
            return None
        text = next((b.text for b in resp.content if b.type == "text"), "")
        return json.loads(text) if text else None


# ---------- pomocné ----------
def safe_name(name: str) -> str:
    base = norm(name)
    base = re.sub(r"[^a-z0-9._-]+", "-", base).strip("-")
    return base[:80] or "subor"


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


IMAP_ERR = ("Prihlásenie do schránky zlyhalo: e-mail alebo heslo nie je správne. Pri Gmaile zadajte heslo "
            "aplikácie (16 znakov), nie bežné heslo, a v Gmaile musí byť zapnutý prístup IMAP.")


# ---------- hlavná práca ----------
class Worker:
    def __init__(self, db, storage, ai: AI | None, today: date | None = None, now: datetime | None = None):
        self.db = db
        self.storage = storage
        self.ai = ai
        self.now = now or datetime.now(TZ)
        self.today = today or self.now.date()

    def q(self, sql, args=None):
        with self.db.cursor(row_factory=dict_row) as cur:
            cur.execute(sql, args or ())
            return cur.fetchall() if cur.description else []

    def run(self):
        self.q("update public.offices set ai_available = %s where ai_available is distinct from %s", (bool(self.ai), bool(self.ai)))
        for o in self.q("select * from public.offices order by created_at"):
            for step in (self.fetch_mail, self.classify_pending, self.reminders, self.send_approved):
                try:
                    step(o)
                except Exception as e:
                    log(f"{step.__name__} [{o['name']}]:", repr(e))
                    traceback.print_exc()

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
            typ, data = imap.select(f'"{mb["imap_folder"]}"', readonly=True)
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
                log(f"[{o['name']}] nové doklady zo schránky: {new}")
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
        if not atts:
            return 0
        mid = str(msg.get("Message-ID", "")).strip() or f"uid-{uuid.uuid4()}"
        if self.q("select 1 from public.inbox where office_id=%s and message_id=%s", (o["id"], mid)):
            return 0
        try:
            received = parsedate_to_datetime(str(msg.get("Date")))
        except Exception:
            received = datetime.now(timezone.utc)
        inbox_id = str(uuid.uuid4())
        self.q("""insert into public.inbox(id, office_id, source, message_id, from_email, from_name, subject, excerpt, received_at, status, processed)
                  values (%s,%s,'email',%s,%s,%s,%s,%s,%s,'na_potvrdenie',false)""",
               (inbox_id, o["id"], mid, from_email, from_name[:200], str(msg.get("Subject", ""))[:300], body_excerpt(msg), received))
        for i, (fn, mime, data) in enumerate(atts):
            path = f"{o['id']}/email/{inbox_id}/{i + 1}-{safe_name(fn)}"
            self.storage.put(path, data, mime)
            self.q("insert into public.attachments(office_id, inbox_id, filename, mime, size, storage_path) values (%s,%s,%s,%s,%s,%s)",
                   (o["id"], inbox_id, fn[:200], mime[:100], len(data), path))
        return 1

    # 2) rozpoznanie
    def classify_pending(self, o):
        rows = self.q("select * from public.inbox where office_id=%s and not processed order by received_at limit 40", (o["id"],))
        if not rows:
            return
        clients = [Client(str(c["id"]), c["name"], c["ico"], c["email"], c["sender_emails"])
                   for c in self.q("select * from public.clients where office_id=%s and active", (o["id"],))]
        types = [DocType(str(t["id"]), t["key"], t["label"], t["keywords"])
                 for t in self.q("select * from public.doc_types where office_id=%s order by position", (o["id"],))]
        own_ico = re.sub(r"\s", "", o["ico"] or "")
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
                        log("súbor:", e)
            res = classify(from_email=row["from_email"], subject=row["subject"], filename=" ".join(names), text=text,
                           clients=clients, types=types, today=self.today, own_ico=own_ico,
                           known_client_id=str(row["client_id"]) if row["client_id"] else None)
            fields = []
            if self.ai and o["ai_enabled"] and first is not None and first["size"] <= 15 * 1024 * 1024:
                try:
                    ai = self.ai.read(self.storage.get(first["storage_path"]), first["mime"], first["filename"], types)
                except Exception as e:
                    log("AI:", repr(e))
                    ai = None
                if ai:
                    fields = self.merge_ai(res, ai, clients, types, own_ico)
            if not fields:
                icos = find_icos(text)
                if icos:
                    fields.append({"label": "IČO na doklade", "value": ", ".join(icos[:3])})
            tname = next((t.label for t in types if t.id == res.doc_type_id), "")
            cname = next((c.name for c in clients if c.id == res.client_id), "")
            auto = res.client_id and res.doc_type_id and res.confidence >= int(o["auto_threshold"])
            status = "priradene" if auto else ("na_potvrdenie" if res.client_id else "neznamy")
            if not res.client_id:
                res.reasons.append("Odosielateľa ani IČO nepoznám. Priraďte klienta, nabudúce to LessChase urobí sám.")
            self.q("""update public.inbox set client_id=%s, doc_type_id=%s, period=%s, confidence=%s, reason=%s, fields=%s::jsonb,
                      status=%s, processed=true where id=%s""",
                   (res.client_id, res.doc_type_id, res.period, res.confidence, " ".join(res.reasons), json.dumps(fields, ensure_ascii=False),
                    status, row["id"]))
            if auto:
                self.q("""insert into public.requirements(office_id, client_id, doc_type_id, period, status, received_at)
                          values (%s,%s,%s,%s,'prijate',now())
                          on conflict (client_id, period, doc_type_id) do update set status='prijate',
                            received_at=coalesce(public.requirements.received_at, now()), return_reason=''""",
                       (o["id"], res.client_id, res.doc_type_id, res.period))
                self.q("insert into public.events(office_id, client_id, period, kind, text, actor) values (%s,%s,%s,'doklad',%s,null)",
                       (o["id"], res.client_id, res.period, f"{tname} prijaté automaticky: {row['subject'] or 'doklad'}" +
                        (f" ({row['from_email']})" if row["from_email"] else "")))
            log(f"[{o['name']}] {row['subject'][:40]!r} → {cname or '?'} / {tname or '?'} / {res.period} ({res.confidence} %, {status})")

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
        p = (ai.get("period") or "").strip()
        if re.fullmatch(r"20\d{2}-(0[1-9]|1[0-2])", p) and p != res.period:
            res.period = p
        res.confidence = min(res.confidence, 99)
        labels = [("Typ dokladu", t.label if t else ai.get("doc_type")), ("Dodávateľ", ai.get("supplier_name")),
                  ("IČO dodávateľa", ai.get("supplier_ico")), ("Odberateľ", ai.get("customer_name")),
                  ("IČO odberateľa", ai.get("customer_ico")), ("Číslo dokladu", ai.get("number")),
                  ("Dátum vystavenia", ai.get("issue_date")), ("Dátum dodania", ai.get("delivery_date")),
                  ("Splatnosť", ai.get("due_date")), ("Suma spolu", ai.get("total")), ("DPH", ai.get("vat"))]
        return [{"label": a, "value": str(b)} for a, b in labels if b]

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
        n = self.q("select public.prepare_reminders(%s,%s,false) as n", (o["id"], period))[0]["n"]
        self.q("update public.offices set last_reminder_run=%s where id=%s", (self.today, o["id"]))
        if n:
            log(f"[{o['name']}] pripravené urgencie: {n}")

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
                    log(f"[{o['name']}] odoslané: {r['client_name']}")
                except Exception as e:
                    self.q("update public.reminders set status='chyba', error=%s where id=%s", (f"Odoslanie zlyhalo: {e}"[:300], r["id"]))
        finally:
            try:
                smtp.quit()
            except Exception:
                pass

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
    key = os.environ.get("ANTHROPIC_API_KEY", "").strip()
    ai = AI(key, os.environ.get("LESSCHASE_AI_MODEL", "claude-opus-5-5")) if key else None
    Worker(db, storage, ai).run()
    log("hotovo")


if __name__ == "__main__":
    main()
