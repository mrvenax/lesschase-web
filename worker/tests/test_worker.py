"""Testy pracovníka proti lokálnej databáze PostgreSQL s napodobnenou schránkou a SMTP.

Spustenie: LESSCHASE_TEST_PG=postgresql://postgres:pg@localhost/postgres pytest worker/tests
"""
import io
import os
import sys
import uuid
from datetime import date, datetime
from email.message import EmailMessage

import psycopg
import pytest

HERE = os.path.dirname(__file__)
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "worker"))
import lesschase_worker as W  # noqa: E402
from classify import classify, default_period, find_icos, find_periods, open_periods  # noqa: E402

PG = os.environ.get("LESSCHASE_TEST_PG", "postgresql://postgres:pg@localhost/postgres")
TZ = W.TZ


def pdf_bytes(lines):
    from reportlab.pdfgen import canvas
    buf = io.BytesIO()
    c = canvas.Canvas(buf)
    y = 800
    for line in lines:
        c.drawString(40, y, line)
        y -= 18
    c.save()
    return buf.getvalue()


def mail(frm, subject, att_name, att_bytes, mime="application/pdf", to="kancelaria@test.sk"):
    m = EmailMessage()
    m["From"] = frm
    m["To"] = to
    m["Subject"] = subject
    m["Message-ID"] = f"<{uuid.uuid4()}@test>"
    m["Date"] = "Mon, 07 Dec 2026 10:00:00 +0100"
    m.set_content("Dobrý deň, posielam podklady.")
    maintype, subtype = mime.split("/")
    m.add_attachment(att_bytes, maintype=maintype, subtype=subtype, filename=att_name)
    return m.as_bytes()


class FakeIMAP:
    messages: list[bytes] = []
    password = "heslo"

    def __init__(self, host, port, timeout=None):
        pass

    def login(self, user, pw):
        if pw != self.password:
            raise W.imaplib.IMAP4.error("AUTHENTICATIONFAILED")

    def select(self, folder, readonly=False):
        return "OK", [str(len(self.messages)).encode()]

    def response(self, name):
        return name, [b"7"]

    def uid(self, cmd, *args):
        if cmd == "search":
            if args[1] == "UID":
                start = int(args[2].split(":")[0])
                ids = [str(i + 1) for i in range(len(self.messages)) if i + 1 >= start]
            else:
                ids = [str(i + 1) for i in range(len(self.messages))]
            return "OK", [" ".join(ids).encode()]
        if cmd == "fetch":
            i = int(args[0]) - 1
            return "OK", [(b"1 (BODY[] {1}", self.messages[i]), b")"]
        raise AssertionError(cmd)

    def logout(self):
        pass


class FakeSMTP:
    sent = []

    def __init__(self, *a, **k):
        pass

    def login(self, u, p):
        pass

    def starttls(self, context=None):
        pass

    def send_message(self, m):
        FakeSMTP.sent.append(m)

    def quit(self):
        pass


@pytest.fixture()
def env(tmp_path, monkeypatch):
    dbname = "lct_" + uuid.uuid4().hex[:8]
    with psycopg.connect(PG, autocommit=True) as admin:
        admin.execute(f"create database {dbname}")
    url = PG.rsplit("/", 1)[0] + "/" + dbname
    db = psycopg.connect(url, autocommit=True)
    for f in ("tests/sql/stub.sql", "supabase/migrations/20261213000000_lesschase.sql", "supabase/migrations/20261217000000_lesschase2.sql",
              "supabase/migrations/20261229000000_urgencie.sql", "supabase/migrations/20261229120000_neurgovat_pred.sql",
              "supabase/migrations/20261229210000_prinos.sql", "supabase/migrations/20261229220000_mazanie_a_prava.sql",
              "supabase/migrations/20261229230000_platby.sql", "supabase/migrations/20261230000000_prinos_platby.sql"):
        db.execute(open(os.path.join(ROOT, f), encoding="utf-8").read())
    db.execute("grant select, insert, update, delete on all tables in schema public to service_role")
    uid = "00000000-0000-0000-0000-00000000000a"
    db.execute("insert into auth.users values (%s,'eva@test.sk')", (uid,))
    db.execute("select set_config('request.jwt.claim.sub', %s, false)", (uid,))
    office = db.execute("select public.create_office('Účtovníctvo Test s.r.o.','Eva Testová')").fetchone()[0]
    db.execute("update offices set ico='11111111', reminder_mode='automaticky' where id=%s", (office,))
    db.execute("select set_config('request.jwt.claim.role','service_role',false)")
    types = {k: v for k, v in db.execute("select key, id from doc_types where office_id=%s", (office,)).fetchall()}

    def add_client(name, ico, mail_, req=("pf", "vf", "bv")):
        cid = db.execute("insert into clients(office_id,name,ico,email) values (%s,%s,%s,%s) returning id",
                         (office, name, ico, mail_)).fetchone()[0]
        for k in req:
            db.execute("insert into client_doc_types values (%s,%s,%s)", (cid, types[k], office))
        return cid

    novak = add_client("Novák Stavby s.r.o.", "36811274", "uctovnictvo@novakstavby.sk")
    kvety = add_client("Kvetinárstvo Margaréta", "45903118", "margareta.kvety@gmail.com", ("pf", "bv", "pk"))
    db.execute("update mailbox set enabled=true, email='kancelaria@test.sk', username='kancelaria@test.sk' where office_id=%s", (office,))
    db.execute("insert into mailbox_secret values (%s,'heslo')", (office,))
    monkeypatch.setattr(W.imaplib, "IMAP4_SSL", FakeIMAP)
    monkeypatch.setattr(W.smtplib, "SMTP_SSL", FakeSMTP)
    FakeSMTP.sent = []
    storage = W.LocalStorage(str(tmp_path))
    yield dict(db=db, office=office, types=types, novak=novak, kvety=kvety, storage=storage)
    db.close()
    with psycopg.connect(PG, autocommit=True) as admin:
        admin.execute(f"drop database {dbname} with (force)")


def run(env, now, ai=None):
    W.Worker(env["db"], env["storage"], ai, today=now.date(), now=now).run()


