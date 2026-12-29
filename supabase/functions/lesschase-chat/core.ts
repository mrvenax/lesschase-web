// LessChase – jadro rozhovoru s AI zamestnancom. Bez závislostí, aby sa dalo testovať samostatne.

export type DocType = { id: string; key: string; label: string };
export type Client = { id: string; name: string; email: string; ico: string; reminders_paused_until: string | null };
export type Req = { client_id: string; doc_type_id: string; status: string; return_reason: string };
export type Payment = { client_id: string; amount: number; status: string; text: string };
export type Office = { id: string; name: string; reminder_mode: string; deadline_day: number };
export type Question = { id: string; text: string; created_at: string };
export type ChatMsg = { role: "user" | "assistant"; content: string };
export type Snapshot = {
  office: Office; period: string; today: string; userName: string;
  types: DocType[]; clients: Client[]; reqs: Req[]; questions: Question[];
  handbook: string[]; history: ChatMsg[]; events: { text: string; created_at: string; client_id: string | null }[];
  drafts: number;
  payments?: Payment[]; // platby z výpisu, ku ktorým nemáme istú faktúru
};
export interface Db {
  setRequirement(clientId: string, docTypeId: string, period: string, status: string): Promise<void>;
  pauseReminders(clientId: string, until: string | null, reason: string): Promise<void>;
  remember(rule: string): Promise<void>;
  prepareReminders(period: string, clientId: string | null): Promise<number>;
  setMode(mode: string): Promise<void>;
}
export type Action = { tool: string; ok: boolean; text: string };
export type ToolCall = { name: string; args: Record<string, unknown>; signature?: string };
export type Turn = { text: string; calls: ToolCall[] };
// Model dostane celú konverzáciu (vrátane výsledkov nástrojov) a vráti text alebo volania nástrojov.
export type Model = (system: string, convo: ConvoItem[], tools: ToolDef[]) => Promise<Turn>;
export type ConvoItem =
  | { role: "user" | "assistant"; text: string }
  | { role: "assistant"; calls: ToolCall[] }
  | { role: "tool"; results: { name: string; result: Record<string, unknown> }[] };
export type ToolDef = { name: string; description: string; parameters: Record<string, unknown> };

