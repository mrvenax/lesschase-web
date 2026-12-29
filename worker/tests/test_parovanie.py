"""Čítanie platieb z výpisu a párovanie s faktúrami (bez databázy)."""
import os
import sys
from datetime import date
from decimal import Decimal as D

import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from parovanie import (Doc, Payment, invoice_data, match, needs_no_invoice, parse_amount, same_party,  # noqa: E402
                       statement_from_ai, statement_from_file, subtract_known)

CLIENT = "Kvety Lipa s.r.o."


@pytest.mark.parametrize("text, value", [
    ("1 284,60 €", D("1284.60")), ("-84,50", D("-84.50")), ("84.50 EUR", D("84.50")), ("1.284,60", D("1284.60")),
    ("1,284.60", D("1284.60")), ("−12,00", D("-12.00")), ("12,00-", D("-12.00")), ("1\u00a0000,00", D("1000.00")), ("+5,00", D("5.00")),
    ("246 EUR", D("246.00")), ("", None), ("neuvedené", None)])
def test_parse_amount(text, value):
    assert parse_amount(text) == value


CAMT = """<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02"><BkToCstmrStmt><Stmt>
<FrToDt><FrDtTm>2026-12-01T00:00:00</FrDtTm><ToDtTm>2026-12-31T23:59:59</ToDtTm></FrToDt>
<Acct><Id><IBAN>SK3109000000005123456789</IBAN></Id></Acct>
<Bal><Tp><CdOrPrtry><Cd>OPBD</Cd></CdOrPrtry></Tp><Amt Ccy="EUR">1000.00</Amt><CdtDbtInd>CRDT</CdtDbtInd></Bal>
<Bal><Tp><CdOrPrtry><Cd>CLBD</Cd></CdOrPrtry></Tp><Amt Ccy="EUR">{end}</Amt><CdtDbtInd>CRDT</CdtDbtInd></Bal>
<Ntry><Amt Ccy="EUR">84.50</Amt><CdtDbtInd>DBIT</CdtDbtInd><Sts>BOOK</Sts><BookgDt><Dt>2026-12-12</Dt></BookgDt>
 <NtryDtls><TxDtls><Refs><EndToEndId>/VS2026117/SS/KS0308</EndToEndId></Refs>
 <RltdPties><Cdtr><Nm>Orange Slovensko, a.s.</Nm></Cdtr><CdtrAcct><Id><IBAN>SK0211000000002628000000</IBAN></Id></CdtrAcct></RltdPties>
 <RmtInf><Ustrd>faktura</Ustrd></RmtInf></TxDtls></NtryDtls></Ntry>
<Ntry><Amt Ccy="EUR">300.00</Amt><CdtDbtInd>CRDT</CdtDbtInd><Sts>BOOK</Sts><BookgDt><Dt>2026-12-15</Dt></BookgDt>
 <NtryDtls><TxDtls><RltdPties><Dbtr><Nm>Stavby Javor</Nm></Dbtr></RltdPties></TxDtls></NtryDtls></Ntry>
</Stmt></BkToCstmrStmt></Document>"""


def test_camt_statement():
    s = statement_from_file(CAMT.format(end="1215.50").encode(), "vypis.xml", "")
    assert s.verified and (s.start, s.end, s.iban) == (date(2026, 12, 1), date(2026, 12, 31), "SK3109000000005123456789")
    out, inc = s.payments
    assert (out.amount, out.day, out.party, out.vs, out.iban) == (D("-84.50"), date(2026, 12, 12), "Orange Slovensko, a.s.", "2026117", "SK0211000000002628000000")
    assert (inc.amount, inc.party) == (D("300.00"), "Stavby Javor")


def test_statement_with_wrong_balance_is_not_verified():
    assert not statement_from_file(CAMT.format(end="999.00").encode(), "vypis.xml", "").verified


def test_csv_statement():
    csv = ("Dátum zaúčtovania;Suma;Mena;Názov protistrany;IBAN protistrany;Variabilný symbol;Poznámka\n"
           "12.12.2026;-84,50;EUR;Orange Slovensko, a.s.;SK02 1100 0000 0026 2800 0000;0002026117;faktúra\n"
           "15.12.2026;1 300,00;EUR;Stavby Javor;;55;\n").encode("cp1250")
    s = statement_from_file(csv, "pohyby.csv", "")
    assert s.verified and [(p.amount, p.vs) for p in s.payments] == [(D("-84.50"), "2026117"), (D("1300.00"), "55")]