def test_helpers():
    assert find_icos("IČO: 36 811 274, DIČ 2020202020") == ["36811274"]
    assert "2026-11" in find_periods("Dátum dodania: 24.11.2026")
    assert "2026-11" in find_periods("Výpis za november 2026")
    assert default_period(date(2026, 12, 10)) == "2026-11"
    assert default_period(date(2026, 1, 5)) == "2025-12"
    assert default_period(date(2026, 12, 28)) == "2026-12"


def test_mail_intake_classify_and_reminders(env):
    db = env["db"]
    invoice = pdf_bytes(["FAKTURA c. 2026001187", "Dodavatel: AutoDiely Centrum s.r.o. ICO 47125836",
                         "Odberatel: Novak Stavby s.r.o. ICO 36 811 274", "Datum dodania: 24.11.2026", "Spolu: 1 284,60 EUR"])
    vypis = pdf_bytes(["Vypis z uctu", "Obdobie 1.11.2026 - 30.11.2026", "Konecny zostatok 18 402,16"])
    issued = pdf_bytes(["FAKTURA 2026110", "Dodavatel: Novak Stavby s.r.o. ICO 36811274", "Odberatel: Mesto ICO 00305081",
                        "Datum dodania 20.11.2026"])
    receipt_photo = b"\xff\xd8" + os.urandom(40_000)
    FakeIMAP.messages = [
        mail("Peter Novák <uctovnictvo@novakstavby.sk>", "FA dodávatelia 11/2026", "FA_2026_1187.pdf", invoice),
        mail("uctovnictvo@novakstavby.sk", "Výpis november", "vypis_2026_11.pdf", vypis),
        mail("uctovnictvo@novakstavby.sk", "Vydané", "vydane_2026110.pdf", issued),
        mail("Neznámy <niekto@firma.sk>", "Doklad", "scan.jpg", receipt_photo, "image/jpeg"),
        mail("newsletter@obchod.sk", "Akcia", "letak.txt", b"x" * 10, "text/plain"),
        mail("kancelaria@test.sk", "Moja vlastna", "a.pdf", invoice),
    ]
    now = datetime(2026, 12, 7, 7, 30, tzinfo=TZ)  # pred hodinou odosielania
    run(env, now)
    rows = db.execute("select subject, status, period, confidence, d.key from inbox i left join doc_types d on d.id=i.doc_type_id order by received_at, subject").fetchall()
    st = {r[0]: r for r in rows}
    assert st["FA dodávatelia 11/2026"][1] == "priradene" and st["FA dodávatelia 11/2026"][4] == "pf"
    assert st["FA dodávatelia 11/2026"][2] == "2026-11"
    assert st["Výpis november"][1] == "priradene" and st["Výpis november"][4] == "bv"
    assert st["Vydané"][4] == "vf"
    assert st["Doklad"][1] == "neznamy"
    assert "Moja vlastna" not in st  # vlastná správa sa ignoruje
    assert len(rows) == 5  # newsletter bez dokladu sa nezapíše, txt áno (je to príloha)
    # druhé spustenie nič nezdvojí
    run(env, now)
    assert db.execute("select count(*) from inbox").fetchone()[0] == 5
    req = dict(db.execute("select d.key, r.status from requirements r join doc_types d on d.id=r.doc_type_id where r.client_id=%s and period='2026-11'",
                          (env["novak"],)).fetchall())
    # výpis bez čitateľných pohybov: či sú faktúry všetky, zatiaľ nevieme
    assert req == {"pf": "ciastocne", "vf": "ciastocne", "bv": "prijate"}
    assert db.execute("select count(*) from attachments").fetchone()[0] == 5
    # urgencie: termín 15. 12., urgovanie od 10. 12., automatický režim → odošle sa
    run(env, datetime(2026, 12, 10, 8, 5, tzinfo=TZ))
    sent = db.execute("select c.name, r.status, r.body from reminders r join clients c on c.id=r.client_id").fetchall()
    assert [s[0] for s in sent] == ["Kvetinárstvo Margaréta"]
    assert sent[0][1] == "odoslana"
    assert "prijaté faktúry" in sent[0][2] and "15. 12. 2026" in sent[0][2]
    to_clients = [m for m in FakeSMTP.sent if not m["Subject"].startswith("LessChase:")]
    assert len(to_clients) == 1 and to_clients[0]["To"] == "margareta.kvety@gmail.com"
    # v ten istý deň druhá urgencia nevznikne
    run(env, datetime(2026, 12, 10, 9, 0, tzinfo=TZ))
    assert db.execute("select count(*) from reminders").fetchone()[0] == 1
    events = [r[0] for r in db.execute("select text from events order by id").fetchall()]
    assert any("prijaté automaticky" in e for e in events) and any("Odoslaná 1. pripomienka" in e for e in events)


def test_wrong_password_sets_error(env):
    db = env["db"]
    db.execute("update mailbox_secret set password='zle'")
    FakeIMAP.messages = []
    run(env, datetime(2026, 12, 7, 7, 0, tzinfo=TZ))
    err = db.execute("select last_error from mailbox").fetchone()[0]
    assert "heslo" in err


def test_upload_link_item_gets_classified(env):
    db = env["db"]
    data = pdf_bytes(["Pokladnicny doklad e-kasa", "Datum 29.11.2026", "Suma 86,40"])
    tok = db.execute("select upload_token from clients where id=%s", (env["kvety"],)).fetchone()[0]
    path = f"{env['office']}/odkaz/{tok}/blok.pdf"
    env["storage"].put(path, data, "application/pdf")
    db.execute("select public.public_upload_register(%s,%s,'blok.pdf','application/pdf',%s)", (tok, path, len(data)))
    run(env, datetime(2026, 12, 7, 7, 0, tzinfo=TZ))
    r = db.execute("select status, d.key, period from inbox i join doc_types d on d.id=i.doc_type_id").fetchone()
    assert r == ("priradene", "pk", "2026-11")


