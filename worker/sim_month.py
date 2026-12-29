"""Prechod celým mesiacom s 3 vymyslenými klientmi (29. 12. 2026 – 29. 1. 2027).

Beží na vlastnej dočasnej databáze s posunutým časom, maily sú len v pamäti a nikam neodchádzajú.
Potrebuje Postgres 16 a balík faketime. S GEMINI_API_KEY číta doklady a správy skutočná AI.
Spustenie: python worker/sim_month.py   (ako root alebo s sudo)
"""
import io
import os
import subprocess
import sys
import tempfile
import time
import uuid
from datetime import date, datetime, timedelta
from email.message import EmailMessage

import psycopg

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "tests")]
import ai as ailib  # noqa: E402
import lesschase_worker as W  # noqa: E402
import test_worker as T  # noqa: E402

ROOT = os.path.dirname(HERE)
BIN = "/usr/lib/postgresql/16/bin"
PORT = "5439"
CLOCK = "/tmp/lcsim_clock"


# ---------- databáza s posunutým časom ----------
def set_clock(t: datetime):
    with open(CLOCK, "w") as f:
        f.write("@" + t.strftime("%Y-%m-%d %H:%M:%S") + "\n")


def as_pg(*cmd, **env):
    pre = ["sudo"] if os.geteuid() else []
    subprocess.run(pre + ["runuser", "-u", "postgres", "--", "env", *[f"{k}={v}" for k, v in env.items()], *cmd],
                   check=True, stdout=subprocess.DEVNULL)


def start_pg(tmp):
    os.chmod(tmp, 0o777)
    data = tmp + "/pg"
    as_pg(f"{BIN}/initdb", "-D", data, "-A", "trust", "-U", "postgres", "-E", "UTF8", "--locale=C.UTF-8")
    as_pg(f"{BIN}/pg_ctl", "-D", data, "-w", "-l", tmp + "/pg.log", "-o",
          f"-p {PORT} -k {tmp} -c timezone=Europe/Bratislava -c autovacuum=off", "start",
          LD_PRELOAD="/usr/lib/x86_64-linux-gnu/faketime/libfaketimeMT.so.1", FAKETIME_TIMESTAMP_FILE=CLOCK,
          FAKETIME_NO_CACHE="1", FAKETIME_DONT_FAKE_MONOTONIC="1", TZ="Europe/Bratislava")
    return data


# ---------- vymyslené doklady ----------
def pdf(*lines):
    return T.pdf_bytes(lines)


def invoice(sup, cust, no, day, total="246,00"):
    return pdf(f"FAKTURA c. {no}  (VYMYSLENY DOKLAD)", f"Dodavatel: {sup[0]}, ICO: {sup[1]}", f"Odberatel: {cust[0]}, ICO: {cust[1]}",
               f"Datum vystavenia: {day}", f"Datum dodania: {day}", f"Spolu na uhradu: {total} EUR")


def statement(cl, mon, first, last, *rows, end="1304,00"):
    return pdf(f"VYPIS Z UCTU {mon}  (VYMYSLENY DOKLAD)", f"Majitel uctu: {cl[0]}, ICO: {cl[1]}", f"Obdobie: {first} - {last}",
               "Pociatocny zostatok 1304,00 EUR", *rows, f"Konecny zostatok {end} EUR")


def photo(*lines):
    from PIL import Image, ImageDraw, ImageFont
    im = Image.effect_noise((900, 1100), 12).convert("RGB").point(lambda v: min(255, v + 110))
    d = ImageDraw.Draw(im)
    try:
        font = ImageFont.truetype("DejaVuSans.ttf", 34)
    except OSError:
        font = ImageFont.load_default(34)
    for i, t in enumerate(lines):
        d.text((60, 80 + i * 70), t, font=font, fill=(20, 20, 25))
    b = io.BytesIO()
    im.rotate(2, fillcolor=(150, 150, 150)).save(b, "JPEG", quality=88)
    return b.getvalue()