const MON = ["január", "február", "marec", "apríl", "máj", "jún", "júl", "august", "september", "október", "november", "december"];
export const pLabel = (p: string) => `${MON[+p.slice(5) - 1]} ${p.slice(0, 4)}`;
const sk = (d: string) => { const [y, m, dd] = d.slice(0, 10).split("-"); return `${+dd}. ${+m}. ${y}`; };
export const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
  .replace(/\b(s\.?\s?r\.?\s?o\.?|a\.?\s?s\.?|spol\.?|ing\.?|mudr\.?)\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim();

export function findClient(clients: Client[], q: string): Client | null {
  const n = norm(q);
  if (!n) return null;
  const exact = clients.find((c) => norm(c.name) === n);
  if (exact) return exact;
  const hits = clients.filter((c) => norm(c.name).includes(n) || n.includes(norm(c.name)));
  if (hits.length === 1) return hits[0];
  const words = n.split(" ").filter((w) => w.length > 2);
  const scored = clients.map((c) => ({ c, s: words.filter((w) => norm(c.name).split(" ").some((x) => x.startsWith(w))).length }))
    .filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
  if (scored.length && (scored.length === 1 || scored[0].s > scored[1].s)) return scored[0].c;
  return null;
}

export function findType(types: DocType[], q: string): DocType | null {
  const n = norm(q);
  return types.find((t) => t.key === q) || types.find((t) => norm(t.label) === n) ||
    types.find((t) => norm(t.label).includes(n) || n.includes(norm(t.label).split(" ")[0].slice(0, 6))) || null;
}

export const TOOLS: ToolDef[] = [
  {
    name: "nastav_podklad",
    description: "Zmení stav jedného podkladu klienta za obdobie: prijate (prišiel), chyba (chýba), netreba (tento mesiac netreba).",
    parameters: { type: "object", properties: {
      klient: { type: "string", description: "názov klienta" },
      podklad: { type: "string", description: "kľúč alebo názov typu podkladu" },
      stav: { type: "string", enum: ["prijate", "chyba", "netreba"] },
      obdobie: { type: "string", description: "YYYY-MM, predvolene aktuálne obdobie" },
    }, required: ["klient", "podklad", "stav"] },
  },
  {
    name: "pozastav_urgencie",
    description: "Pozastaví urgencie klientovi do dátumu (YYYY-MM-DD). Prázdny dátum urgencie znova zapne.",
    parameters: { type: "object", properties: {
      klient: { type: "string" }, do_datumu: { type: "string" }, dovod: { type: "string" },
    }, required: ["klient", "do_datumu"] },
  },
  {
    name: "zapamataj_si",
    description: "Uloží trvalé pravidlo do pracovnej príručky kancelárie (ako postupovať, výnimky klientov, tón komunikácie).",
    parameters: { type: "object", properties: { pravidlo: { type: "string", description: "jedna jasná veta" } }, required: ["pravidlo"] },
  },
  {
    name: "priprav_urgencie",
    description: "Hneď pripraví urgencie (koncepty na schválenie) klientom, ktorým chýbajú podklady. Bez klienta pre všetkých.",
    parameters: { type: "object", properties: { klient: { type: "string" } }, required: [] },
  },
  {
    name: "nastav_rezim_urgencii",
    description: "Prepne, ako sa posielajú urgencie: vypnute, schvalit (správca schvaľuje každú), automaticky (LessChase posiela sám).",
    parameters: { type: "object", properties: { rezim: { type: "string", enum: ["vypnute", "schvalit", "automaticky"] } }, required: ["rezim"] },
  },
];

export function systemPrompt(s: Snapshot): string {
  const typeById = new Map(s.types.map((t) => [t.id, t]));
  const lines: string[] = [];
  let complete = 0;
  for (const c of s.clients) {
    const rs = s.reqs.filter((r) => r.client_id === c.id);
    if (!rs.length) continue;
    const miss = rs.filter((r) => ["chyba", "ciastocne", "vratene"].includes(r.status));
    if (!miss.length) { complete++; continue; }
    const items = miss.map((r) => (typeById.get(r.doc_type_id)?.label || "?").toLowerCase() + (r.status === "vratene" ? ` (vrátené: ${r.return_reason})` : r.status === "ciastocne" ? " (čiastočne, úplnosť ešte nie je potvrdená)" : ""));
    const pause = c.reminders_paused_until && c.reminders_paused_until >= s.today ? `; urgencie pozastavené do ${sk(c.reminders_paused_until)}` : "";
    const pays = (s.payments || []).filter((p) => p.client_id === c.id);
    const noInv = pays.filter((p) => p.status === "chyba"), check = pays.length - noInv.length;
    const detail = (noInv.length ? `; platby bez faktúry (${noInv.length}): ${noInv.slice(0, 8).map((p) => `${p.amount < 0 ? "odoslaná" : "prijatá"} ${p.text}`).join(" | ")}${noInv.length > 8 ? " a ďalšie" : ""}` : "") +
      (check ? `; platby na kontrolu kanceláriou v časti Platby: ${check}` : "");
    lines.push(`- ${c.name}: chýba ${items.join(", ")}${detail}${pause}`);
  }
  const withReq = s.clients.filter((c) => s.reqs.some((r) => r.client_id === c.id)).length;
  const mode = { vypnute: "vypnuté", schvalit: "správca schvaľuje každú urgenciu", automaticky: "LessChase posiela urgencie sám" }[s.office.reminder_mode] || s.office.reminder_mode;
  const clientName = new Map(s.clients.map((c) => [c.id, c.name]));
  return [
    `Si LessChase, AI zamestnanec účtovnej kancelárie ${s.office.name}. Staráš sa o zber podkladov od klientov: sleduješ, čo prišlo a čo chýba, urguješ klientov a pýtaš sa správcu, keď si nie si istý.`,
    `Hovoríš s používateľom ${s.userName}. Odpovedaj po slovensky, stručne a vecne ako skúsený kolega. Žiadne frázy. Konkrétne mená, počty a dátumy.`,
    "Prijaté a vydané faktúry sú úplné, až keď má každá platba z bankového výpisu faktúru. Kým výpis nemáš, úplnosť nepoznáš a povedz to.",
    "Keď ťa požiada o zmenu, použi nástroj a potom povedz, čo si urobil. Keď ti vysvetľuje postup alebo výnimku, ulož ju nástrojom zapamataj_si.",
    "Nevymýšľaj si údaje, ktoré nižšie nie sú. Ak niečo nevieš alebo to neumožňujú nástroje, povedz to otvorene.",
    `Dnes je ${sk(s.today)}. Aktuálne obdobie: ${pLabel(s.period)} (kľúč ${s.period}). Termín podkladov: ${s.office.deadline_day}. deň nasledujúceho mesiaca.`,
    `Režim urgencií: ${mode}. Konceptov urgencií na schválenie: ${s.drafts}.`,
    `Typy podkladov: ${s.types.map((t) => `${t.key} = ${t.label}`).join(", ")}.`,
    `Stav za ${pLabel(s.period)}: kompletní ${complete} z ${withReq} klientov.`,
    lines.length ? `Klienti, ktorým niečo chýba:\n${lines.join("\n")}` : "Nikomu nič nechýba.",
    `Všetci klienti: ${s.clients.map((c) => c.name).join("; ") || "zatiaľ žiadni"}.`,
    s.questions.length ? `Otvorené otázky pre správcu (${s.questions.length}):\n${s.questions.map((q) => "- " + q.text).join("\n")}` : "Otvorené otázky: žiadne.",
    s.handbook.length ? `Pracovná príručka kancelárie:\n${s.handbook.map((h) => "- " + h).join("\n")}` : "Pracovná príručka je zatiaľ prázdna.",
    s.events.length ? `Posledné udalosti:\n${s.events.slice(0, 20).map((e) => `- ${sk(e.created_at)}${e.client_id ? " " + (clientName.get(e.client_id) || "") : ""}: ${e.text}`).join("\n")}` : "",
  ].filter(Boolean).join("\n\n");
}

async function runTool(s: Snapshot, db: Db, call: ToolCall): Promise<{ result: Record<string, unknown>; action: Action }> {
  const a = call.args || {};
  const str = (k: string) => String(a[k] ?? "").trim();
  const fail = (text: string) => ({ result: { ok: false, chyba: text }, action: { tool: call.name, ok: false, text } });
  const okr = (text: string, extra: Record<string, unknown> = {}) => ({ result: { ok: true, ...extra, vysledok: text }, action: { tool: call.name, ok: true, text } });
  const needClient = () => {
    const c = findClient(s.clients, str("klient"));
    if (!c) throw new Error(`Klienta „${str("klient")}“ som nenašiel. Spresni názov.`);
    return c;
  };
  try {
    switch (call.name) {
      case "nastav_podklad": {
        const c = needClient();
        const t = findType(s.types, str("podklad"));
        if (!t) return fail(`Typ podkladu „${str("podklad")}“ nepoznám.`);
        const st = str("stav");
        if (!["prijate", "chyba", "netreba"].includes(st)) return fail("Neplatný stav.");
        const per = /^\d{4}-(0[1-9]|1[0-2])$/.test(str("obdobie")) ? str("obdobie") : s.period;
        await db.setRequirement(c.id, t.id, per, st);
        const r = s.reqs.find((x) => x.client_id === c.id && x.doc_type_id === t.id);
        if (r && per === s.period) r.status = st;
        return okr(`${c.name}: ${t.label.toLowerCase()} za ${pLabel(per)} = ${{ prijate: "prijaté", chyba: "chýba", netreba: "netreba" }[st]}`);
      }
      case "pozastav_urgencie": {
        const c = needClient();
        const d = str("do_datumu");
        if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) return fail("Dátum musí byť v tvare RRRR-MM-DD.");
        await db.pauseReminders(c.id, d || null, str("dovod"));
        c.reminders_paused_until = d || null;
        return okr(d ? `${c.name}: urgencie pozastavené do ${sk(d)}` : `${c.name}: urgencie znova zapnuté`);
      }
      case "zapamataj_si": {
        const r = str("pravidlo");
        if (r.length < 5) return fail("Pravidlo je prázdne.");
        await db.remember(r.slice(0, 500));
        s.handbook.push(r);
        return okr(`Zapamätané: ${r}`);
      }
      case "priprav_urgencie": {
        const c = str("klient") ? needClient() : null;
        const n = await db.prepareReminders(s.period, c ? c.id : null);
        return okr(n ? `Pripravené koncepty urgencií: ${n}. Čakajú na schválenie v časti Urgencie.` : "Nikomu netreba pripravovať novú urgenciu.", { pocet: n });
      }
      case "nastav_rezim_urgencii": {
        const m = str("rezim");
        if (!["vypnute", "schvalit", "automaticky"].includes(m)) return fail("Neplatný režim.");
        await db.setMode(m);
        s.office.reminder_mode = m;
        return okr({ vypnute: "Urgencie vypnuté", schvalit: "Urgencie budú čakať na schválenie", automaticky: "Urgencie budem posielať sám" }[m]!);
      }
    }
    return fail(`Neznámy nástroj ${call.name}`);
  } catch (e) {
    return fail(e instanceof Error ? e.message : String(e));
  }
}