def text_mail(frm, subject, body, reply=True):
    m = EmailMessage()
    m["From"] = frm
    m["To"] = "kancelaria@test.sk"
    m["Subject"] = subject
    m["Message-ID"] = f"<{uuid.uuid4()}@test>"
    m["Date"] = "Wed, 09 Dec 2026 10:00:00 +0100"
    m.set_content(body + ("\n\nDňa 8. 12. 2026 Kancelária napísal(a):\n> Dobrý deň, chýba nám výpis" if reply else ""))
    return m.as_bytes()


class FakeAI:
    provider, model = "fake", "fake"

    def __init__(self, doc=None, msg=None, down=False):
        self.doc, self.msg, self.down, self.calls = doc, msg or {}, down, []

    def read_document(self, data, mime, filename, types, handbook=()):
        self.calls.append(("doc", filename, list(handbook)))
        if self.down:
            raise W.ailib.AIUnavailable("429")
        return self.doc

    def read_statement(self, data, mime, filename):
        if self.down:
            raise W.ailib.AIUnavailable("429")
        return None

    def read_rule(self, rule, clients, types):
        if self.down:
            raise W.ailib.AIUnavailable("429")
        return (getattr(self, "rules", None) or {}).get(rule) or {"timing": False, "from_day": 0, "all_clients": False, "clients": [], "doc_types": []}

    def read_message(self, text, subject, client_name, missing, types, today, handbook=()):
        self.calls.append(("msg", text, missing))
        for k, v in self.msg.items():
            if k in text:
                return v
        return None


def msg_res(intent, promised="", not_needed=(), needs=False, q="", summary="Klient odpísal."):
    return {"intent": intent, "promised_date": promised, "not_needed": list(not_needed), "summary": summary,
            "needs_office": needs, "question_for_office": q}


def test_client_replies_are_understood_and_acted_on(env):
    # databázové funkcie počítajú s dnešným dátumom servera, preto test beží „dnes“
    from datetime import time as dtime
    db = env["db"]
    today = date.today()
    promised = today + __import__("datetime").timedelta(days=3)
    period = default_period(today)
    db.execute("update offices set reminder_start_days=28 where id=%s", (env["office"],))
    ai = FakeAI(msg={
        "v piatok": msg_res("slubuje_poslat", promised.isoformat(), summary="Výpis pošle v piatok."),
        "nemám": msg_res("netreba", not_needed=["pk"], summary="Tento mesiac nemal pokladničné doklady."),
        "faktúru za služby": msg_res("otazka", needs=True, q="Má poslať aj zálohovú faktúru?", summary="Pýta sa na zálohovú faktúru."),
    })
    FakeIMAP.messages = [
        text_mail("uctovnictvo@novakstavby.sk", "Re: Podklady", "Dobrý deň, výpis pošlem v piatok."),
        text_mail("margareta.kvety@gmail.com", "Re: Podklady", "Pokladňu tento mesiac nemám, nič som nepredávala v hotovosti."),
        text_mail("margareta.kvety@gmail.com", "otázka", "Mám poslať aj zálohovú faktúru za služby?", reply=False),
        text_mail("niekto@cudzi.sk", "Ponuka", "Kúpte si náš produkt."),
    ]
    db.execute("select public.ensure_period(%s,%s)", (env["office"], period))
    run(env, datetime.combine(today, dtime(9, 0), tzinfo=TZ), ai)
    # cudzí odosielateľ bez prílohy sa vôbec nezapíše
    assert db.execute("select count(*) from inbox").fetchone()[0] == 3
    assert db.execute("select count(*) from inbox where processed").fetchone()[0] == 3
    assert db.execute("select count(*) from inbox where kind='sprava' and status='ignorovane'").fetchone()[0] == 3
    # citovaná pôvodná správa sa AI neposiela
    assert all("chýba nám výpis" not in c[1] for c in ai.calls)
    paused = db.execute("select reminders_paused_until from clients where id=%s", (env["novak"],)).fetchone()[0]
    assert paused == promised
    pk = db.execute("select r.status from requirements r join doc_types d on d.id=r.doc_type_id where client_id=%s and d.key='pk' and period=%s",
                    (env["kvety"], period)).fetchone()[0]
    assert pk == "netreba"
    qs = db.execute("select kind, text from questions").fetchall()
    assert len(qs) == 1 and qs[0][0] == "sprava" and "zálohovú" in qs[0][1]
    chat = [r[0] for r in db.execute("select content from chat_messages order by created_at").fetchall()]
    assert any(f"pozastavil do {promised.day}. {promised.month}." in c for c in chat)
    # pozastavený klient nedostane urgenciu, druhý áno
    names = [r[0] for r in db.execute("select c.name from reminders r join clients c on c.id=r.client_id").fetchall()]
    assert names == ["Kvetinárstvo Margaréta"]
    body = db.execute("select body from reminders").fetchone()[0]
    assert "pokladničné" not in body  # netreba sa už neurguje
    # upozornenie správcovi odišlo e-mailom
    subjects = [m["Subject"] for m in FakeSMTP.sent]
    assert any(s.startswith("LessChase: 1 otázka") for s in subjects)
    assert db.execute("select count(*) from questions where notified_at is null").fetchone()[0] == 0


