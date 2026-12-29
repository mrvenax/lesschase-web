"""LessChase – AI vrstva. Jedno rozhranie, vymeniteľný poskytovateľ (Google Gemini alebo Anthropic Claude).

Výber poskytovateľa (premenné prostredia):
  LESSCHASE_AI_PROVIDER  gemini | anthropic   (bez nastavenia: gemini, ak je GEMINI_API_KEY, inak anthropic)
  GEMINI_API_KEY         kľúč z Google AI Studio
  ANTHROPIC_API_KEY      kľúč z Claude Console
  LESSCHASE_AI_MODEL     voliteľné: názov modelu (predvolene gemini-3.5-flash-lite / claude-haiku-5-5)
"""
from __future__ import annotations

import base64
import json
import os
import time

DOC_MIMES = ("application/pdf", "image/jpeg", "image/png", "image/webp")


class AIUnavailable(Exception):
    """Limit požiadaviek alebo výpadok – pracovník pokračuje bez AI."""


# ---------- schémy odpovedí ----------
DOC_SCHEMA = {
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
        "period_sure": {"type": "boolean", "description": "true, len ak mesiac jasne vyplýva z dátumu alebo obdobia uvedeného na doklade"},
    },
    "required": ["doc_type", "doc_type_sure", "summary", "supplier_name", "supplier_ico", "customer_name",
                 "customer_ico", "number", "issue_date", "delivery_date", "due_date", "total", "vat", "period", "period_sure"],
    "additionalProperties": False,
}

MSG_SCHEMA = {
    "type": "object",
    "properties": {
        "intent": {"type": "string", "enum": ["slubuje_poslat", "poslal_inak", "netreba", "otazka", "ine"]},
        "promised_date": {"type": "string", "description": "YYYY-MM-DD, dokedy klient sľúbil podklady poslať, inak prázdne"},
        "not_needed": {"type": "array", "items": {"type": "string"},
                       "description": "kľúče typov podkladov, ktoré klient tento mesiac nemá"},
        "summary": {"type": "string", "description": "jedna veta po slovensky, čo klient napísal"},
        "needs_office": {"type": "boolean", "description": "true, ak musí odpovedať alebo rozhodnúť človek v kancelárii"},
        "question_for_office": {"type": "string", "description": "krátka otázka pre správcu, ak needs_office"},
    },
    "required": ["intent", "promised_date", "not_needed", "summary", "needs_office", "question_for_office"],
    "additionalProperties": False,
}


RULE_SCHEMA = {
    "type": "object",
    "properties": {
        "timing": {"type": "boolean", "description": "true, len ak pravidlo hovorí, že sa niečo nemá urgovať pred určitým dňom v mesiaci"},
        "from_day": {"type": "integer", "description": "prvý deň v mesiaci (1 až 31), keď sa už urgovať smie; 0, ak to pravidlo neurčuje"},
        "all_clients": {"type": "boolean", "description": "true, len ak pravidlo platí pre všetkých klientov"},
        "clients": {"type": "array", "items": {"type": "string"}, "description": "presné názvy zo zoznamu klientov, ktorých sa pravidlo týka"},
        "doc_types": {"type": "array", "items": {"type": "string"}, "description": "kľúče podkladov, ktorých sa týka; prázdne = všetky"},
    },
    "required": ["timing", "from_day", "all_clients", "clients", "doc_types"],
    "additionalProperties": False,
}


def rule_prompt(rule, clients, types) -> str:
    return (
        "Si LessChase, AI zamestnanec slovenskej účtovnej kancelárie. Prečítaj pravidlo z pracovnej príručky a urči, "
        "či posúva termín, odkedy sa smie klient urgovať o podklady.\n"
        "Príklad: 'Firma X posiela výpisy až 10. deň, neurguj ich skôr' = timing true, from_day 10, clients [Firma X], doc_types [bv].\n"
        "Ak pravidlo nehovorí o dni v mesiaci, timing je false. Nič si nedomýšľaj.\n"
        f"Klienti: {'; '.join(clients) or 'žiadni'}.\nTypy podkladov: {', '.join(f'{t.key} = {t.label}' for t in types)}.\n\nPravidlo: {rule[:1000]}"
    )