def mail(frm, subject, body, *atts):
    m = EmailMessage()
    m["From"], m["To"], m["Subject"], m["Message-ID"] = frm, "kancelaria@test.sk", subject, f"<{uuid.uuid4()}@sim>"
    m["Date"] = NOW.strftime("%a, %d %b %Y %H:%M:%S +0100")
    m.set_content(body)
    for fn, data in atts:
        mt = {"pdf": "application/pdf", "jpg": "image/jpeg", "zip": "application/zip"}[fn.rsplit(".", 1)[1]]
        m.add_attachment(data, maintype=mt.split("/")[0], subtype=mt.split("/")[1], filename=fn)
    return m.as_bytes()


NOW = datetime(2026, 12, 29, 8, 10, tzinfo=W.TZ)
K, A, S = ("Kvety Lipa s.r.o.", "99000001"), ("Autoservis Dub", "99000003"), ("Stavby Javor s.r.o.", "99000004")
V = ("Test Velkoobchod s.r.o.", "99000002")
O = ("Orange Test, a.s.", "99000005")
KM, AM, SM = "Eva <uctaren@kvetylipa.test>", "Peter Dub <autoservisdub@gmail.com>", "Javor <info@stavbyjavor.test>"

# deň → (čo sa stane, správa)
EVENTS = {
    date(2027, 1, 4): ("Kvety: jeden mail s prijatou, vydanou faktúrou a výpisom", lambda: mail(KM, "Podklady december", "Dobrý deň, posielam všetko za december.",
        ("faktura-0117.pdf", invoice(V, K, "2026-0117", "10.12.2026")), ("vydana-55.pdf", invoice(K, S, "55", "12.12.2026")),
        ("vypis-12.pdf", statement(K, "12/2026", "1.12.2026", "31.12.2026",
            "11.12.2026 Test Velkoobchod s.r.o. VS 20260117 -246,00", "14.12.2026 Stavby Javor s.r.o. VS 55 +246,00", "31.12.2026 Poplatok za vedenie uctu -5,00", end="1299,00")))),
    date(2027, 1, 5): ("Autoservis: fotka pokladničného bloku bez popisu", lambda: mail(AM, "", "", ("IMG_2041.jpg",
        photo("VYMYSLENY OBCHOD, a.s.", "POKLADNICNY DOKLAD", "eKasa  18.12.2026 14:22", "Motorovy olej 5W-30", "SPOLU  42,90 EUR", "Hotovost")))),
    date(2027, 1, 7): ("Stavby: prijatá faktúra z neznámej adresy majstra", lambda: mail("Jozef <majster.jozef@gmail.com>", "faktura za material", "posielam",
        ("fa_material.pdf", invoice(V, S, "2026-0130", "17.12.2026")))),
    date(2027, 1, 8): ("Kvety: faktúra už za január", lambda: mail(KM, "Faktúra", "Prvá januárová faktúra.",
        ("faktura-0003.pdf", invoice(V, K, "2027-0003", "5.1.2027")))),
    date(2027, 1, 12): ("Autoservis: „výpis pošlem 14. januára, vydané faktúry nemáme“", lambda: mail(AM, "Re: Podklady za december 2026",
        "Dobrý deň, výpis pošlem 14. januára. Vydané faktúry sme v decembri žiadne nemali. Dub")),
    date(2027, 1, 13): ("Stavby: otázka na kanceláriu", lambda: mail(SM, "Re: Podklady za december 2026",
        "Dobrý deň, dá sa DPH za december zaplatiť na splátky? Ďakujem, Javor")),
    date(2027, 1, 14): ("Autoservis: výpis aj prijatá faktúra", lambda: mail(AM, "Re: Podklady za december 2026", "Posielam.",
        ("vypis_12_2026.pdf", statement(A, "12/2026", "1.12.2026", "31.12.2026",
            "18.12.2026 Test Velkoobchod s.r.o. VS 20260142 -246,00", "20.12.2026 Orange Test, a.s. VS 777001 -84,50", end="973,50")), ("faktura_olej.pdf", invoice(V, A, "2026-0142", "18.12.2026")))),
    date(2027, 1, 20): ("Autoservis: faktúra k platbe, na ktorú sa LessChase pýtal", lambda: mail(AM, "Re: Podklady za december 2026", "Posielam.",
        ("orange.pdf", invoice(O, A, "777001", "15.12.2026", "84,50")))),
    date(2027, 1, 18): ("Stavby: omylom výpis za november", lambda: mail(SM, "vypis", "Posielam výpis.",
        ("vypis.pdf", statement(S, "11/2026", "1.11.2026", "30.11.2026")))),
}