def test_uncertain_document_becomes_question_and_answer_teaches(env):
    db = env["db"]
    photo = b"\xff\xd8" + os.urandom(40_000)
    doc = {"doc_type": "pf", "doc_type_sure": False, "summary": "Faktúra za materiál.", "supplier_name": "", "supplier_ico": "",
           "customer_name": "", "customer_ico": "", "number": "", "issue_date": "", "delivery_date": "", "due_date": "",
           "total": "", "vat": "", "period": "2026-11"}
    ai = FakeAI(doc=doc)
    db.execute("insert into handbook(office_id, text) values (%s, 'Fotky bločkov od Novák Stavby sú vždy prijaté faktúry.')", (env["office"],))
    FakeIMAP.messages = [mail("uctovnictvo@novakstavby.sk", "foto", "IMG_2041.jpg", photo, "image/jpeg"),
                         mail("Neznámy <x@firma.sk>", "Doklad", "scan.jpg", photo, "image/jpeg")]
    run(env, datetime(2026, 12, 7, 7, 0, tzinfo=TZ), ai)
    assert ai.calls[0][2] == ["Fotky bločkov od Novák Stavby sú vždy prijaté faktúry."]  # príručka ide do AI
    qs = db.execute("select id, text, options from questions order by created_at").fetchall()
    assert len(qs) == 2
    q1 = next(q for q in qs if "Mám ho tak zaradiť" in q[1])
    assert q1[2][0]["action"] == "confirm"
    q2 = next(q for q in qs if "Neviem, ktorému klientovi" in q[1])
    # správca odpovie áno → doklad sa zaradí a podklad odškrtne
    uid = "00000000-0000-0000-0000-00000000000a"
    db.execute("select set_config('request.jwt.claim.sub', %s, false)", (uid,))
    db.execute("select set_config('request.jwt.claim.role','authenticated',false)")
    db.execute("set role authenticated")
    assert db.execute("select public.answer_question(%s, 0, 'Doklady od Nováka zaraďuj bez pýtania.')", (q1[0],)).fetchone()[0] == "confirm"
    db.execute("select public.answer_question(%s, 1)", (q2[0],))
    db.execute("reset role")
    st = db.execute("select r.status from requirements r join doc_types d on d.id=r.doc_type_id where client_id=%s and d.key='pf' and period='2026-11'",
                    (env["novak"],)).fetchone()[0]
    assert st == "ciastocne"  # jedna faktúra ešte nie sú všetky
    assert db.execute("select count(*) from questions where status='otvorena'").fetchone()[0] == 0
    assert db.execute("select status from inbox where subject='Doklad'").fetchone()[0] == "ignorovane"
    assert db.execute("select count(*) from handbook where source='odpoved'").fetchone()[0] == 1
    # otázka sa zatvorí aj vtedy, keď správca doklad vybaví priamo v Doručených
    FakeIMAP.messages.append(mail("Iný <y@firma.sk>", "Doklad 2", "scan2.jpg", photo, "image/jpeg"))
    run(env, datetime(2026, 12, 7, 7, 20, tzinfo=TZ), ai)
    ib = db.execute("select id from inbox where subject='Doklad 2'").fetchone()[0]
    db.execute("update inbox set status='ignorovane' where id=%s", (ib,))
    assert db.execute("select status from questions where inbox_id=%s", (ib,)).fetchone()[0] == "zodpovedana"


def test_ai_rate_limit_falls_back_to_rules(env):
    db = env["db"]
    vypis = pdf_bytes(["Vypis z uctu", "Obdobie 1.11.2026 - 30.11.2026"])
    ai = FakeAI(down=True)
    FakeIMAP.messages = [mail("uctovnictvo@novakstavby.sk", "Výpis november", "vypis_2026_11.pdf", vypis),
                         mail("uctovnictvo@novakstavby.sk", "Výpis 2", "vypis_2026_11b.pdf", vypis)]
    run(env, datetime(2026, 12, 7, 7, 0, tzinfo=TZ), ai)
    assert len(ai.calls) == 1  # po limite už AI nevolá
    assert db.execute("select count(*) from inbox where status='priradene'").fetchone()[0] == 2


def test_gemini_request_shape(monkeypatch):
    import ai as A

    class R:
        status_code = 200

        def json(self):
            return {"candidates": [{"content": {"parts": [{"text": '{"intent":"ine","promised_date":"","not_needed":[],'
                                                                   '"summary":"x","needs_office":false,"question_for_office":""}'}]}}]}

    class Sess:
        def post(self, url, json=None, timeout=None, headers=None):
            Sess.seen = (url, json, headers)
            return R()

    g = A.GeminiAI("KEY", session=Sess(), pause=0)
    from classify import DocType
    out = g.read_message("Ahoj", "Re", "Novák", ["Bankový výpis"], [DocType("1", "bv", "Bankový výpis", "")], date(2026, 12, 9), ["pravidlo"])
    assert out["intent"] == "ine"
    url, body, headers = Sess.seen
    assert url.endswith("/models/gemini-3.5-flash-lite:generateContent") and headers["x-goog-api-key"] == "KEY"
    schema = body["generationConfig"]["responseSchema"]
    assert schema["type"] == "OBJECT" and "additionalProperties" not in schema
    assert "pravidlo" in body["contents"][0]["parts"][0]["text"] and "streda" in body["contents"][0]["parts"][0]["text"]
    assert A.from_env({"GEMINI_API_KEY": "k"}).provider == "gemini"
    assert A.from_env({}) is None


def test_free_gemini_reads_only_known_clients(env, monkeypatch):
    monkeypatch.delenv("LESSCHASE_AI_PAID", raising=False)
    photo = b"\xff\xd8" + os.urandom(40_000)
    FakeIMAP.messages = [mail("Neznámy <x@firma.sk>", "Doklad", "cudzie.jpg", photo, "image/jpeg"),
                         mail("uctovnictvo@novakstavby.sk", "foto", "klient.jpg", photo, "image/jpeg")]
    ai = FakeAI()
    ai.provider = "gemini"
    run(env, datetime(2026, 12, 7, 7, 0, tzinfo=TZ), ai)
    assert [c[1] for c in ai.calls] == ["klient.jpg"]
    assert env["db"].execute("select count(*) from inbox where processed").fetchone()[0] == 2


def test_gemini_retries_short_outage(monkeypatch):
    import ai as A

    class Sess:
        def __init__(self, codes):
            self.codes, self.n = codes, 0

        def post(self, *a, **k):
            self.n += 1
            code = self.codes[self.n - 1]
            return type("R", (), {"status_code": code, "json": lambda _: {"candidates": [{"content": {"parts": [{"text": '{"a":1}'}]}}]}})()

    monkeypatch.setattr(A.GeminiAI, "retry", (0, 0))
    ok = Sess([503, 503, 200])
    assert A.GeminiAI("K", session=ok, pause=0)._call([], A.DOC_SCHEMA) == {"a": 1} and ok.n == 3
    for codes, n in ([503] * 3, 3), ([429], 1):
        s = Sess(codes)
        with pytest.raises(A.AIUnavailable):
            A.GeminiAI("K", session=s, pause=0)._call([], A.DOC_SCHEMA)
        assert s.n == n