def test_csv_that_is_not_a_statement():
    assert statement_from_file(b"meno;telefon\nJan;0900\n", "kontakty.csv", "") is None


PDF = """VYPIS Z UCTU 12/2026
Obdobie: 1.12.2026 - 31.12.2026
Pociatocny zostatok 1 000,00 EUR
12.12.2026 Orange Slovensko, a.s. VS 2026117 -84,50
15.12.2026 Stavby Javor s.r.o. VS 55 +300,00
31.12.2026 Poplatok za vedenie uctu -5,00
Konecny zostatok 1 210,50 EUR"""


def test_pdf_text_statement_is_trusted_only_when_balance_fits():
    s = statement_from_file(b"", "vypis.pdf", PDF)
    assert s.verified and [p.amount for p in s.payments] == [D("-84.50"), D("300.00"), D("-5.00")]
    assert s.payments[0].party == "Orange Slovensko, a.s." and s.payments[0].vs == "2026117"
    assert (s.start, s.end) == (date(2026, 12, 1), date(2026, 12, 31))
    assert statement_from_file(b"", "vypis.pdf", PDF.replace("1 210,50", "1 999,00")) is None  # pravidlá nestačia, číta AI
    assert statement_from_file(b"", "vypis.pdf", "Vypis z uctu\nKonecny zostatok 1304,00 EUR") is None


def test_ai_statement():
    ai = {"account_iban": "SK31 0900 0000 0051 2345 6789", "from": "2026-12-01", "to": "2026-12-31", "opening_balance": "1000,00", "closing_balance": "915,50",
          "transactions": [{"date": "2026-12-12", "amount": "-84,50", "currency": "EUR", "counterparty": "Orange", "iban": "", "vs": "", "note": ""}]}
    assert statement_from_ai(ai).verified
    assert not statement_from_ai({**ai, "closing_balance": "900,00"}).verified  # vynechaná platba
    assert not statement_from_ai({**ai, "closing_balance": ""}).verified
    assert statement_from_ai({**ai, "transactions": [{**ai["transactions"][0], "date": "?"}]}) is None


@pytest.mark.parametrize("p, expected", [
    (dict(party="", note="Poplatok za vedenie účtu"), "netreba"),
    (dict(party="Licencie s.r.o.", iban="SK02", note="licenčný poplatok"), None),
    (dict(party="Sociálna poisťovňa", iban="SK02"), "netreba"),
    (dict(party="DÔVERA zdravotná poisťovňa, a. s."), "netreba"),
    (dict(party="Ján Malý", note="mzda 11/2026"), "netreba"),
    (dict(party="Kvety Lipa, s. r. o.", note="prevod"), "netreba"),
    (dict(party="", note="Výber z bankomatu"), "netreba"),
    (dict(party="Neznáma inštitúcia", iban="SK1281800000007000123456"), "na_kontrolu"),
    (dict(party="Orange Slovensko, a.s."), None),
])
def test_payments_without_invoice(p, expected):
    got = needs_no_invoice(Payment(amount=D("-10"), day=date(2026, 12, 1), **p), CLIENT)
    assert (got[0] if got else None) == expected


def test_refund_is_not_chased_as_issued_invoice():
    assert needs_no_invoice(Payment(amount=D("20"), day=date(2026, 12, 1), party="Alza", note="vrátenie platby"), CLIENT)[0] == "na_kontrolu"


def test_same_party():
    assert same_party("ORANGE SLOVENSKO A.S. BRATISLAVA", "Orange Slovensko, a.s.")
    assert same_party("Test Velkoobchod s.r.o.", "TEST VEĽKOOBCHOD")
    assert not same_party("Lidl Slovenská republika", "Tesco Stores Slovenská republika")
    assert not same_party("", "Orange")


def pay(amount, day=12, **k):
    return Payment(amount=D(amount), day=date(2026, 12, day), **k)


def doc(id, amount, day=10, key="pf", **k):
    return Doc(id=id, key=key, amount=None if amount is None else D(amount), day=date(2026, 12, day), **k)


def results(pays, docs):
    return [(r.status, r.doc_id) for r in match(pays, docs, CLIENT)]


def test_ten_payments_two_invoices_leaves_eight_missing():
    pays = [pay(f"-{10 + i}.00", party=f"Dodavatel{i}", vs=str(100 + i)) for i in range(10)]
    docs = [doc("a", "10.00", vs="100"), doc("b", "13.00", vs="103")]
    got = results(pays, docs)
    assert got[0] == ("sparovane", "a") and got[3] == ("sparovane", "b")
    assert [g[0] for g in got].count("chyba") == 8