def handbook_text(handbook: list[str]) -> str:
    if not handbook:
        return ""
    return "\nPracovná príručka kancelárie (dodržiavaj ju):\n" + "\n".join(f"- {h}" for h in handbook[:60]) + "\n"


def doc_prompt(types, handbook) -> str:
    kinds = ", ".join(f"{t.key} = {t.label}" for t in types)
    return (
        "Si LessChase, AI zamestnanec slovenskej účtovnej kancelárie. Prečítaj priložený doklad a vyplň údaje. "
        f"Typ podkladu vyber z: {kinds}; ak nesedí žiadny, napíš 'iny'. "
        "IČO píš bez medzier (8 číslic). Dátumy ako D. M. RRRR. Sumy s menou, napr. 1 284,60 €. "
        "Obdobie je mesiac, za ktorý doklad patrí do účtovníctva (pri faktúre dátum dodania, pri výpise obdobie výpisu). "
        "Čo na doklade nie je, nechaj prázdne. summary = jedna krátka veta po slovensky." + handbook_text(handbook)
    )


def msg_prompt(text, subject, client_name, missing, types, today, handbook) -> str:
    kinds = ", ".join(f"{t.key} = {t.label}" for t in types)
    return (
        "Si LessChase, AI zamestnanec slovenskej účtovnej kancelárie. Klient poslal e-mail bez dokladu. "
        "Urči, čo chce povedať.\n"
        "- slubuje_poslat: sľubuje poslať podklady neskôr (vyplň promised_date, ak uviedol deň; 'v piatok' prepočítaj od dnešného dátumu)\n"
        "- poslal_inak: tvrdí, že podklady už poslal alebo priniesol inak\n"
        "- netreba: niektoré podklady tento mesiac nemá (vyplň not_needed kľúčmi)\n"
        "- otazka: pýta sa niečo kancelárie\n- ine: nič z toho\n"
        "needs_office = true pri otázke, sťažnosti, poslal_inak alebo čomkoľvek, čo musí posúdiť človek.\n"
        "needs_office = false, ak klient len sľubuje poslať podklady alebo oznamuje, že niečo tento mesiac nemá: to vybavíš sám a kanceláriu sa nepýtaš.\n"
        f"Dnes je {today.isoformat()} ({['pondelok','utorok','streda','štvrtok','piatok','sobota','nedeľa'][today.weekday()]}).\n"
        f"Typy podkladov: {kinds}.\nKlient: {client_name}. Chýba mu: {', '.join(missing) or 'nič'}.\n"
        + handbook_text(handbook)
        + f"\nPredmet: {subject}\nText e-mailu:\n{text[:4000]}"
    )


# ---------- Gemini ----------
def to_gemini_schema(s):
    """JSON Schema → formát responseSchema (OpenAPI podmnožina)."""
    if isinstance(s, dict):
        out = {}
        for k, v in s.items():
            if k == "additionalProperties":
                continue
            if k == "type" and isinstance(v, str):
                out[k] = v.upper()
            else:
                out[k] = to_gemini_schema(v)
        return out
    if isinstance(s, list):
        return [to_gemini_schema(x) for x in s]
    return s


