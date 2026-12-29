"""Jednorazová živá skúška: priradí testovací sken-001.png testovaciemu klientovi (ako tlačidlo v Doručených)
a nechá robota ten istý mail rozpoznať znova, keď už odosielateľa pozná. Iných dát sa nedotkne."""
import os
import urllib.parse

import psycopg

import ai as ailib
import lesschase_worker as W

url = "postgresql://%s:%s@%s:5432/postgres?sslmode=require" % (
    os.environ["LESSCHASE_DB_USER"], urllib.parse.quote(os.environ["LESSCHASE_DB_PASSWORD"].strip(), safe=""), os.environ["LESSCHASE_DB_HOST"])
db = psycopg.connect(url, autocommit=True, prepare_threshold=None)
db.execute("select set_config('request.jwt.claim.role','service_role',false)")
w = W.Worker(db, W.SupabaseStorage(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SECRET_KEY"]), ailib.from_env())

rows = w.q("""select i.* from public.inbox i join public.attachments a on a.inbox_id=i.id
              where a.filename='sken-001.png' and i.source='email' and i.status='neznamy' and i.received_at::date='2026-12-29'""")
assert len(rows) == 1, f"čakal som 1 mail, je ich {len(rows)}"
row = rows[0]
off = w.q("select * from public.offices where id=%s", (row["office_id"],))[0]
cl = w.q("select * from public.clients where office_id=%s and ico='99000001'", (off["id"],))
bv = w.q("select * from public.doc_types where office_id=%s and key='bv'", (off["id"],))
assert len(cl) == 1 and cl[0]["name"].startswith("TEST ") and len(bv) == 1
confirm = lambda: w.q("select public.confirm_inbox(%s,%s,%s,'2026-12')", (row["id"], cl[0]["id"], bv[0]["id"]))


def show(label):
    r = w.q("""select i.status, i.confidence, i.period, d.label, c.name from public.inbox i left join public.doc_types d on d.id=i.doc_type_id
               left join public.clients c on c.id=i.client_id where i.id=%s""", (row["id"],))[0]
    print(label, r)
    return r


confirm()
show("1) po priradení:")
c = w.q("select sender_emails from public.clients where id=%s", (cl[0]["id"],))[0]
print("   odosielateľ zapamätaný:", row["from_email"] in c["sender_emails"])
print("   otvorené otázky k mailu:", w.q("select count(*) n from public.questions where inbox_id=%s and status='otvorena'", (row["id"],))[0]["n"])
others = w.q("select count(*) n from public.inbox where office_id=%s and kind='doklad' and not processed", (off["id"],))[0]["n"]
assert others == 0, "čakajú iné doklady, druhú časť preskakujem"
w.q("update public.inbox set status='na_potvrdenie', client_id=null, doc_type_id=null, period=null, processed=false where id=%s", (row["id"],))
try:
    w.classify_pending(off)
    r = show("2) robot sám, odosielateľa už pozná:")
    print("   AI dostupná:", not w.ai_down)
finally:
    r = w.q("select status from public.inbox where id=%s", (row["id"],))[0]
    if r["status"] != "priradene":
        confirm()
        show("   vrátené na priradené:")