def test_mail_with_more_attachments_is_split(env):
    m = EmailMessage()
    m["From"], m["To"], m["Subject"], m["Message-ID"] = "uctovnictvo@novakstavby.sk", "kancelaria@test.sk", "Faktúra a výpis", "<viac@test>"
    m["Date"] = "Mon, 07 Dec 2026 10:00:00 +0100"
    m.set_content("Posielam.")
    inv = pdf_bytes(["FAKTURA 12", "Dodavatel ICO: 99000002", "Odberatel ICO: 36811274", "Datum dodania: 20.11.2026"])
    st = pdf_bytes(["VYPIS Z UCTU", "Majitel uctu ICO: 36811274", "Obdobie: 1.11.2026 - 30.11.2026"])
    m.add_attachment(st, maintype="application", subtype="pdf", filename="vypis.pdf")
    m.add_attachment(inv, maintype="application", subtype="pdf", filename="faktura.pdf")
    FakeIMAP.messages = [m.as_bytes()]
    run(env, datetime(2026, 12, 7, 8, 0, tzinfo=TZ))
    env["db"].execute("update mailbox set last_uid=0")  # opätovné načítanie schránky nesmie nič zdvojiť
    run(env, datetime(2026, 12, 7, 8, 10, tzinfo=TZ))
    got = env["db"].execute("select d.key, i.period, i.status from inbox i join doc_types d on d.id=i.doc_type_id order by d.key").fetchall()
    assert got == [("bv", "2026-11", "priradene"), ("pf", "2026-11", "priradene")]


def test_periods_around_the_20th():
    assert open_periods(date(2027, 1, 15)) == ["2026-12"]
    assert open_periods(date(2027, 1, 25)) == ["2026-12", "2027-01"]
    kw = dict(from_email="", subject="", filename="f.pdf", clients=[], types=[], today=date(2027, 1, 8))
    assert classify(text="Vystavené 5.1.2027", **kw).period == "2027-01"
    assert classify(text="Dodané 28.12.2026, splatné 11.1.2027", **kw).period == "2026-12"


def test_document_waiting_for_confirmation_is_not_chased(env):
    db = env["db"]
    period = db.execute("select to_char(current_date - interval '2 months','YYYY-MM')").fetchone()[0]
    db.execute("select ensure_period(%s,%s)", (env["office"], period))
    db.execute("insert into inbox(office_id,client_id,doc_type_id,period,status,processed) values (%s,%s,%s,%s,'na_potvrdenie',true)",
               (env["office"], env["novak"], env["types"]["pf"], period))
    db.execute("select prepare_reminders(%s,%s,true)", (env["office"], period))
    body = db.execute("select body from reminders where client_id=%s", (env["novak"],)).fetchone()[0]
    assert "prijaté faktúry" not in body and "bankový výpis" in body


def test_invoice_direction_follows_ico_not_ai(env):
    class AI(FakeAI):
        def read_document(self, *a, **k):
            return {"doc_type": "pf", "doc_type_sure": True, "summary": "Faktúra", "supplier_ico": "36811274", "customer_ico": "99000004", "period": "2026-11"}
    pdf = pdf_bytes(["FAKTURA 55", "Dodavatel ICO: 36811274", "Odberatel ICO: 99000004", "Datum dodania: 20.11.2026"])
    FakeIMAP.messages = [mail("uctovnictvo@novakstavby.sk", "Doklad", "faktura.pdf", pdf)]
    run(env, datetime(2026, 12, 7, 8, 0, tzinfo=TZ), ai=AI())
    assert env["db"].execute("select d.key from inbox i join doc_types d on d.id=i.doc_type_id").fetchone()[0] == "vf"


@pytest.mark.parametrize("change, sender, status", [
    ({}, "uctovnictvo@novakstavby.sk", "priradene"),
    ({"doc_type_sure": False}, "uctovnictvo@novakstavby.sk", "na_potvrdenie"),
    ({"period_sure": False}, "uctovnictvo@novakstavby.sk", "na_potvrdenie"),
    ({"period": "2025-01"}, "uctovnictvo@novakstavby.sk", "na_potvrdenie"),
    ({"customer_ico": "45903118"}, "uctovnictvo@novakstavby.sk", "na_potvrdenie"),  # IČO iného klienta
    ({}, "cudzi@gmail.com", "na_potvrdenie"),
])
def test_clear_scan_from_known_sender_is_filed_alone(env, change, sender, status):
    doc = {"doc_type": "bv", "doc_type_sure": True, "summary": "Výpis", "customer_ico": "36811274", "period": "2026-11", "period_sure": True, **change}
    FakeIMAP.messages = [mail(sender, "", "IMG_1.jpg", b"\xff\xd8" + os.urandom(40_000), "image/jpeg")]
    run(env, datetime(2026, 12, 7, 8, 0, tzinfo=TZ), FakeAI(doc=doc))
    assert env["db"].execute("select status from inbox").fetchone()[0] == status


def test_handbook_rule_moves_reminders(env):
    db, day = env["db"], lambda: db.execute("select remind_from_day from client_doc_types where client_id=%s and doc_type_id=%s",
                                            (env["novak"], env["types"]["bv"])).fetchone()[0]
    text = "Novák Stavby posiela výpisy až 10. deň, neurguj ich skôr."
    db.execute("insert into handbook(office_id,text) values (%s,%s), (%s,'Bločky sú prijaté faktúry.')", (env["office"], text, env["office"]))
    ai = FakeAI()
    ai.rules = {text: {"timing": True, "from_day": 10, "all_clients": False, "clients": ["Novák Stavby s.r.o."], "doc_types": ["bv"]}}
    FakeIMAP.messages = []
    ai.down = True
    run(env, datetime(2026, 12, 7, 7, 0, tzinfo=TZ), ai)
    assert day() is None  # pri výpadku AI sa pravidlo skúsi neskôr
    ai.down = False
    run(env, datetime(2026, 12, 7, 7, 10, tzinfo=TZ), ai)
    assert day() == 10
    assert db.execute("select count(*) from handbook where checked_at is null").fetchone()[0] == 0
    assert db.execute("select count(*) from client_doc_types where remind_from_day is not null").fetchone()[0] == 1
    db.execute("delete from handbook where text=%s", (text,))
    assert day() is None