export async function chat(s: Snapshot, db: Db, model: Model, message: string): Promise<{ reply: string; actions: Action[] }> {
  const system = systemPrompt(s);
  const convo: ConvoItem[] = s.history.slice(-12).map((m) => ({ role: m.role, text: m.content }));
  convo.push({ role: "user", text: message });
  const actions: Action[] = [];
  for (let i = 0; i < 5; i++) {
    const turn = await model(system, convo, TOOLS);
    if (!turn.calls.length) return { reply: turn.text.trim() || "Hotovo.", actions };
    convo.push({ role: "assistant", calls: turn.calls });
    const results = [];
    for (const call of turn.calls.slice(0, 10)) {
      const { result, action } = await runTool(s, db, call);
      actions.push(action);
      results.push({ name: call.name, result });
    }
    convo.push({ role: "tool", results });
  }
  return { reply: actions.map((a) => a.text).join(". ") || "Nepodarilo sa mi to dokončiť.", actions };
}

// Odpoveď bez AI (kľúč ešte nie je nastavený alebo je AI preťažená).
export function fallback(s: Snapshot, why: string): string {
  const typeById = new Map(s.types.map((t) => [t.id, t]));
  const miss = s.clients.map((c) => ({ c, m: s.reqs.filter((r) => r.client_id === c.id && ["chyba", "ciastocne", "vratene"].includes(r.status)) }))
    .filter((x) => x.m.length);
  const top = miss.slice(0, 8).map((x) => `- ${x.c.name}: ${x.m.map((r) => (typeById.get(r.doc_type_id)?.label || "?").toLowerCase() + (r.status === "ciastocne" ? " (čiastočne)" : "")).join(", ")}`);
  return `${why}\n\nZa ${pLabel(s.period)} chýbajú podklady ${miss.length} klientom.` + (top.length ? "\n" + top.join("\n") : "") +
    (s.questions.length ? `\n\nNa vaše rozhodnutie čaká ${s.questions.length} ${s.questions.length === 1 ? "otázka" : "otázok"}.` : "");
}

