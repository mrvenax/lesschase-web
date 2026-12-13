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
from classify import default_period, find_icos, find_periods  # noqa: E402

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
    for f in ("tests/sql/stub.sql", "supabase/migrations/20261213000000_lesschase.sql"):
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


def run(env, now):
    W.Worker(env["db"], env["storage"], None, today=now.date(), now=now).run()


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
    assert req == {"pf": "prijate", "vf": "prijate", "bv": "prijate"}
    assert db.execute("select count(*) from attachments").fetchone()[0] == 5
    # urgencie: termín 15. 12., urgovanie od 10. 12., automatický režim → odošle sa
    run(env, datetime(2026, 12, 10, 8, 5, tzinfo=TZ))
    sent = db.execute("select c.name, r.status, r.body from reminders r join clients c on c.id=r.client_id").fetchall()
    assert [s[0] for s in sent] == ["Kvetinárstvo Margaréta"]
    assert sent[0][1] == "odoslana"
    assert "prijaté faktúry" in sent[0][2] and "15. 12. 2026" in sent[0][2]
    assert len(FakeSMTP.sent) == 1 and FakeSMTP.sent[0]["To"] == "margareta.kvety@gmail.com"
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