def test_remind_from_day_in_reminders(env):
    db = env["db"]
    prev = "to_char(date_trunc('month', current_date) - interval '1 day','YYYY-MM')"
    period, today = db.execute(f"select {prev}, extract(day from current_date)::int").fetchone()
    db.execute("select ensure_period(%s,%s)", (env["office"], period))
    db.execute("update offices set deadline_day=1 where id=%s", (env["office"],))
    db.execute("update client_doc_types set remind_from_day=%s where client_id=%s and doc_type_id=%s", (today, env["novak"], env["types"]["pf"]))
    if today < 31:
        db.execute("update client_doc_types set remind_from_day=%s where client_id=%s and doc_type_id=%s", (today + 1, env["novak"], env["types"]["bv"]))
    db.execute("select prepare_reminders(%s,%s,false)", (env["office"], period))
    body = db.execute("select body from reminders where client_id=%s", (env["novak"],)).fetchone()[0]
    assert "prijaté faktúry" in body
    assert today == 31 or "bankový výpis" not in body


# ---------- platby z výpisu ----------
DEC = datetime(2026, 12, 7, 7, 0, tzinfo=TZ)
NOVAK_MAIL = "uctovnictvo@novakstavby.sk"


def statement_pdf(*rows, start="1 000,00", end):
    return pdf_bytes(["VYPIS Z UCTU 11/2026", "Majitel uctu: Novak Stavby s.r.o., ICO: 36811274", "Obdobie: 1.11.2026 - 30.11.2026",
                      f"Pociatocny zostatok {start} EUR", *rows, f"Konecny zostatok {end} EUR"])


def invoice_pdf(no, supplier, amount, day="10.11.2026"):
    return pdf_bytes([f"FAKTURA c. {no}", f"Dodavatel: {supplier}, ICO: 47125836", "Odberatel: Novak Stavby s.r.o., ICO: 36811274",
                      f"Variabilny symbol: {no}", f"Datum vystavenia: {day}", f"Spolu na uhradu: {amount} EUR"])


ROWS = ["12.11.2026 Orange Slovensko, a.s. VS 2026117 -84,50", "15.11.2026 Drevo Test s.r.o. VS 501 -300,00",
        "20.11.2026 Mesto Senec VS 77 +500,00", "30.11.2026 Poplatok za vedenie uctu -5,00"]


def req(env, key, client="novak", period="2026-11"):
    r = env["db"].execute("select r.status from requirements r join doc_types d on d.id=r.doc_type_id where r.client_id=%s and d.key=%s and r.period=%s",
                          (env[client], key, period)).fetchone()
    return r and r[0]


def pays(env):
    return {str(a): s for a, s in env["db"].execute("select amount, status from bank_payments").fetchall()}


def test_first_invoice_no_longer_ticks_off_everything_until_statement_covers_it(env):
    db = env["db"]
    FakeIMAP.messages = [mail(NOVAK_MAIL, "Faktúra", "fa_501.pdf", invoice_pdf("501", "Drevo Test s.r.o.", "300,00"))]
    run(env, DEC)
    assert req(env, "pf") == "ciastocne"
    FakeIMAP.messages.append(mail(NOVAK_MAIL, "Výpis", "vypis.pdf", statement_pdf(*ROWS, end="1 110,50")))
    run(env, DEC)
    assert pays(env) == {"-84.50": "chyba", "-300.00": "sparovane", "500.00": "chyba", "-5.00": "netreba"}
    assert (req(env, "pf"), req(env, "vf"), req(env, "bv")) == ("ciastocne", "chyba", "prijate")
    chat = " ".join(r[0] for r in db.execute("select content from chat_messages").fetchall())
    assert "12. 11. 2026, 84,50 €, Orange Slovensko" in chat
    # urgencia vypíše presné platby
    db.execute("select prepare_reminders(%s,'2026-11',true)", (env["office"],))
    body = db.execute("select body from reminders where client_id=%s", (env["novak"],)).fetchone()[0]
    assert "prijaté faktúry k platbám z účtu:\n   • 12. 11. 2026, 84,50 €, Orange Slovensko, a.s., VS 2026117" in body
    assert "vydané faktúry k prijatým platbám na účet:\n   • 20. 11. 2026, 500,00 €, Mesto Senec, VS 77" in body
    assert "300,00" not in body and "5,00 €, Poplatok" not in body
    # dôjde chýbajúca faktúra: podklad je kompletný a neodoslaná urgencia sa skráti
    FakeIMAP.messages.append(mail(NOVAK_MAIL, "Orange", "orange.pdf", invoice_pdf("2026117", "Orange Slovensko, a.s.", "84,50")))
    run(env, DEC)
    assert req(env, "pf") == "prijate"
    body, st = db.execute("select body, status from reminders where client_id=%s", (env["novak"],)).fetchone()
    assert "Orange" not in body and "Mesto Senec" in body and st == "koncept"
    # vrátenie jednej faktúry nezhodí celý podklad na „chýba“
    db.execute("select undo_inbox(id) from inbox where subject='Orange'")
    assert req(env, "pf") == "ciastocne" and pays(env)["-84.50"] == "chyba"


def test_resent_statement_does_not_double_payments(env):
    st = statement_pdf(*ROWS, end="1 110,50")
    FakeIMAP.messages = [mail(NOVAK_MAIL, "Výpis", "vypis.pdf", st), mail(NOVAK_MAIL, "Výpis znova", "vypis.pdf", st)]
    run(env, DEC)
    assert env["db"].execute("select count(*) from bank_payments").fetchone()[0] == 4
    first = env["db"].execute("select inbox_id from bank_payments limit 1").fetchone()[0]
    env["db"].execute("select undo_inbox(%s)", (first,))
    assert env["db"].execute("select count(*) from bank_payments").fetchone()[0] == 0
    run(env, DEC)  # platby sa vrátia z druhého výpisu
    assert env["db"].execute("select count(*) from bank_payments where inbox_id<>%s", (first,)).fetchone()[0] == 4


