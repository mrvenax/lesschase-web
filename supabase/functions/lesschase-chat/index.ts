// LessChase – serverová funkcia rozhovoru (Supabase Edge Function). Kľúč k AI je len tu na serveri, nie v prehliadači.
import { createClient } from "npm:@supabase/supabase-js@2";
import { AIBusy, chat, type Db, fallback, modelFromEnv, type Office, type Snapshot } from "./core.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });

function defPeriod(d: Date) {
  const x = new Date(d);
  if (x.getDate() <= 20) x.setDate(0);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Len POST" }, 405);
  const auth = req.headers.get("Authorization") || "";
  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("LC_PUBLISHABLE_KEY") || Deno.env.get("SUPABASE_ANON_KEY") || "";
  const sb = createClient(url, anon, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data: u } = await sb.auth.getUser(auth.replace(/^Bearer\s+/i, ""));
  if (!u?.user) return json({ error: "Prihláste sa znova." }, 401);

  let body: { message?: string; period?: string };
  try { body = await req.json(); } catch { return json({ error: "Neplatná požiadavka" }, 400); }
  const message = String(body.message || "").trim().slice(0, 4000);
  if (!message) return json({ error: "Prázdna správa" }, 400);

  const chk = <T>(r: { data: T; error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); return r.data; };
  try {
    const mem = chk(await sb.from("members").select("office_id, full_name").eq("user_id", u.user.id).limit(1));
    if (!mem?.length) return json({ error: "Nemáte kanceláriu." }, 403);
    const oid = mem[0].office_id;
    const now = new Date(new Date().toLocaleString("en-US", { timeZone: "Europe/Bratislava" }));
    const period = /^\d{4}-(0[1-9]|1[0-2])$/.test(body.period || "") ? body.period! : defPeriod(now);
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const [office, types, clients, reqs, questions, handbook, history, events, drafts, payments] = await Promise.all([
      sb.from("offices").select("id, name, reminder_mode, deadline_day").eq("id", oid).single(),
      sb.from("doc_types").select("id, key, label").eq("office_id", oid).order("position"),
      sb.from("clients").select("id, name, email, ico, reminders_paused_until").eq("office_id", oid).eq("active", true).order("name"),
      sb.from("requirements").select("client_id, doc_type_id, status, return_reason").eq("office_id", oid).eq("period", period),
      sb.from("questions").select("id, text, created_at").eq("office_id", oid).eq("status", "otvorena").order("created_at").limit(20),
      sb.from("handbook").select("text").eq("office_id", oid).eq("active", true).order("created_at").limit(80),
      sb.from("chat_messages").select("role, content").eq("office_id", oid).order("created_at", { ascending: false }).limit(12),
      sb.from("events").select("text, created_at, client_id").eq("office_id", oid).order("created_at", { ascending: false }).limit(20),
      sb.from("reminders").select("id", { count: "exact", head: true }).eq("office_id", oid).eq("status", "koncept"),
      sb.from("bank_payments").select("client_id, amount, currency, status, day, party, vs").eq("office_id", oid).eq("period", period).in("status", ["chyba", "na_kontrolu"]).order("day").limit(1000),
    ]);
    const snap: Snapshot = {
      office: chk(office) as Office, period, today, userName: mem[0].full_name || u.user.email || "",
      types: chk(types) || [], clients: chk(clients) || [], reqs: chk(reqs) || [], questions: chk(questions) || [],
      handbook: (chk(handbook) || []).map((h: { text: string }) => h.text),
      history: (chk(history) || []).reverse(), events: chk(events) || [], drafts: drafts.count || 0,
      payments: (payments.data || []).map((p) => ({ client_id: p.client_id, amount: +p.amount, status: p.status,
        text: `${Math.abs(+p.amount).toFixed(2).replace(".", ",")} ${p.currency === "EUR" ? "€" : p.currency} z ${p.day.split("-").reverse().map(Number).slice(0, 2).join(". ")}. ${p.party}${p.vs ? " VS " + p.vs : ""}`.trim() })),
    };
    const db: Db = {
      async setRequirement(c, t, p, st) { chk(await sb.rpc("set_requirement", { p_client: c, p_doc_type: t, p_period: p, p_status: st, p_reason: "" })); },
      async pauseReminders(c, until, reason) { chk(await sb.rpc("pause_reminders", { p_client: c, p_until: until, p_reason: reason })); },
      async remember(rule) { chk(await sb.from("handbook").insert({ office_id: oid, text: rule, source: "rozhovor" })); },
      async prepareReminders(p, c) { return chk(await sb.rpc("prepare_reminders", { p_office: oid, p_period: p, p_now: true, p_client: c })) as number; },
      async setMode(m) { chk(await sb.from("offices").update({ reminder_mode: m }).eq("id", oid)); },
    };
    chk(await sb.from("chat_messages").insert({ office_id: oid, role: "user", content: message }));
    const model = modelFromEnv((k) => Deno.env.get(k));
    let reply: string, actions: { tool: string; ok: boolean; text: string }[] = [];
    if (!model) {
      reply = fallback(snap, "AI zatiaľ nie je zapnutá (chýba kľúč na serveri), takže zatiaľ viem len ukázať stav.");
    } else {
      try {
        ({ reply, actions } = await chat(snap, db, model, message));
      } catch (e) {
        console.error(e);
        reply = fallback(snap, e instanceof AIBusy
          ? "AI je práve preťažená (limit bezplatnej verzie). Skúste to o minútu, medzitým posielam aktuálny stav."
          : "AI teraz neodpovedá. Skúste to o chvíľu, medzitým posielam aktuálny stav.");
      }
    }
    const saved = chk(await sb.from("chat_messages").insert({ office_id: oid, role: "assistant", content: reply, actions }).select().single());
    return json({ reply, actions, message: saved });
  } catch (e) {
    console.error(e);
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
