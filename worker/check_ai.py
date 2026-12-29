"""Skúška čítania dokladu cez AI: pošle vymyslený sken a porovná výsledok. Databázu ani schránku nepoužíva."""
import os
import sys

import ai as ailib
import parovanie as P
from classify import DocType

a = ailib.from_env()
if not a:
    sys.exit("AI nie je nastavená")
types = [DocType("1", "pf", "Prijaté faktúry", ""), DocType("2", "vf", "Vydané faktúry", ""), DocType("3", "bv", "Bankový výpis", ""),
         DocType("4", "pk", "Pokladničné doklady", "")]
with open(os.path.join(os.path.dirname(__file__), "tests", "sken-001.png"), "rb") as f:
    r = a.read_document(f.read(), "image/png", "sken-001.png", types, [])
print(f"{a.provider} / {a.model}:", r)
ok = bool(r) and r.get("doc_type") == "bv" and r.get("period") == "2026-12"
print("VÝSLEDOK:", "správne (bankový výpis, 2026-12)" if ok else "NESPRÁVNE")

# fotka vymysleného výpisu: musia sedieť všetky pohyby aj zostatky

with open(os.path.join(os.path.dirname(__file__), "tests", "vypis-foto.jpg"), "rb") as f:
    st = P.statement_from_ai(a.read_statement(f.read(), "image/jpeg", "vypis-foto.jpg") or {})
got = [(f"{p.amount:.2f}", p.vs) for p in st.payments] if st else None
print("výpis z fotky:", got, "zostatky sedia" if st and st.verified else "zostatky nesedia")
sys.exit(0 if ok and st and st.verified and [g[0] for g in got] == ["-246.00", "300.00", "-84.50", "-5.00"] else 1)