def test_unverified_statement_never_completes_nor_chases(env):
    doc = {"doc_type": "bv", "doc_type_sure": True, "summary": "Výpis", "customer_ico": "36811274", "period": "2026-11", "period_sure": True}

    class AI(FakeAI):
        def read_statement(self, *a):
            return {"account_iban": "", "from": "2026-11-01", "to": "2026-11-30", "opening_balance": "100,00", "closing_balance": "0,00", "transactions": [
                {"date": "2026-11-12", "amount": "-84,50", "currency": "EUR", "counterparty": "Orange", "iban": "", "vs": "", "note": ""}]}
    FakeIMAP.messages = [mail(NOVAK_MAIL, "", "IMG_1.jpg", b"\xff\xd8" + os.urandom(40_000), "image/jpeg"),
                         mail(NOVAK_MAIL, "Faktúra", "fa.pdf", invoice_pdf("9", "Iná Firma s.r.o.", "11,00"))]
    run(env, DEC, AI(doc=doc))
    assert pays(env) == {"-84.50": "na_kontrolu"} and req(env, "bv") == "prijate"
    q = env["db"].execute("select text, options from questions where kind='ine'").fetchone()
    assert "nie som istý" in q[0] and q[1][0]["action"] == "payments"


def test_unreadable_statement_becomes_question(env):
    FakeIMAP.messages = [mail(NOVAK_MAIL, "Výpis", "vypis.pdf", pdf_bytes(["Vypis z uctu", "Obdobie 1.11.2026 - 30.11.2026"]))]
    run(env, DEC)
    assert "nevedel prečítať" in env["db"].execute("select text from questions where kind='ine'").fetchone()[0]
    run(env, DEC)
    assert env["db"].execute("select count(*) from questions").fetchone()[0] == 1


def test_ai_outage_is_retried_before_giving_up(env):
    FakeIMAP.messages = [mail(NOVAK_MAIL, "Výpis november", "vypis_2026_11.pdf", pdf_bytes(["Vypis z uctu", "Obdobie 1.11.2026 - 30.11.2026"]))]
    run(env, DEC, FakeAI(down=True))
    assert env["db"].execute("select data is null, data_tries from inbox").fetchone() == (True, 1)
    assert env["db"].execute("select count(*) from questions").fetchone()[0] == 0


def test_office_decisions_are_kept_and_remembered(env):
    db = env["db"]
    FakeIMAP.messages = [mail(NOVAK_MAIL, "Faktúra", "fa_501.pdf", invoice_pdf("501", "Drevo Test s.r.o.", "300,00")),
                         mail(NOVAK_MAIL, "Výpis", "vypis.pdf", statement_pdf(*ROWS, end="1 110,50"))]
    run(env, DEC)
    pid = db.execute("select id from bank_payments where amount=-84.50").fetchone()[0]
    db.execute("select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false)")
    db.execute("set role authenticated")
    db.execute("select decide_payment(%s,'netreba',null,true)", (pid,))
    db.execute("reset role")
    assert req(env, "pf") == "prijate"
    run(env, DEC)
    assert pays(env)["-84.50"] == "netreba"
    nxt = pdf_bytes(["VYPIS Z UCTU 12/2026", "Majitel uctu: Novak Stavby s.r.o., ICO: 36811274", "Obdobie: 1.12.2026 - 31.12.2026", "Pociatocny zostatok 100,00 EUR",
                     "12.12.2026 Orange Slovensko, a.s. VS 2026120 -90,00", "Konecny zostatok 10,00 EUR"])
    FakeIMAP.messages.append(mail(NOVAK_MAIL, "Výpis", "vypis12.pdf", nxt))
    run(env, datetime(2027, 1, 5, 7, 0, tzinfo=TZ))
    assert pays(env)["-90.00"] == "netreba"


def test_manual_completion_is_respected(env):
    db = env["db"]
    FakeIMAP.messages = [mail(NOVAK_MAIL, "Faktúra", "fa_501.pdf", invoice_pdf("501", "Drevo Test s.r.o.", "300,00"))]
    run(env, DEC)
    db.execute("select set_requirement(%s,%s,'2026-11','prijate','')", (env["novak"], env["types"]["pf"]))
    FakeIMAP.messages.append(mail(NOVAK_MAIL, "Faktúra 2", "fa_9.pdf", invoice_pdf("9", "Iná Firma s.r.o.", "11,00")))
    run(env, DEC)
    assert req(env, "pf") == "prijate"


def test_edited_draft_is_left_alone_and_empty_one_is_cancelled(env):
    db = env["db"]
    db.execute("select ensure_period(%s,'2026-11')", (env["office"],))
    db.execute("select prepare_reminders(%s,'2026-11',true)", (env["office"],))
    db.execute("update reminders set body=body||' P.S.' where client_id=%s", (env["kvety"],))
    db.execute("update requirements set status='netreba', manual=true")
    db.execute("select refresh_drafts(%s)", (env["office"],))
    assert dict(db.execute("select client_id, status from reminders").fetchall()) == {env["novak"]: "zrusena", env["kvety"]: "koncept"}


def test_two_clients_with_one_address_are_told_apart_by_ico(env):
    db = env["db"]
    db.execute("update clients set email=%s where id=%s", (NOVAK_MAIL, env["kvety"]))
    inv = lambda ico: pdf_bytes(["FAKTURA c. 5", "Dodavatel: X, ICO: 47125836", f"Odberatel: Y, ICO: {ico}", "Datum dodania: 10.11.2026", "Spolu 10,00 EUR"])
    FakeIMAP.messages = [mail(NOVAK_MAIL, "Faktúra K", "faktura.pdf", inv("45903118")), mail(NOVAK_MAIL, "Faktúra N", "faktura.pdf", inv("36811274")),
                         mail(NOVAK_MAIL, "Faktúra ?", "faktura.pdf", inv("99999999")), text_mail(NOVAK_MAIL, "Re", "Pokladňu tento mesiac nemám.")]
    ai = FakeAI(msg={"nemám": msg_res("netreba", not_needed=["pf"])})
    run(env, DEC, ai)
    got = {s: (c, st) for s, c, st in db.execute("select subject, client_id, status from inbox where kind='doklad'").fetchall()}
    assert got["Faktúra K"] == (env["kvety"], "priradene") and got["Faktúra N"] == (env["novak"], "priradene")
    assert got["Faktúra ?"] == (None, "neznamy")
    assert not [c for c in ai.calls if c[0] == "msg"]  # správa z spoločnej adresy: rozhodne kancelária
    assert db.execute("select count(*) from questions where kind='sprava'").fetchone()[0] == 1