def test_card_payment_matches_by_amount_and_name():
    assert results([pay("-42.90", party="OMV 2411 BRATISLAVA")], [doc("a", "42.90", key="pk", supplier="OMV Slovensko, s.r.o.")]) == [("sparovane", "a")]


def test_amount_alone_is_only_a_suggestion():
    assert results([pay("-42.90", party="Firma A")], [doc("a", "42.90", supplier="Celkom Iná")]) == [("na_kontrolu", "a")]


def test_same_amount_every_month_with_other_symbol_is_not_paired_alone():
    p = pay("-30.00", party="Orange Slovensko", vs="2026120")
    assert results([p], [doc("nov", "30.00", supplier="Orange Slovensko", vs="2026110")]) == [("na_kontrolu", "nov")]


def test_symbol_with_other_amount_goes_to_office():
    assert results([pay("-50.00", vs="117")], [doc("a", "100.00", vs="117")]) == [("na_kontrolu", "a")]


def test_one_invoice_covers_one_payment_and_duplicate_invoice_does_not_help():
    pays = [pay("-30.00", 5, party="Orange", vs="7"), pay("-30.00", 6, party="Orange", vs="7")]
    a, b = doc("a", "30.00", vs="7", supplier="Orange", number="7"), doc("b", "30.00", vs="7", supplier="Orange", number="7")
    assert sorted(r[0] for r in results(pays, [a, b])) == ["chyba", "sparovane"]


def test_direction():
    assert results([pay("300.00", vs="55")], [doc("in", "300.00", key="pf", vs="55")]) == [("chyba", None)]
    assert results([pay("300.00", vs="55")], [doc("out", "300.00", key="vf", number="55")]) == [("sparovane", "out")]


def test_waiting_or_unreadable_invoice_blocks_chasing():
    assert results([pay("-30.00", vs="7")], [doc("w", "30.00", vs="7", accepted=False)]) == [("na_kontrolu", "w")]
    got = match([pay("-30.00", vs="7")], [doc("u", None)], CLIENT)[0]
    assert got.status == "na_kontrolu" and "prečítať" in got.reason


def test_invoice_issued_long_after_or_before_does_not_match():
    p = pay("-30.00", party="Orange")
    old = Doc(id="o", key="pf", amount=D("30.00"), day=date(2026, 3, 1), supplier="Orange")
    assert results([p], [old]) == [("chyba", None)]


def test_invoice_data_from_text_and_ai():
    text = "FAKTURA c. 2026-0117\nDodavatel: Test Velkoobchod s.r.o., ICO: 99000002\nOdberatel: Kvety Lipa s.r.o., ICO: 99000001\n" \
           "Variabilny symbol: 20260117\nDatum vystavenia: 10.12.2026\nSpolu bez DPH 200,00 EUR\nSpolu na uhradu: 246,00 EUR"
    d = invoice_data(text, None)
    assert d == {"suma": "246.00", "cislo": "2026-0117", "vs": "20260117", "dodavatel": "Test Velkoobchod s.r.o.", "odberatel": "Kvety Lipa s.r.o.",
                 "iban": "", "datum": "2026-12-10"}
    d = invoice_data("", {"total": "1 284,60 €", "number": "12", "supplier_name": "X", "issue_date": "9. 12. 2026"})
    assert (d["suma"], d["cislo"], d["dodavatel"], d["datum"]) == ("1284.60", "12", "X", "2026-12-09")
    assert invoice_data("nič", None)["suma"] is None


def test_isdoc_amount():
    x = '<Invoice xmlns="http://isdoc.cz/namespace/2013"><ID>77</ID><LegalMonetaryTotal><TaxInclusiveAmount>120.0</TaxInclusiveAmount><PayableAmount>100.00</PayableAmount></LegalMonetaryTotal></Invoice>'
    d = invoice_data(x, None)
    assert d["suma"] == "100.00" and d["cislo"] == "77"


def test_resent_statement_adds_nothing_twice():
    a, b = pay("-30.00", vs="7"), pay("-30.00", vs="7")
    assert subtract_known([a, b], [(a.day, D("-30.00"), "7")]) == [b]
    assert subtract_known([a, b], [(a.day, D("-30.00"), "7")] * 2) == []