class GeminiAI:
    provider = "gemini"
    URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"

    def __init__(self, key: str, model: str = "", session=None, pause: float = 4.5):
        import requests
        self.key = key
        self.model = model or "gemini-3.5-flash-lite"
        self.s = session or requests.Session()
        self.pause = pause  # bezplatná úroveň: ~15 požiadaviek za minútu
        self._last = 0.0

    retry = (5, 15)  # sekundy pred ďalším pokusom

    def _call(self, parts, schema):
        wait = self._last + self.pause - time.monotonic()
        if wait > 0:
            time.sleep(wait)
        self._last = time.monotonic()
        body = {"contents": [{"role": "user", "parts": parts}],
                "generationConfig": {"responseMimeType": "application/json", "responseSchema": to_gemini_schema(schema),
                                     "temperature": 0.1}}
        for delay in (*self.retry, None):
            r = self.s.post(self.URL.format(model=self.model), json=body, timeout=120,
                            headers={"x-goog-api-key": self.key, "Content-Type": "application/json"})
            # 5xx je krátke preťaženie u Googlu; pri 429 (limit) opakovanie nepomôže
            if delay is None or r.status_code not in (500, 502, 503, 504):
                break
            time.sleep(delay)
        self._last = time.monotonic()
        if r.status_code in (429, 500, 502, 503, 504):
            raise AIUnavailable(f"Gemini {r.status_code}")
        if r.status_code >= 300:
            raise RuntimeError(f"Gemini {r.status_code}: {r.text[:300]}")
        data = r.json()
        cand = (data.get("candidates") or [{}])[0]
        text = "".join(p.get("text", "") for p in (cand.get("content") or {}).get("parts", []))
        return json.loads(text) if text.strip() else None

    def read_document(self, data: bytes, mime: str, filename: str, types, handbook=()) -> dict | None:
        if filename.lower().endswith(".pdf"):
            mime = "application/pdf"
        if mime not in DOC_MIMES:
            return None
        parts = [{"inline_data": {"mime_type": mime, "data": base64.b64encode(data).decode()}},
                 {"text": doc_prompt(types, list(handbook))}]
        return self._call(parts, DOC_SCHEMA)

    def read_message(self, text, subject, client_name, missing, types, today, handbook=()) -> dict | None:
        return self._call([{"text": msg_prompt(text, subject, client_name, missing, types, today, list(handbook))}], MSG_SCHEMA)

    def read_rule(self, rule, clients, types) -> dict | None:
        return self._call([{"text": rule_prompt(rule, clients, types)}], RULE_SCHEMA)


# ---------- Anthropic Claude ----------
class ClaudeAI:
    provider = "anthropic"

    def __init__(self, key: str, model: str = ""):
        import anthropic
        self.client = anthropic.Anthropic(api_key=key)
        self.model = model or "claude-haiku-5-5"

    def _call(self, content, schema):
        import anthropic
        try:
            resp = self.client.messages.create(
                model=self.model, max_tokens=4000, messages=[{"role": "user", "content": content}],
                output_config={"effort": "low", "format": {"type": "json_schema", "schema": schema}},
            )
        except (anthropic.RateLimitError, anthropic.APIConnectionError, anthropic.InternalServerError) as e:
            raise AIUnavailable(repr(e))
        if resp.stop_reason == "refusal":
            return None
        text = next((b.text for b in resp.content if b.type == "text"), "")
        return json.loads(text) if text else None

    def read_document(self, data, mime, filename, types, handbook=()):
        b64 = base64.b64encode(data).decode()
        if mime == "application/pdf" or filename.lower().endswith(".pdf"):
            block = {"type": "document", "source": {"type": "base64", "media_type": "application/pdf", "data": b64}}
        elif mime in ("image/jpeg", "image/png", "image/webp", "image/gif"):
            block = {"type": "image", "source": {"type": "base64", "media_type": mime, "data": b64}}
        else:
            return None
        return self._call([block, {"type": "text", "text": doc_prompt(types, list(handbook))}], DOC_SCHEMA)

    def read_message(self, text, subject, client_name, missing, types, today, handbook=()):
        return self._call([{"type": "text", "text": msg_prompt(text, subject, client_name, missing, types, today, list(handbook))}], MSG_SCHEMA)

    def read_rule(self, rule, clients, types):
        return self._call([{"type": "text", "text": rule_prompt(rule, clients, types)}], RULE_SCHEMA)


def from_env(env=os.environ):
    provider = (env.get("LESSCHASE_AI_PROVIDER") or "").strip().lower()
    gkey, akey = env.get("GEMINI_API_KEY", "").strip(), env.get("ANTHROPIC_API_KEY", "").strip()
    model = env.get("LESSCHASE_AI_MODEL", "").strip()
    if not provider:
        provider = "gemini" if gkey else "anthropic" if akey else ""
    if provider == "gemini" and gkey:
        return GeminiAI(gkey, model)
    if provider == "anthropic" and akey:
        return ClaudeAI(akey, model)
    return None
