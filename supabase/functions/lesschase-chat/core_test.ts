import { chat, type Db, fallback, findClient, findType, geminiModel, type Model, type Snapshot, systemPrompt, modelFromEnv } from "./core.ts";

const eq = (a: unknown, b: unknown, msg = "") => {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg} očakávané ${JSON.stringify(b)}, je ${JSON.stringify(a)}`);
};
const ok = (v: unknown, msg: string) => { if (!v) throw new Error(msg); };

function snap(): Snapshot {
  return {
    office: { id: "o1", name: "Účtovníctvo Eva", reminder_mode: "schvalit", deadline_day: 15 },
    period: "2026-11", today: "2026-12-09", userName: "Eva",
    types: [{ id: "t1", key: "pf", label: "Prijaté faktúry" }, { id: "t2", key: "bv", label: "Bankový výpis" }, { id: "t3", key: "pk", label: "Pokladničné doklady" }],
    clients: [
      { id: "c1", name: "Novák Stavby s.r.o.", email: "n@x.sk", ico: "1", reminders_paused_until: null },
      { id: "c2", name: "Kvetinárstvo Margaréta", email: "k@x.sk", ico: "2", reminders_paused_until: "2026-12-12" },
      { id: "c3", name: "Pekáreň Lipa s.r.o.", email: "p@x.sk", ico: "3", reminders_paused_until: null },
    ],
    reqs: [
      { client_id: "c1", doc_type_id: "t1", status: "prijate", return_reason: "" },
      { client_id: "c1", doc_type_id: "t2", status: "chyba", return_reason: "" },
      { client_id: "c2", doc_type_id: "t3", status: "vratene", return_reason: "nečitateľné" },
      { client_id: "c3", doc_type_id: "t1", status: "prijate", return_reason: "" },
    ],
    questions: [{ id: "q1", text: "Komu patrí doklad od x@y.sk?", created_at: "2026-12-09T08:00:00Z" }],
    handbook: ["Pekáreň Lipa posiela výpisy vždy až 10. deň."], history: [], events: [], drafts: 2,
  };
}

function fakeDb() {
  const log: string[] = [];
  const db: Db = {
    async setRequirement(c, t, p, s) { log.push(`req ${c} ${t} ${p} ${s}`); },
    async pauseReminders(c, u) { log.push(`pause ${c} ${u}`); },
    async remember(r) { log.push(`rule ${r}`); },
    async prepareReminders(p, c) { log.push(`prep ${p} ${c}`); return 1; },
    async setMode(m) { log.push(`mode ${m}`); },
  };
  return { db, log };
}

Deno.test("hľadanie klienta a typu podkladu", () => {
  const s = snap();
  eq(findClient(s.clients, "Novák")?.id, "c1");
  eq(findClient(s.clients, "novak stavby sro")?.id, "c1");
  eq(findClient(s.clients, "kvetinarstvo")?.id, "c2");
  eq(findClient(s.clients, "Hron"), null);
  eq(findType(s.types, "výpis z banky")?.key ?? findType(s.types, "bankový výpis")?.key, "bv");
  eq(findType(s.types, "pk")?.key, "pk");
});

Deno.test("kontext pre AI obsahuje stav, príručku a otázky", () => {
  const p = systemPrompt(snap());
  ok(p.includes("Novák Stavby s.r.o.: chýba bankový výpis"), "chýbajúci podklad");
  ok(p.includes("vrátené: nečitateľné") && p.includes("pozastavené do 12. 12. 2026"), "vrátené a pozastavené");
  ok(p.includes("kompletní 1 z 3"), "počet kompletných");
  ok(p.includes("Pekáreň Lipa posiela výpisy"), "príručka");
  ok(p.includes("Komu patrí doklad"), "otázky");
  ok(p.includes("Konceptov urgencií na schválenie: 2"), "koncepty");
});

Deno.test("rozhovor s nástrojmi: model zavolá nástroje a dostane výsledky", async () => {
  const seen: unknown[] = [];
  let step = 0;
  const model: Model = async (_sys, convo) => {
    seen.push(JSON.parse(JSON.stringify(convo)));
    step++;
    if (step === 1) {
      return { text: "", calls: [
        { name: "nastav_podklad", args: { klient: "Novák", podklad: "bv", stav: "netreba" } },
        { name: "zapamataj_si", args: { pravidlo: "Novák nemá v decembri výpis, účet zrušil." } },
        { name: "pozastav_urgencie", args: { klient: "Hron", do_datumu: "2026-12-20" } },
      ] };
    }
    return { text: "Hotovo: Novákovi som výpis označil, že netreba, a zapamätal som si to.", calls: [] };
  };
  const { db, log } = fakeDb();
  const s = snap();
  const r = await chat(s, db, model, "Novák už výpis posielať nebude, zrušil účet. A Hronovi pozastav urgencie.");
  eq(log, ["req c1 t2 2026-11 netreba", "rule Novák nemá v decembri výpis, účet zrušil."]);
  eq(r.actions.map((a) => a.ok), [true, true, false]);
  ok(r.actions[2].text.includes("nenašiel"), "neznámy klient vráti chybu modelu");
  ok(r.reply.startsWith("Hotovo"), "záverečná odpoveď");
  const last = seen[1] as { role: string; results?: { result: { ok: boolean } }[] }[];
  eq(last[last.length - 1].role, "tool");
  eq(last[last.length - 1].results!.map((x) => x.result.ok), [true, true, false]);
  eq(s.reqs.find((x) => x.client_id === "c1" && x.doc_type_id === "t2")!.status, "netreba");
});

Deno.test("Gemini: tvar požiadavky a čítanie volania nástroja", async () => {
  let body: Record<string, unknown> = {}, url = "", key = "";
  const f = (async (u: string, init: RequestInit) => {
    url = u; body = JSON.parse(init.body as string); key = (init.headers as Record<string, string>)["x-goog-api-key"];
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ functionCall: { name: "priprav_urgencie", args: {} } }] } }] }));
  }) as typeof fetch;
  const m = geminiModel("K", undefined, f);
  const t = await m("sys", [{ role: "user", text: "ahoj" }, { role: "assistant", calls: [{ name: "x", args: {} }] },
    { role: "tool", results: [{ name: "x", result: { ok: true } }] }], [{ name: "x", description: "d", parameters: { type: "object", properties: { a: { type: "string" } } } }]);
  ok(url.endsWith("gemini-3.8-flash:generateContent") && key === "K", "url a kľúč");
  eq(t.calls, [{ name: "priprav_urgencie", args: {} }]);
  const contents = body.contents as { role: string; parts: Record<string, unknown>[] }[];
  eq(contents.map((c) => c.role), ["user", "model", "user"]);
  ok("functionResponse" in contents[2].parts[0], "výsledok nástroja");
  const decl = (body.tools as { functionDeclarations: { parameters: { type: string } }[] }[])[0].functionDeclarations[0];
  eq(decl.parameters.type, "OBJECT");
});

Deno.test("Gemini preťažená → AIBusy", async () => {
  const f = (async () => new Response("quota", { status: 429 })) as unknown as typeof fetch;
  let thrown = "";
  try { await geminiModel("K", undefined, f)("s", [], []); } catch (e) { thrown = (e as Error).constructor.name; }
  eq(thrown, "AIBusy");
});

Deno.test("odpoveď bez AI ukáže stav", () => {
  const t = fallback(snap(), "AI nie je zapnutá.");
  ok(t.includes("chýbajú podklady 2 klientom") && t.includes("Novák Stavby s.r.o.: bankový výpis") && t.includes("1 otázka"), t);
});

Deno.test("Gemini: podpis volania sa vracia späť a pri limite nastúpi záložný model", async () => {
  const urls: string[] = [], bodies: { contents: { parts: Record<string, unknown>[] }[] }[] = [];
  const f = (async (u: string, init: RequestInit) => {
    urls.push(u.split("/models/")[1]); bodies.push(JSON.parse(init.body as string));
    if (u.includes("gemini-3.8-flash:")) return new Response("quota", { status: 429 });
    const parts = bodies.length === 2 ? [{ functionCall: { name: "priprav_urgencie", args: {} }, thoughtSignature: "SIG" }] : [{ text: "Hotovo." }];
    return new Response(JSON.stringify({ candidates: [{ content: { parts } }] }));
  }) as typeof fetch;
  const m = modelFromEnv((k) => k === "GEMINI_API_KEY" ? "K" : undefined, f)!;
  const r = await chat(snap(), fakeDb().db, m, "Priprav urgencie");
  eq(r.reply, "Hotovo.");
  eq(urls, ["gemini-3.8-flash:generateContent", "gemini-3.5-flash-lite:generateContent", "gemini-3.5-flash-lite:generateContent"]);
  const c = bodies[2].contents;
  eq(c[c.length - 2].parts[0].thoughtSignature, "SIG");
});

Deno.test("Gemini neodpovedá včas → AIBusy", async () => {
  const f = (() => Promise.reject(new DOMException("x", "TimeoutError"))) as unknown as typeof fetch;
  let thrown = "";
  try { await geminiModel("K", undefined, f)("s", [], []); } catch (e) { thrown = (e as Error).constructor.name; }
  eq(thrown, "AIBusy");
});

Deno.test("platby bez faktúry vidí aj rozhovor", () => {
  const s = snap();
  s.reqs[0].status = "ciastocne";
  s.payments = [{ client_id: "c1", amount: -84.5, status: "chyba", text: "84,50 € z 12. 11. Orange" }, { client_id: "c1", amount: -10, status: "na_kontrolu", text: "x" }];
  const p = systemPrompt(s);
  ok(p.includes("prijaté faktúry (čiastočne") && p.includes("platby bez faktúry (1): odoslaná 84,50 € z 12. 11. Orange"), "platba v kontexte");
  ok(p.includes("na kontrolu kanceláriou v časti Platby: 1"), "na kontrolu");
  ok(fallback(s, "").includes("prijaté faktúry (čiastočne)"), "bez AI");
});