def test_known_sender_with_document_of_other_client_asks(env):
    pdf = pdf_bytes(["FAKTURA c. 5", "Dodavatel: X, ICO: 47125836", "Odberatel: Y, ICO: 45903118", "Datum dodania: 10.11.2026", "Spolu 10,00 EUR"])
    FakeIMAP.messages = [mail(NOVAK_MAIL, "Faktúra", "faktura.pdf", pdf)]
    run(env, DEC)
    assert env["db"].execute("select status from inbox").fetchone()[0] == "na_potvrdenie"


def test_demo_payments(env):
    db = env["db"]
    db.execute("delete from clients")
    db.execute("select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false)")
    db.execute("set role authenticated")
    db.execute("select seed_demo(%s)", (env["office"],))
    assert db.execute("select seed_demo_payments(%s)", (env["office"],)).fetchone()[0] == 9
    assert db.execute("select seed_demo_payments(%s)", (env["office"],)).fetchone()[0] == 0
    db.execute("reset role")
    assert dict(db.execute("select status, count(*) from bank_payments group by 1").fetchall()) == {"sparovane": 4, "netreba": 2, "chyba": 2, "na_kontrolu": 1}


def test_public_logs_hold_no_personal_data(env, monkeypatch, capsys):
    """Záznamy behu na GitHube sú verejné: ani pri chybe v nich nesmie byť klient, kancelária, adresa, predmet či názov súboru."""
    FakeIMAP.messages = [mail("Peter Novák <uctovnictvo@novakstavby.sk>", "Výpis november", "vypis-novak.pdf", pdf_bytes(["Vypis z uctu", "30.11.2026"])),
                         mail("niekto@firma.sk", "Tajný predmet", "poskodene.pdf", b"%PDF-nic" * 10)]

    class BrokenAI:
        provider, model = "gemini", "x"

        def read_document(self, *a):
            raise RuntimeError("Gemini 400: Novák uctovnictvo@novakstavby.sk")

    run(env, datetime(2026, 12, 7, 7, 30, tzinfo=TZ), BrokenAI())
    run(env, datetime(2026, 12, 10, 8, 5, tzinfo=TZ))

    def broken(self, o):
        self.q("insert into public.clients(office_id, name, upload_token) select office_id, 'Novák Stavby', upload_token from public.clients limit 1")
    monkeypatch.setattr(W.Worker, "fetch_mail", broken)
    monkeypatch.setattr(W.Worker, "reminders", lambda self, o: (_ for _ in ()).throw(ValueError("Margaréta vypis-novak.pdf")))
    run(env, datetime(2026, 12, 11, 8, 5, tzinfo=TZ))
    out = "".join(capsys.readouterr())
    assert "odoslaná urgencia" in out and "UniqueViolation 23505" in out and "RuntimeError 400" in out and "lesschase_worker.py:" in out
    for secret in ("Nov", "Margar", "@", "Účtovn", "ajný", "ýpis nov", ".pdf"):
        assert secret not in out, out


def test_work_report_counts_real_records(env):
    """Výsledky: zaradené doklady sa počítajú z toho, čo robot naozaj urobil, oprava kancelárie sa neráta ako úspora."""
    db, office = env["db"], env["office"]
    vypis = pdf_bytes(["Vypis z uctu", "Obdobie 1.11.2026 - 30.11.2026", "Konecny zostatok 18 402,16"])
    FakeIMAP.messages = [mail("uctovnictvo@novakstavby.sk", "Výpis november", "vypis_2026_11.pdf", vypis),
                         mail("uctovnictvo@novakstavby.sk", "Bankový výpis november", "vypis_2026_11_b.pdf", vypis)]
    run(env, datetime(2026, 12, 7, 7, 0, tzinfo=TZ))
    rows = db.execute("select id, status, robot_status, robot_period from inbox order by subject").fetchall()
    assert [r[1:] for r in rows] == [("priradene", "priradene", "2026-11")] * 2

    def report():
        r = db.execute("select docs_auto, docs_confirmed, docs_fixed from work_report(%s) where period='2026-11'", (office,)).fetchone()
        return tuple(r)
    assert report() == (2, 0, 0)
    db.execute("select public.confirm_inbox(%s,%s,%s,'2026-11')", (rows[0][0], env["novak"], env["types"]["bv"]))
    assert report() == (1, 1, 0)
    db.execute("select public.confirm_inbox(%s,%s,%s,'2026-11')", (rows[1][0], env["kvety"], env["types"]["bv"]))
    assert report() == (0, 1, 1)


def test_folder_with_diacritics(env, monkeypatch):
    assert W.imap_folder("INBOX") == '"INBOX"'
    assert W.imap_folder("Účtovníctvo") == '"&ANoBDQ-tovn&AO0-ctvo"'
    assert W.imap_folder('A & "B"') == '"A &- \\"B\\""'
    asked = []
    monkeypatch.setattr(FakeIMAP, "select", lambda self, f, readonly=False: (f.encode("ascii"), asked.append(f), ("NO", [b""]))[2])
    env["db"].execute("update mailbox set imap_folder='Účtovníctvo'")
    run(env, datetime(2026, 12, 7, 7, 0, tzinfo=TZ))
    assert asked == ['"&ANoBDQ-tovn&AO0-ctvo"']
    assert "Účtovníctvo" in env["db"].execute("select last_error from mailbox").fetchone()[0]


def test_client_with_history_can_be_deleted(env):
    db = env["db"]
    db.execute("insert into events(office_id, client_id, kind, text) values (%s,%s,'info','x')", (env["office"], env["novak"]))
    with pytest.raises(psycopg.errors.RaiseException):
        db.execute("delete from events")
    db.execute("delete from clients where id=%s", (env["novak"],))
    assert db.execute("select count(*) from events").fetchone()[0] == 0