def main():
    global NOW
    aimodel = ailib.from_env()
    print("AI:", f"{aimodel.provider} / {aimodel.model}" if aimodel else "bez AI, len pravidlá")
    if aimodel:  # bezplatné Gemini má limit požiadaviek za minútu
        call = aimodel._call
        aimodel._call = lambda *a, **k: (time.sleep(6), call(*a, **k))[1]
    tmp = tempfile.mkdtemp(prefix="lcsim")
    set_clock(NOW)
    data = start_pg(tmp)
    try:
        run(tmp, aimodel)
    finally:
        as_pg(f"{BIN}/pg_ctl", "-D", data, "-m", "immediate", "stop")


def run(tmp, aimodel):
    global NOW
    url = f"postgresql://postgres@localhost:{PORT}/postgres"
    db = psycopg.connect(url, autocommit=True)
    mig = sorted(f for f in os.listdir(ROOT + "/supabase/migrations") if "spustanie" not in f)
    for f in ["tests/sql/stub.sql"] + ["supabase/migrations/" + f for f in mig]:
        db.execute(open(os.path.join(ROOT, f), encoding="utf-8").read())
    db.execute("grant select, insert, update, delete on all tables in schema public to service_role")
    uid = "00000000-0000-0000-0000-00000000000a"
    db.execute("insert into auth.users values (%s,'eva@test.sk')", (uid,))
    db.execute("select set_config('request.jwt.claim.sub', %s, false)", (uid,))
    office = db.execute("select public.create_office('Účtovníctvo Test','Eva Testová')").fetchone()[0]
    db.execute("select set_config('request.jwt.claim.role','service_role',false)")
    db.execute("update offices set ico='11111111', reminder_mode='automaticky' where id=%s", (office,))
    types = dict(db.execute("select key, id from doc_types where office_id=%s", (office,)).fetchall())
    ids = {}
    for (n, ico), m, req in ((K, KM, "pf vf bv"), (A, AM, "pf vf bv pk"), (S, SM, "pf vf bv")):
        ids[n] = db.execute("insert into clients(office_id,name,ico,email) values (%s,%s,%s,%s) returning id",
                            (office, n, ico, m.split("<")[1][:-1])).fetchone()[0]
        for k in req.split():
            db.execute("insert into client_doc_types values (%s,%s,%s)", (ids[n], types[k], office))
    db.execute("update mailbox set enabled=true, email='kancelaria@test.sk', username='kancelaria@test.sk' where office_id=%s", (office,))
    db.execute("insert into mailbox_secret values (%s,'heslo')", (office,))
    db.execute("insert into handbook(office_id,text) values (%s,'Autoservis Dub posiela výpisy vždy až 14. deň, neurguj ich skôr.'),"
               "(%s,'Bločky z eKasy patria medzi pokladničné doklady.')", (office, office))
    W.imaplib.IMAP4_SSL, W.smtplib.SMTP_SSL = T.FakeIMAP, T.FakeSMTP
    W.log = lambda *a: print("     ·", *a)
    T.FakeIMAP.messages, T.FakeSMTP.sent = [], []
    storage = W.LocalStorage(tmp)
    seen_q = set()
    sent_by_day, early, asked = {}, [], []
    d = NOW.date()
    while d <= date(2027, 1, 29):
        ev = EVENTS.get(d)
        for hh in (8, 12):
            NOW = datetime(d.year, d.month, d.day, hh, 10, tzinfo=W.TZ)
            set_clock(NOW)
            if hh == 12 and ev:
                print(f"\n{d:%d.%m.} {ev[0]}")
                T.FakeIMAP.messages.append(ev[1]())
            before = len(T.FakeSMTP.sent)
            W.Worker(db, storage, aimodel, now=NOW).run()
            for m in T.FakeSMTP.sent[before:]:
                body = m.get_content()
                what = " ".join(x for x in body.splitlines() if x.startswith("–"))
                print(f"{d:%d.%m.} {hh}:10 MAIL → {m['To']}: {m['Subject']} | {what[:330]}")
                if "Orange Test" in body and not str(m["Subject"]).startswith("LessChase:"):
                    asked.append((m["To"], d, "84,50 €" in body))
                if not str(m["Subject"]).startswith("LessChase:"):
                    sent_by_day.setdefault(m["To"], []).append(f"{d:%d.%m.}")
                    if aimodel and "autoservis" in m["To"] and d < date(2027, 1, 14) and "bankový výpis" in body:
                        early.append(f"{d:%d.%m.}")
        for q in db.execute("select id, text, options from questions order by created_at").fetchall():
            if q[0] in seen_q:  # účtovníčka odpovie na druhý deň
                if q[2][0]["action"] == "confirm" and db.execute("select status from questions where id=%s", (q[0],)).fetchone()[0] == "otvorena":
                    db.execute("select public.answer_question(%s,0)", (q[0],))
                    print(f"{d:%d.%m.} účtovníčka potvrdila: {q[1][:70]}…")
            else:
                seen_q.add(q[0])
                print("     ? ", q[1], [o["label"] for o in q[2]])
        d += timedelta(days=1)

    print("\n=== DORUČENÉ ===")
    for r in db.execute("""select to_char(i.created_at,'DD.MM.'), i.kind, i.subject, c.name, d.label, i.period, i.confidence, i.status,
                           (select string_agg(filename, ', ' order by created_at) from attachments a where a.inbox_id=i.id)
                           from inbox i left join clients c on c.id=i.client_id left join doc_types d on d.id=i.doc_type_id order by i.created_at""").fetchall():
        print(" ", *r, sep=" | ")
    state = {}
    print("\n=== STAV PODKLADOV ===")
    for n, p, lab, k, st in db.execute("""select c.name, r.period, d.label, d.key, r.status from requirements r join clients c on c.id=r.client_id
                                       join doc_types d on d.id=r.doc_type_id order by c.name, r.period, d.position""").fetchall():
        state[(n, p, k)] = st
        print(f"  {n:22} {p} {lab:22} {st}")
    print("\nUrgencie:", sent_by_day)
    print("Otvorené otázky:", db.execute("select count(*) from questions where status='otvorena'").fetchone()[0])

    # ---------- čo malo vyjsť ----------
    D, J = "2026-12", "2027-01"
    exp = {(K[0], D, "pf"): "prijate", (K[0], D, "vf"): "prijate", (K[0], D, "bv"): "prijate", (K[0], J, "pf"): "ciastocne", (K[0], J, "bv"): "chyba",
           (A[0], D, "pf"): "prijate", (A[0], D, "bv"): "prijate", (S[0], D, "bv"): "chyba", (S[0], D, "vf"): "chyba", (S[0], D, "pf"): "ciastocne"}
    if aimodel:
        exp.update({(A[0], D, "vf"): "netreba", (A[0], D, "pk"): "prijate"})
    bad = [f"{k}: čakal som {v}, je {state.get(k)}" for k, v in exp.items() if state.get(k) != v]
    s_rem = sent_by_day.get("info@stavbyjavor.test", [])
    if len(s_rem) != 4:
        bad.append(f"Stavby mali dostať 4 urgencie za december, dostali {len(s_rem)}")
    if not asked or not all(t == "autoservisdub@gmail.com" and date(2027, 1, 14) <= d < date(2027, 1, 20) and ok for t, d, ok in asked):
        bad.append(f"Autoservis mal medzi 14. a 20. januárom dostať urgenciu o faktúru k platbe 84,50 €: {asked}")
    if early:
        bad.append(f"Autoservis bol urgovaný o výpis pred 14. dňom napriek pravidlu: {early}")
    if aimodel and db.execute("select array_agg(remind_from_day) from client_doc_types where remind_from_day is not null").fetchone()[0] != [14]:
        bad.append("Pravidlo z príručky sa nepremietlo presne do jedného nastavenia")
    if "uctaren@kvetylipa.test" in sent_by_day:
        bad.append("Kvety poslali všetko, a aj tak dostali urgenciu")
    print("\nVÝSLEDOK:", "všetko podľa očakávania" if not bad else f"{len(bad)} problémov")
    for b in bad:
        print("  ✗", b)
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