// ---------- poskytovatelia AI ----------
type Fetch = typeof fetch;
export class AIBusy extends Error {}

function geminiSchema(x: unknown): unknown {
  if (Array.isArray(x)) return x.map(geminiSchema);
  if (x && typeof x === "object") {
    const o: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(x)) o[k] = k === "type" && typeof v === "string" ? v.toUpperCase() : geminiSchema(v);
    return o;
  }
  return x;
}

export function geminiModel(key: string, model = "gemini-3.8-flash", f: Fetch = fetch): Model {
  return async (system, convo, tools) => {
    const contents = convo.map((c) => {
      if ("calls" in c) return { role: "model", // Gemini 3 vyžaduje vrátiť podpis volania nástroja, inak požiadavku odmietne (400).
        parts: c.calls.map((k) => ({ functionCall: { name: k.name, args: k.args }, ...(k.signature ? { thoughtSignature: k.signature } : {}) })) };
      if (c.role === "tool") return { role: "user", parts: c.results.map((r) => ({ functionResponse: { name: r.name, response: r.result } })) };
      return { role: c.role === "assistant" ? "model" : "user", parts: [{ text: c.text }] };
    });
    const r = await f(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      signal: AbortSignal.timeout(20000), // preťažený model vie odpovedať až po 2 minútach
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] }, contents,
        tools: [{ functionDeclarations: tools.map((t) => ({ name: t.name, description: t.description, parameters: geminiSchema(t.parameters) })) }],
        generationConfig: { temperature: 0.3 },
      }),
    }).catch((e) => {
      if (e?.name === "TimeoutError") throw new AIBusy(`Gemini ${model}: bez odpovede do 20 s`);
      throw e;
    });
    if (r.status === 429 || r.status >= 500) throw new AIBusy(`Gemini ${model} ${r.status}: ${(await r.text()).slice(0, 300)}`);
    if (!r.ok) throw new Error(`Gemini ${model} ${r.status}: ${(await r.text()).slice(0, 300)}`);
    const data = await r.json();
    const parts = data?.candidates?.[0]?.content?.parts || [];
    return {
      text: parts.filter((p: { text?: string }) => p.text).map((p: { text: string }) => p.text).join(""),
      calls: parts.filter((p: { functionCall?: ToolCall }) => p.functionCall).map((p: { functionCall: ToolCall; thoughtSignature?: string }) =>
        ({ name: p.functionCall.name, args: p.functionCall.args || {}, ...(p.thoughtSignature ? { signature: p.thoughtSignature } : {}) })),
    };
  };
}

export function claudeModel(key: string, model = "claude-haiku-5-5", f: Fetch = fetch): Model {
  return async (system, convo, tools) => {
    let n = 0;
    const ids: string[][] = [];
    const messages = convo.map((c) => {
      if ("calls" in c) {
        const row = c.calls.map(() => `t${++n}`); ids.push(row);
        return { role: "assistant", content: c.calls.map((k, i) => ({ type: "tool_use", id: row[i], name: k.name, input: k.args })) };
      }
      if (c.role === "tool") {
        const row = ids[ids.length - 1] || [];
        return { role: "user", content: c.results.map((r, i) => ({ type: "tool_result", tool_use_id: row[i], content: JSON.stringify(r.result) })) };
      }
      return { role: c.role, content: c.text };
    });
    const r = await f("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model, max_tokens: 2000, system, messages, output_config: { effort: "low" },
        tools: tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters })) }),
    });
    if (r.status === 429 || r.status >= 500) throw new AIBusy(`Claude ${r.status}`);
    if (!r.ok) throw new Error(`Claude ${r.status}: ${(await r.text()).slice(0, 300)}`);
    const data = await r.json();
    const content = data.content || [];
    return {
      text: content.filter((b: { type: string }) => b.type === "text").map((b: { text: string }) => b.text).join(""),
      calls: content.filter((b: { type: string }) => b.type === "tool_use").map((b: { name: string; input: Record<string, unknown> }) => ({ name: b.name, args: b.input || {} })),
    };
  };
}

// Keď je prvý model preťažený alebo má vyčerpaný limit, ten istý krok skúsi ďalší.
export function withBackup(models: Model[]): Model {
  let from = 0; // v rámci jedného rozhovoru sa už nevracia k preťaženému modelu
  return async (system, convo, tools) => {
    for (;;) {
      try { return await models[from](system, convo, tools); } catch (e) {
        if (!(e instanceof AIBusy) || from >= models.length - 1) throw e;
        console.error(e.message);
        from++;
      }
    }
  };
}

export function modelFromEnv(env: (k: string) => string | undefined, f: Fetch = fetch): Model | null {
  const g = (env("GEMINI_API_KEY") || "").trim(), a = (env("ANTHROPIC_API_KEY") || "").trim();
  let p = (env("LESSCHASE_AI_PROVIDER") || "").trim().toLowerCase();
  const m = (env("LESSCHASE_CHAT_MODEL") || "").trim() || undefined;
  if (!p) p = g ? "gemini" : a ? "anthropic" : "";
  if (p === "gemini" && g) return m ? geminiModel(g, m, f) : withBackup([geminiModel(g, undefined, f), geminiModel(g, "gemini-3.5-flash-lite", f)]);
  if (p === "anthropic" && a) return claudeModel(a, m, f);
  return null;
}
