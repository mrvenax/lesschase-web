/* LessChase – webová aplikácia pre účtovnícku kanceláriu */
(() => {
'use strict';
const CFG = window.LC_CONFIG || {};
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const T = {
 home:'<path d="M3 11 12 4l9 7v8a2 2 0 0 1-2 2h-4v-6H9v6H5a2 2 0 0 1-2-2z"/>',
 inbox:'<path d="M3 13h5l2 3h4l2-3h5"/><path d="M5 5h14l2 8v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-5z"/>',
 users:'<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0"/><path d="M16 4a4 4 0 0 1 0 8M22 21a7 7 0 0 0-4-6.3"/>',
 send:'<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>',
 cog:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
 mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
 link:'<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
 up:'<path d="M12 16V4M6 10l6-6 6 6"/><path d="M4 20h16"/>',
 check:'<path d="m5 12 5 5L20 7"/>',
 x:'<path d="M18 6 6 18M6 6l12 12"/>',
 spark:'<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
 file:'<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/>',
 undo:'<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
 edit:'<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
 shield:'<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
 alert:'<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',
 dl:'<path d="M12 4v12M6 10l6 6 6-6"/><path d="M4 20h16"/>',
 search:'<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
 cal:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
 moon:'<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
 out:'<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>',
 copy:'<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
 refresh:'<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
 trash:'<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>',
 trend:'<path d="M4 19V5M4 19h16"/><path d="m8 14 4-4 3 3 5-6"/>',
 chat:'<path d="M21 12a8 8 0 0 1-11.6 7.1L4 21l1.9-5.4A8 8 0 1 1 21 12z"/>',
 bank:'<path d="M3 10 12 4l9 6"/><path d="M4 20h16M6 10v7M10 10v7M14 10v7M18 10v7"/>',
 book:'<path d="M4 4h10a4 4 0 0 1 4 4v12H8a4 4 0 0 1-4-4z"/><path d="M8 16h10"/>'
};
const ic = (n, s) => `<svg width="${s || 18}" height="${s || 18}" ${s ? `style="width:${s}px;height:${s}px"` : ''} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${T[n] || ''}</svg>`;
const LOGO = `<svg viewBox="0 0 64 58" aria-hidden="true"><defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2ee6c2"/><stop offset="1" stop-color="#037161"/></linearGradient></defs><path d="M6 2h8a4 4 0 0 1 4 4v36h40l-6 10H6a4 4 0 0 1-4-4V6a4 4 0 0 1 4-4z" fill="url(#lg)"/><path d="M24 8h30l-5 8H24z M24 20h34l-5 8H24z M24 32h38l-5 8H24z" fill="url(#lg)" opacity=".9"/></svg>`;

/* ---------- dátumy a obdobia ---------- */
const MON = ['január','február','marec','apríl','máj','jún','júl','august','september','október','november','december'];
const pLabel = p => p ? `${MON[+p.slice(5) - 1]} ${p.slice(0, 4)}` : '';
const pad = n => String(n).padStart(2, '0');
const pOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const defPeriod = () => { const d = new Date(); if (d.getDate() <= 20) d.setDate(0); return pOf(d); };
const pShift = (p, k) => { const d = new Date(+p.slice(0, 4), +p.slice(5) - 1 + k, 1); return pOf(d); };
const periods = () => { const out = [], base = pShift(pOf(new Date()), 0); for (let i = -14; i <= 0; i++) out.push(pShift(base, i)); return out.reverse(); };
const deadline = (p, day) => new Date(+p.slice(0, 4), +p.slice(5), day);
const fD = d => `${d.getDate()}. ${d.getMonth() + 1}. ${d.getFullYear()}`;
const fDT = iso => { if (!iso) return ''; const d = new Date(iso), n = new Date(); const t = `${d.getHours()}:${pad(d.getMinutes())}`;
 if (d.toDateString() === n.toDateString()) return `dnes ${t}`;
 const y = new Date(n); y.setDate(n.getDate() - 1); if (d.toDateString() === y.toDateString()) return `včera ${t}`;
 return `${d.getDate()}. ${d.getMonth() + 1}.${d.getFullYear() !== n.getFullYear() ? ' ' + d.getFullYear() : ''} ${t}`; };
const ago = iso => { if (!iso) return 'zatiaľ nikdy'; const m = Math.round((Date.now() - new Date(iso)) / 60000);
 if (m < 1) return 'pred chvíľou'; if (m < 60) return `pred ${m} min`; const h = Math.round(m / 60); if (h < 24) return `pred ${h} h`; return fDT(iso); };
const size = b => b > 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(b / 1024)) + ' kB';
const daysTo = d => Math.ceil((d - new Date(new Date().toDateString())) / 86400000);
const dny = n => n === 1 ? '1 deň' : n >= 2 && n <= 4 ? `${n} dni` : `${n} dní`;

/* ---------- databáza ---------- */
const ERR = [
 [/Invalid login credentials/i, 'Nesprávny e-mail alebo heslo.'],
 [/Email not confirmed/i, 'E-mail ešte nie je potvrdený. Otvorte odkaz z pozvánky.'],
 [/Failed to fetch|NetworkError|Load failed/i, 'Nepodarilo sa spojiť so serverom. Skontrolujte pripojenie na internet.'],
 [/Password should be at least|password.*(short|length)/i, 'Heslo musí mať aspoň 10 znakov.'],
 [/different from the old/i, 'Nové heslo musí byť iné ako doterajšie.'],
 [/security purposes|rate limit/i, 'Príliš veľa pokusov. Skúste to znova o minútu.'],
 [/JWT expired|invalid JWT/i, 'Prihlásenie vypršalo. Prihláste sa znova.'],
 [/duplicate key|already exists/i, 'Takýto záznam už existuje.'],
 [/Payload too large|exceeded the maximum/i, 'Súbor je príliš veľký (najviac 25 MB).'],
 [/row-level security|permission denied/i, 'Na túto akciu nemáte oprávnenie.']
];
const trErr = m => { for (const [r, t] of ERR) if (r.test(m)) return t; return m; };
function supaDB() {
 const sb = window.supabase.createClient(CFG.url, CFG.key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
 const chk = r => { if (r.error) throw new Error(trErr(r.error.message || String(r.error))); return r.data; };
 const ap = (q, f) => { for (const [k, v] of Object.entries(f || {})) q = Array.isArray(v) ? q.in(k, v) : v === null ? q.is(k, null) : q.eq(k, v); return q; };
 return {
  async user() { const { data } = await sb.auth.getSession(); return data.session ? data.session.user : null; },
  onAuth(cb) { sb.auth.onAuthStateChange((ev, s) => setTimeout(() => cb(ev, s && s.user), 0)); },
  async signIn(e, p) { chk(await sb.auth.signInWithPassword({ email: e, password: p })); },
  async signOut() { await sb.auth.signOut(); },
  async resetPw(e) { chk(await sb.auth.resetPasswordForEmail(e, { redirectTo: location.origin + location.pathname })); },
  async setPw(p) { chk(await sb.auth.updateUser({ password: p })); },
  async q(t, f, o = {}) { let q = ap(sb.from(t).select(o.select || '*'), f); if (o.order) q = q.order(o.order, { ascending: !o.desc }); if (o.limit) q = q.limit(o.limit); return chk(await q); },
  async ins(t, rows) { return chk(await sb.from(t).insert(rows).select()); },
  async upd(t, f, patch) { return chk(await ap(sb.from(t).update(patch), f).select()); },
  async del(t, f) { chk(await ap(sb.from(t).delete(), f)); },
  async rpc(fn, a) { return chk(await sb.rpc(fn, a)); },
  async upload(path, file) { chk(await sb.storage.from('doklady').upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false })); },
  async fn(name, body) { const r = await sb.functions.invoke(name, { body }); if (r.error) { let m = r.error.message || ''; try { const j = await r.error.context.json(); if (j.error) m = j.error; } catch (x) {} if (/Failed to send|non-2xx|FunctionsFetchError|Failed to fetch/i.test(m)) m = 'Rozhovor ešte nie je na serveri spustený. Skúste to neskôr.'; throw new Error(trErr(m)); } return r.data; },
  async url(path, dl) { return chk(await sb.storage.from('doklady').createSignedUrl(path, 900, dl ? { download: dl } : undefined)).signedUrl; }
 };
}
let DB;

/* ---------- stav ---------- */
const S = { user: null, me: null, oid: null, o: null, period: defPeriod(), dt: [], cl: [], cdt: [], rq: [], ib: [], at: [], rm: [], mb: null, pay: [], pl: [], psel: null, pall: false,
 qs: [], chat: [], hb: [], wr: null, typing: false, ibf: 'cakaju', sel: null, file: {}, cf: 'all', cq: '', usel: null, uchk: {}, needPw: false, busy: false };
const dtById = id => S.dt.find(d => d.id === id);
const clById = id => S.cl.find(c => c.id === id);
const reqsOf = c => S.rq.filter(r => r.client_id === c.id);
const counted = rs => rs.filter(r => r.status !== 'netreba');
const pct = c => { const r = counted(reqsOf(c)); return r.length ? Math.round(100 * r.filter(x => x.status === 'prijate').length / r.length) : 100; };
const cStat = c => { const r = reqsOf(c); if (!r.length) return 'nic'; if (r.some(x => x.status === 'vratene')) return 'vratene'; if (r.some(x => x.status === 'chyba')) return 'chyba'; if (r.some(x => x.status === 'ciastocne')) return 'ciastocne'; return 'hotovo'; };
const CS = { hotovo: ['Kompletné', 't-ok'], chyba: ['Chýba podklad', 't-mut'], ciastocne: ['Čiastočne', 't-rev'], vratene: ['Vrátené na opravu', 't-bad'], nic: ['Toto obdobie nič', 't-mut'] };
const RS = { prijate: ['Prijaté', 'd-prijate', 't-ok'], ciastocne: ['Čiastočne', 'd-ciastocne', 't-rev'], chyba: ['Chýba', 'd-chyba', 't-mut'], vratene: ['Vrátené', 'd-vratene', 't-bad'], netreba: ['Netreba', 'd-netreba', 't-mut'] };
const IS = { na_potvrdenie: ['Na potvrdenie', 't-rev'], neznamy: ['Neznámy odosielateľ', 't-vio'], priradene: ['Priradené automaticky', 't-ok'], potvrdene: ['Potvrdené', 't-ok'], vratene: ['Vrátené klientovi', 't-bad'], ignorovane: ['Nie je doklad', 't-mut'] };
const tag = a => `<span class="tag ${a[1]}">${esc(a[0])}</span>`;
const pending = () => S.ib.filter(m => !m.processed || m.status === 'na_potvrdenie' || m.status === 'neznamy');
const missingOf = c => reqsOf(c).filter(r => r.status === 'chyba' || r.status === 'ciastocne' || r.status === 'vratene');
const docName = r => (dtById(r.doc_type_id) || {}).label || 'podklad';
const missName = r => docName(r).toLowerCase() + (r.status === 'ciastocne' ? ' (čiastočne)' : '');
/* platby z výpisu: S.pay = nevyriešené všetkých klientov v období, S.pl = všetky platby otvoreného klienta */
const payOf = (cid, k) => S.pay.filter(b => b.client_id === cid && (!k || (k === 'pf') === (b.amount < 0)));
const payCheck = () => S.pay.filter(b => b.status === 'na_kontrolu');
const amt = (a, cur) => Math.abs(a).toLocaleString('sk-SK', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ' + (cur && cur !== 'EUR' ? cur : '€');
const platieb = n => `${n} ${n === 1 ? 'platba' : n >= 2 && n <= 4 ? 'platby' : 'platieb'}`;
const stmts = cid => S.ib.filter(m => (!cid || m.client_id === cid) && m.period === S.period && ['priradene', 'potvrdene'].includes(m.status) && (dtById(m.doc_type_id) || {}).key === 'bv');
const attOf = m => S.at.filter(a => a.inbox_id === m.id);
const activeCl = () => S.cl.filter(c => c.active);
const drafts = () => S.rm.filter(r => r.status === 'koncept');

/* ---------- toast, vrstvy ---------- */
function toast(t, err) { document.querySelectorAll('.toast').forEach(x => x.remove()); const l = document.createElement('div'); l.className = 'toast' + (err ? ' err' : ''); l.setAttribute('role', err ? 'alert' : 'status'); l.innerHTML = ic(err ? 'alert' : 'check') + `<span>${esc(t)}</span>`; document.body.appendChild(l); setTimeout(() => l.remove(), err ? 6000 : 3200); }
const layer = $('#layer');
function openLayer(html, center) { layer.innerHTML = `<div class="layer ${center ? 'center' : ''}" data-close>${html}</div>`; const f = layer.querySelector('[autofocus],input,select,textarea,button:not([data-close])'); if (f) f.focus(); anim(layer); }
function closeLayer() { layer.innerHTML = ''; }
async function run(fn, okMsg) {
 if (S.busy) return; S.busy = true; document.body.style.cursor = 'progress';
 try { const r = await fn(); if (okMsg) toast(typeof okMsg === 'function' ? okMsg(r) : okMsg); return r; }
 catch (e) { console.warn(e); toast(e.message || 'Nastala chyba', true); }
 finally { S.busy = false; document.body.style.cursor = ''; }
}

/* ---------- načítanie ---------- */
async function loadAll() {
 const f = { office_id: S.oid };
 const [o, dt, cl, cdt, ibAll, at, rm, mb, qs, chat, hb] = await Promise.all([
  DB.q('offices', { id: S.oid }), DB.q('doc_types', f, { order: 'position' }), DB.q('clients', f, { order: 'name' }), DB.q('client_doc_types', f),
  DB.q('inbox', f, { order: 'received_at', desc: true, limit: 400 }), DB.q('attachments', f, { order: 'created_at', desc: true, limit: 800 }),
  DB.q('reminders', f, { order: 'created_at', desc: true, limit: 400 }), DB.q('mailbox', f),
  DB.q('questions', { office_id: S.oid, status: 'otvorena' }, { order: 'created_at', desc: true, limit: 50 }).catch(() => []),
  DB.q('chat_messages', f, { order: 'created_at', desc: true, limit: 60 }).catch(() => []),
  DB.q('handbook', f, { order: 'created_at' }).catch(() => [])]);
 const ib = ibAll.filter(m => m.kind !== 'sprava');
 Object.assign(S, { o: o[0], dt, cl, cdt, ib, at, rm, mb: mb[0] || null, qs, chat: chat.reverse(), hb });
 await loadPeriod();
}
async function loadPeriod() {
 if (S.cl.length) await DB.rpc('ensure_period', { p_office: S.oid, p_period: S.period });
 [S.rq, S.wr] = await Promise.all([DB.q('requirements', { office_id: S.oid, period: S.period }), DB.rpc('work_report', { p_office: S.oid }).catch(e => { console.warn(e); return null; })]);
 await loadPay();
}
async function loadPay() {
 const f = { office_id: S.oid, period: S.period };
 S.pay = await DB.q('bank_payments', { ...f, status: ['chyba', 'na_kontrolu'] }, { order: 'day', limit: 1000 }).catch(() => []);
 S.pl = S.psel ? await DB.q('bank_payments', { ...f, client_id: S.psel }, { order: 'day', limit: 1000 }).catch(() => []) : [];
}
async function refresh() {
 if (!S.oid || document.hidden || layer.innerHTML || S.busy) return;
 const a = document.activeElement; if (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) return;
 try { await loadAll(); render(true); } catch (e) { console.warn(e); }
}

/* ---------- prihlásenie ---------- */
function authBox(inner) { $('#root').innerHTML = `<div class="login"><section class="panel lbox"><div class="brand">${LOGO}<span>LessChase</span></div>${inner}</section></div>`; const f = $('#root input'); if (f) f.focus(); }
function loginView(msg) {
 authBox(`<h1>Prihlásenie</h1><p>Menej urgovania. Podklady pod kontrolou.</p>
 <form data-form="login" novalidate>${msg ? `<div class="err-box" role="alert">${esc(msg)}</div>` : ''}
 <label class="f">E-mail<input class="in" type="email" name="email" autocomplete="username" required></label>
 <label class="f">Heslo<input class="in" type="password" name="pw" autocomplete="current-password" required></label>
 <button class="btn pri" type="submit">Prihlásiť sa</button>
 <button class="link" type="button" data-a="forgot">Zabudnuté heslo</button></form>
 <div class="lfoot">Prístup len pre pozvaných používateľov. Spojenie je šifrované.</div>`);
}
function forgotView() {
 authBox(`<h1>Obnovenie hesla</h1><p>Pošleme vám odkaz na nastavenie nového hesla.</p>
 <form data-form="forgot"><label class="f">E-mail<input class="in" type="email" name="email" autocomplete="username" required></label>
 <button class="btn pri" type="submit">Poslať odkaz</button><button class="link" type="button" data-a="tologin">Späť na prihlásenie</button></form>`);
}
function setPwView() {
 authBox(`<h1>Nastavte si heslo</h1><p>Heslo musí mať aspoň 10 znakov. Odporúčame vetu alebo správcu hesiel.</p>
 <form data-form="setpw"><label class="f">Nové heslo<input class="in" type="password" name="pw" autocomplete="new-password" minlength="10" required></label>
 <label class="f">Zopakujte heslo<input class="in" type="password" name="pw2" autocomplete="new-password" minlength="10" required></label>
 <button class="btn pri" type="submit">Uložiť heslo</button></form>`);
}
function onboardView() {
 authBox(`<h1>Vitajte v LessChase</h1><p>Ešte dva údaje a môžete začať.</p>
 <form data-form="onboard"><label class="f">Názov kancelárie<input class="in" name="name" required placeholder="napr. Účtovníctvo Nováková s.r.o."></label>
 <label class="f">Vaše meno<input class="in" name="full" required autocomplete="name"></label>
 <button class="btn pri" type="submit">Pokračovať</button><button class="link" type="button" data-a="logout">Odhlásiť sa</button></form>`);
}
function configMissing() {
 authBox(`<h1>Aplikácia sa pripravuje</h1><p>Server aplikácie ešte nie je pripojený. Skúste to o chvíľu znova.</p>`);
}

/* ---------- hlavná kostra ---------- */
const NAV = [['lesschase', 'LessChase', 'chat', () => S.qs.length], ['prehlad', 'Prehľad', 'home'], ['dorucene', 'Doručené', 'inbox', () => pending().length], ['platby', 'Platby', 'bank', () => payCheck().length], ['klienti', 'Klienti', 'users'], ['urgencie', 'Urgencie', 'send', () => drafts().length], ['vysledky', 'Výsledky', 'trend'], ['nastavenia', 'Nastavenia', 'cog']];
let route = 'lesschase', sub = '';
function shell() {
 $('#root').innerHTML = `<div class="app"><aside class="side" id="side"></aside><div class="main">
 <header class="top"><button class="search" data-a="palette" aria-label="Hľadať klienta alebo doklad">${ic('search')}Hľadať klienta alebo doklad…<kbd>Ctrl K</kbd></button>
 <label class="chip" title="Obdobie, za ktoré zbierate podklady">${ic('cal')}<select id="per" aria-label="Obdobie">${periods().map(p => `<option value="${p}">${pLabel(p)}</option>`).join('')}</select><small id="dl"></small></label>
 <button class="ibtn" data-a="theme" aria-label="Prepnúť svetlý alebo tmavý režim">${ic('moon')}</button>
 <a class="ava" href="#nastavenia/ucet" id="ava" aria-label="Môj účet"></a></header>
 <main class="view" id="view" tabindex="-1"></main></div></div>`;
}
function side() {
 const mb = S.mb || {};
 const st = !mb.enabled || !mb.has_password ? ['off', 'Schránka nie je pripojená', 'Pripojiť v nastaveniach'] : mb.last_error ? ['err', 'Problém so schránkou', mb.last_error] : ['', 'Schránka pripojená', `${mb.email}<br>kontrola ${ago(mb.last_sync)}`];
 $('#side').innerHTML = `<div class="brand">${LOGO}<span>LessChase</span></div>` +
  NAV.map(n => { const c = n[3] ? n[3]() : 0; return `<a class="nav ${route === n[0] ? 'on' : ''}" href="#${n[0]}" ${route === n[0] ? 'aria-current="page"' : ''}>${ic(n[2])}<span>${n[1]}</span>${c ? `<span class="cnt">${c}</span>` : ''}</a>`; }).join('') +
  `<div class="sep"></div><a class="sync" href="#nastavenia/schranka"><b><span class="dot ${st[0]}"></span>${esc(st[1])}</b>${st[0] === '' ? st[2].split('<br>').map(esc).join('<br>') : esc(st[2])}</a>`;
 const sel = $('#per'); if (sel) { if (![...sel.options].some(o => o.value === S.period)) sel.insertAdjacentHTML('beforeend', `<option value="${S.period}">${pLabel(S.period)}</option>`); sel.value = S.period; }
 const d = deadline(S.period, S.o.deadline_day); const n = daysTo(d);
 $('#dl').textContent = `termín ${d.getDate()}. ${d.getMonth() + 1}.` + (n >= 0 && n <= 20 ? ` · ${n === 0 ? 'dnes' : 'o ' + dny(n)}` : '');
 const nm = (S.me && S.me.full_name) || S.user.email; $('#ava').textContent = nm.split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0].toUpperCase()).join('') || 'LC'; $('#ava').title = nm;
}
const V = { lesschase: vLessChase, prehlad: vPrehlad, dorucene: vDorucene, platby: vPlatby, klienti: vKlienti, urgencie: vUrgencie, vysledky: vVysledky, nastavenia: vNastavenia };
function render(keep) {
 const h = decodeURIComponent((location.hash || '').slice(1)); const [r, s] = h.split('/');
 const changed = r !== route; route = V[r] ? r : 'lesschase'; sub = s || '';
 side();
 const v = $('#view'); const y = window.scrollY;
 v.innerHTML = V[route]();
 if (keep) window.scrollTo(0, y); else { v.style.animation = 'none'; v.offsetHeight; v.style.animation = ''; if (changed) window.scrollTo(0, 0); }
 anim(v); after();
}
let afterFns = [];
function after() { const f = afterFns; afterFns = []; f.forEach(x => x()); }
function anim(root) {
 requestAnimationFrame(() => requestAnimationFrame(() => {
  root.querySelectorAll('[data-w]').forEach(e => e.style.width = e.dataset.w + '%');
  const a = root.querySelector('#arc'); if (a) a.style.strokeDashoffset = a.dataset.to;
  root.querySelectorAll('[data-count]').forEach(e => { const to = +e.dataset.count, t0 = performance.now(); const st = t => { const k = Math.min(1, (t - t0) / 1100); e.textContent = Math.round(to * (1 - (1 - k) ** 3)); if (k < 1) requestAnimationFrame(st); }; requestAnimationFrame(st); });
 }));
}

/* ---------- LessChase (rozhovor s AI zamestnancom) ---------- */
const md = t => esc(t).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>');
const SUGG = ['Čo nám ešte chýba za toto obdobie?', 'Komu mám poslať urgenciu?', 'Novák posiela výpisy vždy až 10. v mesiaci, zapamätaj si to.', 'Posielaj urgencie sám, bez schvaľovania.'];
function vLessChase() {
 const first = ((S.me && S.me.full_name) || '').split(' ')[0];
 const msgs = S.chat.map(m => `<div class="cm ${m.role === 'user' ? 'me' : 'lc'}">${m.role === 'user' ? '' : `<span class="cav">${LOGO}</span>`}<div class="cb">${md(m.content)}${(m.actions || []).length ? `<div class="cact">${m.actions.map(a => `<span class="tag ${a.ok ? 't-ok' : 't-bad'}">${ic(a.ok ? 'check' : 'x', 12)}${esc(a.text)}</span>`).join('')}</div>` : ''}<small>${fDT(m.created_at)}</small></div></div>`).join('');
 const intro = `<div class="cm lc"><span class="cav">${LOGO}</span><div class="cb">Dobrý deň${first ? ', ' + esc(first) : ''}. Som LessChase, váš AI zamestnanec na zber podkladov. Sledujem, čo od klientov prišlo a čo chýba, urgujem ich a keď si nie som istý, opýtam sa vás. Napíšte mi, čo mám urobiť, alebo mi vysvetlite, ako u vás postupujete. Zapamätám si to.</div></div>`;
 afterFns.push(() => { const l = $('#clog'); if (l) l.scrollTop = l.scrollHeight; });
 const q = S.qs.map(x => `<article class="qc"><p>${esc(x.text)}</p><div class="acts">${(x.options || []).map((o, i) => `<button class="btn sm ${i === 0 ? 'pri' : ''}" data-a="q-ans" data-id="${x.id}" data-i="${i}">${esc(o.label)}</button>`).join('')}</div><small>${fDT(x.created_at)}</small></article>`).join('');
 return `<div class="hd"><div><h1>LessChase</h1><p>Váš AI zamestnanec. Píšte mu ako kolegovi: čo chýba, komu poslať urgenciu, aké máte pravidlá.</p></div></div>
 <div class="lcg"><section class="panel chat"><div class="clog" id="clog" aria-live="polite">${intro}${msgs}${S.typing ? `<div class="cm lc"><span class="cav">${LOGO}</span><div class="cb typing"><span></span><span></span><span></span></div></div>` : ''}</div>
  ${S.chat.length ? '' : `<div class="sugg">${SUGG.map(t => `<button class="pill" data-a="sugg" data-v="${esc(t)}">${esc(t)}</button>`).join('')}</div>`}
  <form class="cin" data-form="chat"><textarea class="in" name="m" rows="1" placeholder="Napíšte LessChase…" aria-label="Správa pre LessChase" ${S.typing ? 'disabled' : ''}></textarea><button class="btn pri" type="submit" aria-label="Odoslať" ${S.typing ? 'disabled' : ''}>${ic('send')}</button></form></section>
 <aside class="g lcs"><section class="panel"><div class="ph"><h2>Čaká na vaše rozhodnutie</h2><span>${S.qs.length || ''}</span></div>${q || '<div class="empty"><p>Nič. Všetko som zvládol sám.</p></div>'}</section>
  <section class="panel"><div class="ph"><h2>Pracovná príručka</h2><a class="btn sm" href="#nastavenia/prirucka">${ic('book')}Upraviť</a></div>
  ${S.hb.length ? `<ul class="hbl">${S.hb.filter(h => h.active).slice(-6).map(h => `<li>${esc(h.text)}</li>`).join('')}</ul>` : '<div class="empty"><p>Zatiaľ prázdna. Keď mi vysvetlíte postup alebo výnimku, zapíšem si ju sem.</p></div>'}</section></aside></div>`;
}

/* ---------- Prehľad ---------- */
function vPrehlad() {
 const h = new Date().getHours(); const hi = h < 10 ? 'Dobré ráno' : h < 18 ? 'Dobrý deň' : 'Dobrý večer';
 const first = ((S.me && S.me.full_name) || '').split(' ')[0];
 const act = activeCl(), withReq = act.filter(c => reqsOf(c).length), done = withReq.filter(c => cStat(c) === 'hotovo');
 const all = counted(S.rq), ok = all.filter(r => r.status === 'prijate').length, p = all.length ? Math.round(100 * ok / all.length) : 0;
 const d = deadline(S.period, S.o.deadline_day), n = daysTo(d);
 const pend = pending().length, dr = drafts().length;
 const miss = withReq.filter(c => cStat(c) !== 'hotovo');
 const retN = S.rq.filter(r => r.status === 'vratene').length;
 const autoN = S.ib.filter(m => m.status === 'priradene' && m.period === S.period).length;
 if (!S.cl.length) return `<div class="hd"><div><h1>${hi}${first ? ', ' + esc(first) : ''}</h1><p>Začnite pridaním klientov. LessChase im pripraví zoznam podkladov na každý mesiac a postráži, čo ešte neprišlo.</p></div></div>
  <section class="panel empty"><h2>Zatiaľ nemáte žiadnych klientov</h2><p>Pridajte prvého klienta alebo si aplikáciu vyskúšajte na ukážkových údajoch.</p>
  <div class="acts" style="justify-content:center"><button class="btn pri" data-a="client-new">${ic('plus')}Pridať klienta</button><button class="btn" data-a="demo">${ic('spark')}Nahrať ukážkové údaje</button></div></section>${setupHints()}`;
 const R = 78, L = 2 * Math.PI * R;
 const per = S.dt.map(t => { const rs = all.filter(r => r.doc_type_id === t.id); return { t, o: rs.filter(r => r.status === 'prijate').length, n: rs.length }; }).filter(x => x.n);
 const top = miss.slice().sort((a, b) => pct(a) - pct(b)).slice(0, 6);
 const feed = S.ib.filter(m => m.status !== 'ignorovane').slice(0, 6);
 return `<div class="hd"><div><h1>${hi}${first ? ', ' + esc(first) : ''}</h1><p>Za ${esc(pLabel(S.period))} má kompletné podklady ${done.length} z ${withReq.length} klientov. ${n > 0 ? `Do termínu ${fD(d)} zostáva ${dny(n)}.` : n === 0 ? 'Termín je dnes.' : `Termín ${fD(d)} už uplynul.`}</p></div>
 <div class="flt">${pend ? `<a class="btn" href="#dorucene">${ic('inbox')}Skontrolovať doklady (${pend})</a>` : ''}${dr ? `<a class="btn pri" href="#urgencie">${ic('send')}Urgencie na schválenie (${dr})</a>` : ''}</div></div>
 <div class="g kpis">
  ${[['Čaká na potvrdenie', pend, pend ? 'doklady, pri ktorých si LessChase nie je istý' : '<b>všetko skontrolované</b>', 'inbox', '#dorucene'],
     ['Kompletní klienti', `${done.length}/${withReq.length}`, `za ${esc(pLabel(S.period))}`, 'users', '#klienti'],
     ['Chýbajúce podklady', all.filter(r => r.status === 'chyba').length, retN ? `${retN} vrátené na opravu` : `u ${miss.length} klientov`, 'alert', '#klienti/chyba'],
     ['Priradené automaticky', autoN, 'bez vašej práce v tomto období', 'spark', '#dorucene/priradene'],
     ...(S.wr ? [['Ušetrený čas (odhad)', fMin(saving(workOf(S.period)).net), 'z čoho sa počíta', 'clock', '#vysledky']] : [])]
   .map(k => `<a class="panel kpi" href="${k[4]}"><div class="l"><span class="ico">${ic(k[3])}</span>${k[0]}</div><div class="v">${k[1]}</div><div class="s">${k[2]}</div></a>`).join('')}
 </div>
 <div class="g two">
  <section class="panel"><div class="ph"><h2>Podklady za ${esc(pLabel(S.period))}</h2><span>${ok} z ${all.length} prijatých</span></div>
   <div class="hero"><div class="ring"><svg viewBox="0 0 184 184"><circle cx="92" cy="92" r="${R}" fill="none" stroke="var(--gl2)" stroke-width="14"/><circle class="arc" id="arc" cx="92" cy="92" r="${R}" fill="none" stroke="url(#rg)" stroke-width="14" stroke-linecap="round" stroke-dasharray="${L}" stroke-dashoffset="${L}" data-to="${L * (1 - p / 100)}"/><defs><linearGradient id="rg"><stop offset="0" stop-color="#6fa8ff"/><stop offset="1" stop-color="#1fd1b0"/></linearGradient></defs></svg><div class="c"><b data-count="${p}">0</b><span>% prijatých</span></div></div>
   <div class="legend">${per.map(x => `<div class="lg"><span>${esc(x.t.label)}</span><div class="bar"><i data-w="${Math.round(100 * x.o / x.n)}"></i></div><em>${x.o}/${x.n}</em></div>`).join('') || '<p style="color:var(--mut)">Pre toto obdobie nie sú žiadne podklady.</p>'}</div></div>
  </section>
  <section class="panel"><div class="ph"><h2>Posledné doklady</h2><a class="btn sm" href="#dorucene/vsetko">Všetky</a></div>
   ${feed.map((m, i) => { const c = clById(m.client_id); return `<a class="fi" href="#dorucene" data-a="open-ib" data-id="${m.id}" style="animation-delay:${i * 70}ms"><span class="src">${ic(srcIc(m))}</span><div><div class="t1">${esc(c ? c.name : (m.from_name || m.from_email || 'Neznámy odosielateľ'))}</div><div class="m1">${esc(m.subject || '(bez predmetu)')} · ${fDT(m.received_at)}</div></div>${tag(ibTag(m))}</a>`; }).join('') || `<div class="empty"><p>Zatiaľ neprišiel žiadny doklad.${S.mb && S.mb.enabled ? '' : ' Pripojte schránku v nastaveniach.'}</p></div>`}
  </section>
 </div>
 <div class="g two">
  <section class="panel"><div class="ph"><h2>Najviac chýba</h2><a class="btn sm" href="#klienti">Všetci klienti</a></div>
   ${top.map(c => `<button class="row" style="width:100%;background:none;border-left:0;border-right:0;border-top:0;text-align:left" data-a="client" data-id="${c.id}"><div style="flex:1"><div class="nm">${esc(c.name)}<small>Chýba: ${esc(missingOf(c).map(missName).join(', '))}</small></div></div><div class="mini"><div class="bar"><i data-w="${pct(c)}"></i></div><small>${pct(c)} %</small></div></button>`).join('') || `<div class="empty"><h2>Všetko je kompletné</h2><p>Za ${esc(pLabel(S.period))} nič nechýba.</p></div>`}
  </section>
  <section class="panel"><div class="ph"><h2>Urgencie</h2><a class="btn sm" href="#urgencie">Otvoriť</a></div>
   ${urgSummary()}
  </section>
 </div>${setupHints()}${S.o.is_demo ? '<p class="note">Obsahuje ukážkové údaje. Odstrániť ich môžete v Nastaveniach → Účet.</p>' : ''}`;
}
function urgSummary() {
 const sent = S.rm.filter(r => r.status === 'odoslana' && r.period === S.period).length;
 const wait = S.rm.filter(r => r.status === 'schvalena').length, err = S.rm.filter(r => r.status === 'chyba').length;
 const mode = { vypnute: 'Urgencie sú vypnuté', schvalit: 'Každú urgenciu pred odoslaním schválite', automaticky: 'Urgencie odchádzajú automaticky' }[S.o.reminder_mode];
 return `<div class="row"><span class="ico">${ic('clock')}</span><div style="flex:1"><b>${mode}</b><div style="font-size:13px;color:var(--mut)">Pracovné dni od ${S.o.send_hour}:00, začína ${dny(S.o.reminder_start_days)} pred termínom</div></div></div>
 <div class="row"><span style="flex:1">Na schválenie</span><b>${drafts().length}</b></div>
 <div class="row"><span style="flex:1">Čaká na odoslanie</span><b>${wait}</b></div>
 <div class="row"><span style="flex:1">Odoslané za ${esc(pLabel(S.period))}</span><b>${sent}</b></div>
 ${err ? `<div class="row"><span style="flex:1;color:var(--cor)">Neodoslané pre chybu</span><b style="color:var(--cor)">${err}</b></div>` : ''}`;
}
function setupHints() {
 const h = [];
 if (!S.mb || !S.mb.enabled || !S.mb.has_password) h.push(['Pripojte schránku, do ktorej klienti posielajú doklady', 'Potom LessChase každých pár minút stiahne nové prílohy a priradí ich klientom.', '#nastavenia/schranka', 'Pripojiť schránku']);
 if (S.cl.length && !S.cl.some(c => c.email)) h.push(['Doplňte klientom e-mail', 'Bez e-mailu LessChase nevie poslať urgenciu ani rozpoznať odosielateľa.', '#klienti', 'Klienti']);
 if (!h.length) return '';
 return `<section class="panel" style="margin-top:16px"><div class="ph"><h2>Ďalšie kroky</h2></div>${h.map(x => `<div class="row"><span class="ico">${ic('alert')}</span><div style="flex:1"><b>${x[0]}</b><div style="font-size:13px;color:var(--mut)">${x[1]}</div></div><a class="btn sm" href="${x[2]}">${x[3]}</a></div>`).join('')}</section>`;
}
const srcIc = m => m.source === 'odkaz' ? 'link' : m.source === 'rucne' ? 'up' : 'mail';
const ibTag = m => !m.processed && (m.status === 'na_potvrdenie') ? ['Spracúva sa', 't-mut'] : IS[m.status];

/* ---------- Doručené ---------- */
const IBF = { cakaju: ['Na potvrdenie', m => m.status === 'na_potvrdenie' || m.status === 'neznamy'], priradene: ['Vybavené', m => ['priradene', 'potvrdene', 'vratene'].includes(m.status)], vsetko: ['Všetko', m => m.status !== 'ignorovane'], ignorovane: ['Nie sú doklady', m => m.status === 'ignorovane'] };
function vDorucene() {
 if (IBF[sub]) S.ibf = sub;
 const list = S.ib.filter(IBF[S.ibf][1]);
 if (!list.find(m => m.id === S.sel)) S.sel = list[0] ? list[0].id : null;
 const m = S.ib.find(x => x.id === S.sel);
 return `<div class="hd"><div><h1>Doručené doklady</h1><p>Prílohy z vašej schránky a z odkazov pre klientov. LessChase ich priradí ku klientovi a podkladu, vy potvrdíte len to, čo si nie je istý.</p></div>
 <div class="flt"><div class="seg" role="tablist">${Object.entries(IBF).map(([k, v]) => `<button role="tab" aria-selected="${S.ibf === k}" class="${S.ibf === k ? 'on' : ''}" data-a="ibf" data-id="${k}">${v[0]} · ${S.ib.filter(v[1]).length}</button>`).join('')}</div>
 <button class="btn" data-a="upload">${ic('up')}Nahrať doklad</button></div></div>
 ${list.length ? `<div class="ibx">
  <section class="panel" style="overflow:hidden"><div class="list">
   ${list.map(x => `<button class="msg ${x.id === S.sel ? 'on' : ''}" data-a="sel" data-id="${x.id}"><span class="src">${ic(srcIc(x))}</span><span><span class="tt"><span class="t1">${esc(x.from_name || x.from_email || (x.source === 'rucne' ? 'Nahrané ručne' : 'Neznámy'))}</span><small>${fDT(x.received_at)}</small></span><span class="m1" style="display:block">${esc(x.subject || '(bez predmetu)')}</span><span style="display:block;margin-top:6px">${tag(ibTag(x))}</span></span></button>`).join('')}
  </div></section>
  ${m ? ibDetail(m) : ''}
 </div>` : `<section class="panel empty"><h2>${S.ibf === 'cakaju' ? 'Nič nečaká na potvrdenie' : 'Tu zatiaľ nič nie je'}</h2><p>${S.mb && S.mb.enabled ? `Schránka sa kontroluje automaticky, naposledy ${ago(S.mb.last_sync)}.` : 'Pripojte schránku v nastaveniach, aby doklady prichádzali samé.'}</p></section>`}`;
}
function ibDetail(m) {
 const files = attOf(m); let f = files.find(a => a.id === S.file[m.id]) || files[0];
 if (f) afterFns.push(() => loadPreview(f));
 const done = ['potvrdene', 'vratene', 'priradene'].includes(m.status);
 const fields = Array.isArray(m.fields) ? m.fields : [];
 const per = m.period || S.period;
 const opts = [...new Set([per, ...periods()])].sort().reverse();
 return `<section class="panel pad" style="display:flex;flex-direction:column;gap:14px">
  <div class="flt" style="justify-content:space-between"><div><h2>${esc(m.subject || '(bez predmetu)')}</h2><div style="color:var(--mut);font-size:13px;margin-top:4px">${esc([m.from_name, m.from_email].filter(Boolean).join(' · ') || (m.source === 'odkaz' ? 'Nahral klient cez odkaz' : 'Nahrané ručne'))} · ${fDT(m.received_at)}</div></div>${tag(ibTag(m))}</div>
  ${files.length > 1 ? `<div class="files">${files.map(a => `<button class="btn sm ${a.id === f.id ? 'pri' : ''}" data-a="file" data-id="${a.id}" data-m="${m.id}">${ic('file')}${esc(a.filename)}</button>`).join('')}</div>` : ''}
  <div class="pv" id="pv">${f ? '<div class="none"><span class="spin"></span></div>' : `<div class="none">${esc(m.excerpt || 'Bez prílohy')}</div>`}</div>
  ${f ? `<div class="flt" style="justify-content:space-between;font-size:13px;color:var(--mut)"><span>${ic('file', 14)} ${esc(f.filename)} · ${size(f.size)}</span><button class="btn sm" data-a="dl" data-id="${f.id}">${ic('dl')}Stiahnuť</button></div>` : ''}
 </section>
 <section class="panel pad ai">
  <div class="flt" style="justify-content:space-between;margin-bottom:6px"><h2 style="display:flex;align-items:center;gap:8px"><span class="ico" style="color:var(--tl)">${ic('spark')}</span>Rozpoznané</h2>${m.processed ? `<span class="tag ${m.confidence >= S.o.auto_threshold ? 't-ok' : 't-rev'}">istota ${m.confidence} %</span>` : '<span class="tag t-mut">spracúva sa</span>'}</div>
  ${fields.map(x => `<div class="fld"><span>${esc(x.label)}</span><b>${esc(x.value)}</b></div>`).join('')}
  ${m.reason ? `<div class="why"><b>Prečo</b>${esc(m.reason)}</div>` : ''}
  ${m.status === 'vratene' ? `<div class="why" style="border-color:color-mix(in srgb,var(--cor) 40%,transparent);background:color-mix(in srgb,var(--cor) 8%,transparent)"><b>Vrátené klientovi</b>${esc(m.return_reason)}</div>` : ''}
  <form class="g" style="margin-top:14px;gap:12px" data-form="assign" data-id="${m.id}">
   <label class="f">Klient<select class="in" name="client" required><option value="">— vyberte klienta —</option>${S.cl.map(c => `<option value="${c.id}" ${c.id === m.client_id ? 'selected' : ''}>${esc(c.name)}${c.active ? '' : ' (neaktívny)'}</option>`).join('')}</select></label>
   <label class="f">Podklad<select class="in" name="type" required><option value="">— vyberte podklad —</option>${S.dt.map(t => `<option value="${t.id}" ${t.id === m.doc_type_id ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}</select></label>
   <label class="f">Obdobie<select class="in" name="period">${opts.map(p => `<option value="${p}" ${p === per ? 'selected' : ''}>${pLabel(p)}</option>`).join('')}</select></label>
   <div class="acts" style="margin-top:4px">
   ${m.status === 'ignorovane' ? `<button class="btn" type="button" data-a="ib-restore" data-id="${m.id}">${ic('undo')}Obnoviť</button>`
    : done ? `<button class="btn pri" type="submit">${ic('check')}${m.status === 'priradene' ? 'Potvrdiť' : 'Uložiť zmenu'}</button><button class="btn" type="button" data-a="ib-undo" data-id="${m.id}">${ic('undo')}Vrátiť späť</button>`
    : `<button class="btn pri" type="submit">${ic('check')}Potvrdiť a zaradiť</button><button class="btn" type="button" data-a="ib-return" data-id="${m.id}">${ic('x')}Vrátiť klientovi</button><button class="btn" type="button" data-a="ib-ignore" data-id="${m.id}">Nie je doklad</button>`}
   </div></form>
 </section>`;
}
const urlCache = {};
async function loadPreview(a) {
 const pv = $('#pv'); if (!pv) return;
 try {
  const k = a.storage_path; if (!urlCache[k] || urlCache[k].t < Date.now() - 600000) urlCache[k] = { u: await DB.url(k), t: Date.now() };
  const u = urlCache[k].u, mime = (a.mime || '').toLowerCase(), n = a.filename.toLowerCase();
  if (!$('#pv')) return;
  if (mime.includes('pdf') || n.endsWith('.pdf')) pv.innerHTML = `<iframe src="${esc(u)}#view=FitH" title="${esc(a.filename)}"></iframe>`;
  else if (mime.startsWith('image/') || /\.(jpe?g|png|gif|webp|heic)$/.test(n)) pv.innerHTML = `<img src="${esc(u)}" alt="${esc(a.filename)}">`;
  else pv.innerHTML = `<div class="none"><div>${ic('file', 32)}<p>Náhľad pre tento typ súboru nie je dostupný.</p><a class="btn" href="${esc(u)}" target="_blank" rel="noopener">Otvoriť súbor</a></div></div>`;
 } catch (e) { pv.innerHTML = `<div class="none">Súbor sa nepodarilo načítať. ${esc(e.message)}</div>`; }
}

/* ---------- Platby ---------- */
const PS = { chyba: ['Chýba faktúra', 't-bad'], na_kontrolu: ['Na kontrolu', 't-rev'], sparovane: ['Faktúra je', 't-ok'], netreba: ['Netreba', 't-mut'] };
const docLabel = m => { const d = m.data || {}; return [(dtById(m.doc_type_id) || {}).short, d.cislo && 'č. ' + d.cislo, d.dodavatel || d.odberatel || (attOf(m)[0] || {}).filename || m.subject, d.suma && amt(+d.suma)].filter(Boolean).join(' · '); };
async function openPay(cid, per) { if (per) S.period = per; S.psel = cid; await run(loadPeriod); if (location.hash !== '#platby/' + cid) location.hash = '#platby/' + cid; else render(); }
function vPlatby() {
 const ids = [...new Set([...stmts().map(m => m.client_id), ...S.pay.map(b => b.client_id)])];
 const n = (id, st) => S.pay.filter(b => b.client_id === id && b.status === st).length;
 const list = ids.map(clById).filter(Boolean).sort((a, b) => n(b.id, 'na_kontrolu') - n(a.id, 'na_kontrolu') || n(b.id, 'chyba') - n(a.id, 'chyba') || a.name.localeCompare(b.name, 'sk'));
 const want = [sub, S.psel].find(id => list.some(c => c.id === id)) || (list[0] || {}).id || null;
 if (want !== S.psel) { S.psel = want; S.pl = null; afterFns.push(async () => { await loadPay(); if (route === 'platby') render(true); }); }
 const head = `<div class="hd"><div><h1>Platby</h1><p>LessChase porovnáva platby z bankového výpisu s doručenými faktúrami. Čo nemá faktúru, vypíše klientovi v urgencii.</p></div></div>`;
 if (!list.length) return head + `<section class="panel empty"><h2>Za ${esc(pLabel(S.period))} zatiaľ nemám výpis</h2><p>Keď od klienta príde bankový výpis (PDF, XML alebo CSV), ukážem tu platby, ku ktorým chýba faktúra.</p></section>`;
 const c = clById(S.psel), all = S.pl || [], open = all.filter(b => b.status === 'na_kontrolu' || b.status === 'chyba'), shown = S.pall ? all : open;
 const cnt = k => all.filter(b => b.status === k).length, st = stmts(c.id).map(m => (m.data || {}).vypis);
 const warn = st.some(v => !v) ? 'Výpis sa ešte číta. Výsledok uvidíte po najbližšej kontrole.' : st.some(v => !v.precitany) ? 'Výpis sa nepodarilo prečítať, tieto platby nemusia byť všetky. Pomôže výpis v PDF z internetbankingu alebo export XML či CSV.' : st.some(v => !v.overeny) ? 'Vo výpise nesedia zostatky, niektorá platba môže chýbať. LessChase preto faktúry sám neoznačí za kompletné.' : '';
 return head + `<div class="ug">
  <section class="panel" style="overflow:hidden"><div class="ph"><h2>Klienti s výpisom</h2><span>${list.length}</span></div>
   ${list.map(x => { const a = n(x.id, 'chyba'), b = n(x.id, 'na_kontrolu'); return `<a class="uc pcl ${x.id === c.id ? 'on' : ''}" href="#platby/${x.id}"><span><b>${esc(x.name)}</b><span class="m">${a || b ? [a && `chýba faktúra: ${a}`, b && `na kontrolu: ${b}`].filter(Boolean).join(' · ') : 'nič nechýba'}</span></span>${a || b ? '' : `<span style="color:var(--ok)">${ic('check', 18)}</span>`}</a>`; }).join('')}</section>
  <section class="panel" style="overflow:hidden"><div class="ph"><h2>${esc(c.name)}</h2><button class="btn sm" data-a="client" data-id="${c.id}">Podklady klienta</button></div>
   ${S.pl ? `<div class="psum"><span>${all.length ? `Spolu ${platieb(all.length)}. Faktúru má ${cnt('sparovane')}, nepotrebuje ju ${cnt('netreba')}, chýba pri ${cnt('chyba')}, na kontrolu ${cnt('na_kontrolu')}.` : 'Z výpisu nemám žiadne platby.'}</span>
    <div class="seg" role="radiogroup" aria-label="Ktoré platby"><button role="radio" aria-checked="${!S.pall}" class="${S.pall ? '' : 'on'}" data-a="pall" data-id="">Treba vyriešiť · ${open.length}</button><button role="radio" aria-checked="${S.pall}" class="${S.pall ? 'on' : ''}" data-a="pall" data-id="1">Všetky · ${all.length}</button></div></div>
   ${warn ? `<div class="err-box" style="margin:0 20px 14px">${esc(warn)}</div>` : ''}
   ${shown.map(payRow).join('') || (warn ? '' : '<div class="empty"><h2>Nič netreba riešiť</h2><p>Každá platba má faktúru alebo ju nepotrebuje.</p></div>')}
   ${cnt('chyba') && c.email ? `<div class="acts" style="padding:0 20px 20px;margin-top:16px"><button class="btn pri" data-a="remind-now" data-id="${c.id}">${ic('send')}Pripraviť urgenciu</button></div>` : ''}` : '<div class="empty"><span class="spin"></span></div>'}
  </section></div>`;
}
function payRow(b) {
 const d = b.doc_id && S.ib.find(m => m.id === b.doc_id), t = b.status, bt = (a, l, cls = '') => `<button class="btn sm ${cls}" data-a="${a}" data-id="${b.id}">${l}</button>`;
 return `<div class="prow"><div class="pm"><b>${esc(b.party || b.note || 'Bez názvu')}</b><span class="m">${fD(new Date(b.day + 'T00:00'))}${b.vs ? ' · VS ' + esc(b.vs) : ''} · ${b.amount < 0 ? 'odišla z účtu' : 'prišla na účet'}</span></div>
  <div class="pa"><b>${b.amount < 0 ? '−' : '+'}${amt(b.amount, b.currency)}</b>${tag(PS[t])}</div>
  ${b.reason || d ? `<div class="m pwhy">${esc(b.reason)}${d ? ` <a href="#dorucene" data-a="open-ib" data-id="${d.id}">${esc(docLabel(d))}</a>` : ''}</div>` : ''}
  <div class="flt px">${t === 'na_kontrolu' ? (d ? bt('pay-yes', 'Áno, patrí k nej', 'pri') : '') + bt('pay-doc', d ? 'Iná faktúra' : 'Faktúru máme') + bt('pay-no', 'Faktúru netreba') + bt('pay-miss', 'Faktúra chýba')
   : t === 'chyba' ? bt('pay-doc', 'Faktúru máme') + bt('pay-no', 'Faktúru netreba') : bt('pay-back', 'Zmeniť')}</div></div>`;
}
const decide = (id, st, doc, rem) => run(async () => { await DB.rpc('decide_payment', { p_id: id, p_status: st, p_doc: doc || null, p_remember: !!rem }); closeLayer(); await loadAll(); render(true); }, 'Uložené');

/* ---------- Klienti ---------- */
const CF = { all: ['Všetci', c => c.active], chyba: ['Chýba podklad', c => c.active && ['chyba', 'ciastocne'].includes(cStat(c))], vratene: ['Vrátené', c => c.active && cStat(c) === 'vratene'], hotovo: ['Kompletné', c => c.active && cStat(c) === 'hotovo'], neaktivni: ['Neaktívni', c => !c.active] };
function vKlienti() {
 if (CF[sub]) S.cf = sub;
 const q = S.cq.trim().toLowerCase();
 const list = S.cl.filter(CF[S.cf][1]).filter(c => !q || [c.name, c.ico, c.email, c.contact_name].join(' ').toLowerCase().includes(q));
 const last = {}; S.ib.forEach(m => { if (m.client_id && !last[m.client_id]) last[m.client_id] = m.received_at; });
 return `<div class="hd"><div><h1>Klienti</h1><p>Stav podkladov za ${esc(pLabel(S.period))}. Každý štvorček je jeden podklad, ktorý klient odovzdáva.</p></div>
 <div class="flt"><button class="btn" data-a="csv">${ic('dl')}Export CSV</button><button class="btn pri" data-a="client-new">${ic('plus')}Pridať klienta</button></div></div>
 <div class="flt" style="margin-bottom:14px">${Object.entries(CF).map(([k, v]) => `<button class="pill ${S.cf === k ? 'on' : ''}" data-a="cf" data-id="${k}">${v[0]}<em>${S.cl.filter(v[1]).length}</em></button>`).join('')}
 <input class="in" id="cq" type="search" placeholder="Hľadať meno, IČO, e-mail" value="${esc(S.cq)}" style="flex:1 1 220px;max-width:320px;margin-left:auto" aria-label="Hľadať klienta"></div>
 <div class="flt" style="gap:14px;margin-bottom:12px;font-size:13px;color:var(--mut)">${Object.values(RS).map(s => `<span><span class="dt ${s[1]}" style="width:16px;height:14px;vertical-align:-2px;margin-right:6px"></span>${s[0]}</span>`).join('')}</div>
 ${list.length ? `<section class="panel tbl"><table class="ct"><thead><tr><th>Klient</th><th>Podklady</th><th>Hotovo</th><th>Posledný doklad</th><th>Stav</th></tr></thead><tbody>
 ${list.map(c => { const rs = reqsOf(c); return `<tr class="r" data-a="client" data-id="${c.id}" tabindex="0"><td><div class="nm">${esc(c.name)}<small>${esc([c.ico && 'IČO ' + c.ico, c.email || 'bez e-mailu'].filter(Boolean).join(' · '))}</small></div></td>
 <td><div class="dots">${S.dt.map(t => { const r = rs.find(x => x.doc_type_id === t.id); return r ? `<span class="dt ${RS[r.status][1]}" title="${esc(t.label)}: ${RS[r.status][0]}">${esc(t.short)}</span>` : ''; }).join('') || '<small style="color:var(--dim)">' + (c.frequency === 'stvrtrocne' ? 'štvrťročne' : 'bez podkladov') + '</small>'}</div></td>
 <td>${rs.length ? `<div class="mini"><div class="bar"><i data-w="${pct(c)}"></i></div><small>${pct(c)} %</small></div>` : ''}</td><td style="color:var(--mut);white-space:nowrap">${last[c.id] ? fDT(last[c.id]) : '–'}</td><td>${c.active ? tag(CS[cStat(c)]) : tag(['Neaktívny', 't-mut'])}</td></tr>`; }).join('')}
 </tbody></table></section>` : `<section class="panel empty"><h2>${S.cl.length ? 'Nič nenašlo' : 'Zatiaľ nemáte klientov'}</h2><p>${S.cl.length ? 'Skúste iný filter alebo hľadaný výraz.' : 'Pridajte prvého klienta.'}</p>${S.cl.length ? '' : `<div class="acts" style="justify-content:center"><button class="btn pri" data-a="client-new">${ic('plus')}Pridať klienta</button><button class="btn" data-a="demo">Nahrať ukážkové údaje</button></div>`}</section>`}`;
}
function uploadLink(c) { return `${location.origin}${location.pathname.replace(/[^/]*$/, '')}nahrat/?t=${c.upload_token}`; }
async function clientDrawer(id) {
 const c = clById(id); if (!c) return;
 const rs = reqsOf(c);
 const docs = S.ib.filter(m => m.client_id === c.id && m.period === S.period && m.status !== 'ignorovane');
 openLayer(`<div class="dw" role="dialog" aria-modal="true" aria-label="${esc(c.name)}">
 <div class="flt" style="justify-content:space-between"><span class="tag t-mut">${esc(pLabel(S.period))}</span><button class="ibtn" data-close aria-label="Zavrieť">${ic('x')}</button></div>
 <h1 style="font-size:28px;margin-top:14px">${esc(c.name)}</h1>
 <p style="color:var(--mut);margin:6px 0 18px">${esc([c.contact_name, c.email, c.phone].filter(Boolean).join(' · ') || 'Bez kontaktu')}<br>${esc([c.ico && 'IČO ' + c.ico, c.dic && 'DIČ ' + c.dic, c.ic_dph && 'IČ DPH ' + c.ic_dph].filter(Boolean).join(' · '))}${c.vat_mode !== 'nie' ? ` · platiteľ DPH ${c.vat_mode === 'mesacne' ? 'mesačne' : 'štvrťročne'}` : ''}</p>
 ${rs.length ? `<div class="panel pad" style="margin-bottom:16px"><div class="flt" style="justify-content:space-between"><h3>Hotovo ${pct(c)} %</h3>${tag(CS[cStat(c)])}</div><div class="bar" style="margin-top:12px"><i data-w="${pct(c)}"></i></div></div>` : ''}
 <h3>Podklady za ${esc(pLabel(S.period))}</h3>
 ${rs.length ? rs.slice().sort((a, b) => (dtById(a.doc_type_id) || {}).position - (dtById(b.doc_type_id) || {}).position).map(r => `<div class="ck"><span class="dt ${RS[r.status][1]}">${r.status === 'prijate' ? ic('check', 14) : r.status === 'vratene' ? ic('x', 14) : esc((dtById(r.doc_type_id) || {}).short)}</span><div><b>${esc(docName(r))}</b><div class="m">${r.status === 'vratene' ? 'Vrátené: ' + esc(r.return_reason) : r.status === 'prijate' ? 'Prijaté ' + fDT(r.received_at) : r.status === 'netreba' ? 'Tento mesiac netreba' : r.status === 'ciastocne' ? 'Niečo už prišlo, úplnosť ešte nie je potvrdená' : 'Zatiaľ neprišlo' + (remindDay(c.id, r.doc_type_id) ? ` · neurgovať pred ${remindDay(c.id, r.doc_type_id)}. dňom` : '')}</div>${payLine(c, r)}</div>
  <div class="seg" role="radiogroup" aria-label="Stav: ${esc(docName(r))}">${['prijate', 'chyba', 'netreba', 'vratene'].map(s => `<button class="${r.status === s ? 'on' : ''}" role="radio" aria-checked="${r.status === s}" data-a="req" data-id="${r.id}" data-s="${s}">${RS[s][0]}</button>`).join('')}</div></div>`).join('')
  : `<p style="color:var(--mut)">${c.active ? (c.frequency === 'stvrtrocne' && !/-(03|06|09|12)$/.test(S.period) ? 'Klient odovzdáva podklady štvrťročne, za tento mesiac nič.' : 'Klient nemá nastavené žiadne podklady. Doplňte ich cez Upraviť.') : 'Klient je neaktívny.'}</p>`}
 <div class="acts">${missingOf(c).length && c.email ? `<button class="btn pri" data-a="remind-now" data-id="${c.id}">${ic('send')}Pripraviť urgenciu</button>` : ''}<button class="btn" data-a="client-edit" data-id="${c.id}">${ic('edit')}Upraviť</button></div>
 <h3 style="margin-top:24px">Doklady za obdobie</h3>
 ${docs.length ? docs.map(m => `<div class="row" style="padding:10px 0"><span class="src">${ic(srcIc(m))}</span><div style="flex:1"><div class="t1">${esc(m.subject || '(bez predmetu)')}</div><div class="m1">${esc((dtById(m.doc_type_id) || {}).label || '')} · ${fDT(m.received_at)}</div></div><button class="btn sm" data-a="open-ib" data-id="${m.id}">Otvoriť</button></div>`).join('') : '<p style="color:var(--mut)">Zatiaľ žiadne.</p>'}
 <h3 style="margin-top:24px">Odkaz na nahranie dokladov</h3>
 <p style="color:var(--mut);font-size:14px;margin:6px 0 10px">Pošlite ho klientovi, ktorý doklady fotí mobilom alebo ich posiela cez WhatsApp. Cez odkaz nahrá súbory bez prihlásenia a prídu rovno sem.</p>
 <div class="flt"><code class="k" style="flex:1">${esc(uploadLink(c))}</code><button class="btn sm" data-a="copy" data-v="${esc(uploadLink(c))}">${ic('copy')}Kopírovať</button></div>
 <h3 style="margin-top:24px">História</h3><div class="tl" id="hist"><span class="spin"></span></div>
 </div>`);
 try {
  const ev = await DB.q('events', { client_id: c.id }, { order: 'created_at', desc: true, limit: 40 });
  const h = $('#hist'); if (h) h.innerHTML = ev.map(e => `<div class="te">${esc(e.text)}<small>${fDT(e.created_at)}${e.period ? ' · ' + pLabel(e.period) : ''}</small></div>`).join('') || '<p style="color:var(--mut)">Zatiaľ bez záznamov.</p>';
 } catch (e) { const h = $('#hist'); if (h) h.textContent = e.message; }
}
function payLine(c, r) {
 const k = (dtById(r.doc_type_id) || {}).key; if (k !== 'pf' && k !== 'vf' || !['chyba', 'ciastocne'].includes(r.status)) return '';
 const ps = payOf(c.id, k), miss = ps.filter(b => b.status === 'chyba').length, chk = ps.length - miss;
 if (ps.length) return `<div class="m"><a href="#platby/${c.id}">${[miss && `Chýba faktúra: ${platieb(miss)}`, chk && `na kontrolu: ${platieb(chk)}`].filter(Boolean).join(' · ')}</a></div>`;
 if (r.status !== 'ciastocne') return '';
 return `<div class="m">${stmts(c.id).length ? 'Výpis sa nedal celý overiť. Keď sú faktúry všetky, označte Prijaté.' : 'Čakám na bankový výpis, podľa neho zistím, či sú faktúry všetky. Ak ich máte všetky, označte Prijaté.'}</div>`;
}
const remindDay = (cid, tid) => (S.cdt.find(x => x.client_id === cid && x.doc_type_id === tid) || {}).remind_from_day || null;
function clientForm(c) {
 const n = !c; c = c || { name: '', ico: '', dic: '', ic_dph: '', vat_mode: 'nie', frequency: 'mesacne', contact_name: '', email: '', sender_emails: '', phone: '', note: '', active: true };
 const mine = n ? S.dt.filter(t => t.default_required).map(t => t.id) : S.cdt.filter(x => x.client_id === c.id).map(x => x.doc_type_id);
 const o = (v, l, cur) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${l}</option>`;
 openLayer(`<form class="modal" role="dialog" aria-modal="true" aria-label="${n ? 'Nový klient' : 'Upraviť klienta'}" data-form="client" data-id="${n ? '' : c.id}" style="padding:0">
 <div class="ph"><h2>${n ? 'Nový klient' : 'Upraviť klienta'}</h2><button class="ibtn" type="button" data-close aria-label="Zavrieť">${ic('x')}</button></div>
 <div class="form">
  <label class="f full">Názov firmy alebo meno *<input class="in" name="name" required value="${esc(c.name)}"></label>
  <label class="f">IČO<input class="in" name="ico" inputmode="numeric" value="${esc(c.ico)}"></label>
  <label class="f">DIČ<input class="in" name="dic" inputmode="numeric" value="${esc(c.dic)}"></label>
  <label class="f">IČ DPH<input class="in" name="ic_dph" value="${esc(c.ic_dph)}"></label>
  <label class="f">Platiteľ DPH<select class="in" name="vat_mode">${o('nie', 'Nie', c.vat_mode)}${o('mesacne', 'Áno, mesačne', c.vat_mode)}${o('stvrtrocne', 'Áno, štvrťročne', c.vat_mode)}</select></label>
  <label class="f">Podklady odovzdáva<select class="in" name="frequency">${o('mesacne', 'Každý mesiac', c.frequency)}${o('stvrtrocne', 'Raz za štvrťrok', c.frequency)}</select></label>
  <label class="f">Kontaktná osoba<input class="in" name="contact_name" value="${esc(c.contact_name)}"></label>
  <label class="f">E-mail na urgencie<input class="in" type="email" name="email" value="${esc(c.email)}"></label>
  <label class="f">Telefón<input class="in" type="tel" name="phone" value="${esc(c.phone)}"></label>
  <label class="f full">Ďalšie adresy, z ktorých klient posiela doklady<input class="in" name="sender_emails" value="${esc(c.sender_emails)}" placeholder="napr. faktury@firma.sk, uctaren@firma.sk"><small>Podľa nich LessChase spozná klienta. Po potvrdení dokladu sa odosielateľ doplní sám.</small></label>
  <div class="f full">Podklady, ktoré odovzdáva<div class="checks">${S.dt.map(t => `<label><input type="checkbox" name="dt" value="${t.id}" ${mine.includes(t.id) ? 'checked' : ''}>${esc(t.label)}</label>`).join('')}</div></div>
  <div class="f full">Neurgovať pred dňom v mesiaci<div class="rdays">${S.dt.map(t => `<label>${esc(t.label)}<input class="in" type="number" min="1" max="31" step="1" name="rd_${t.id}" value="${remindDay(c.id, t.id) || ''}" placeholder="–"></label>`).join('')}</div><small>Príklad: výpis s dňom 10 sa začne urgovať najskôr 10. deň nasledujúceho mesiaca. Prázdne znamená bežný termín kancelárie.</small></div>
  <label class="f full">Poznámka<textarea class="in" name="note" style="min-height:70px">${esc(c.note)}</textarea></label>
  <div class="checks full"><label><input type="checkbox" name="active" ${c.active ? 'checked' : ''}>Aktívny klient</label></div>
 </div>
 <div class="acts" style="padding:0 20px 20px;margin:0;justify-content:space-between"><div class="flt"><button class="btn pri" type="submit">${ic('check')}Uložiť</button><button class="btn" type="button" data-close>Zrušiť</button></div>${n ? '' : `<button class="btn bad" type="button" data-a="client-del" data-id="${c.id}">${ic('trash')}Odstrániť</button>`}</div>
 </form>`, true);
}
async function saveClient(form) {
 const fd = new FormData(form), id = form.dataset.id;
 const row = { name: fd.get('name').trim() }; ['ico', 'dic', 'ic_dph', 'vat_mode', 'frequency', 'contact_name', 'email', 'sender_emails', 'phone', 'note'].forEach(k => row[k] = (fd.get(k) || '').trim());
 row.ico = row.ico.replace(/\s/g, ''); row.email = row.email.toLowerCase(); row.active = !!fd.get('active');
 if (!row.name) throw new Error('Doplňte názov klienta.');
 const want = fd.getAll('dt');
 let c;
 if (id) c = (await DB.upd('clients', { id }, { ...row, updated_at: new Date().toISOString() }))[0];
 else c = (await DB.ins('clients', [{ ...row, office_id: S.oid }]))[0];
 const have = S.cdt.filter(x => x.client_id === c.id).map(x => x.doc_type_id);
 const rem = have.filter(x => !want.includes(x)), add = want.filter(x => !have.includes(x));
 if (rem.length) { await DB.del('client_doc_types', { client_id: c.id, doc_type_id: rem }); await DB.del('requirements', { client_id: c.id, period: S.period, doc_type_id: rem, status: 'chyba' }); }
 if (add.length) await DB.ins('client_doc_types', add.map(d => ({ client_id: c.id, doc_type_id: d, office_id: S.oid })));
 for (const d of want) { const v = +fd.get('rd_' + d) || null; if (v !== remindDay(c.id, d)) await DB.upd('client_doc_types', { client_id: c.id, doc_type_id: d }, { remind_from_day: v, remind_rule_id: null }); }
 if (!id) await DB.ins('events', [{ office_id: S.oid, client_id: c.id, kind: 'klient', text: 'Klient pridaný' }]);
 return c;
}
function csv() {
 const head = ['Klient', 'IČO', 'E-mail', ...S.dt.map(t => t.label), 'Hotovo %', 'Stav'];
 const rows = activeCl().map(c => { const rs = reqsOf(c); return [c.name, c.ico, c.email, ...S.dt.map(t => { const r = rs.find(x => x.doc_type_id === t.id); return r ? RS[r.status][0] + (r.status === 'vratene' ? ': ' + r.return_reason : '') : ''; }), rs.length ? pct(c) : '', CS[cStat(c)][0]]; });
 const q = v => { v = String(v ?? ''); return /[";\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
 const blob = new Blob(['﻿' + [head, ...rows].map(r => r.map(q).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
 const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `LessChase_podklady_${S.period}.csv`; document.body.appendChild(a); a.click(); a.remove();
 toast('Export uložený');
}

/* ---------- Urgencie ---------- */
function vUrgencie() {
 const D = drafts(), W = S.rm.filter(r => r.status === 'schvalena'), E = S.rm.filter(r => r.status === 'chyba'), O = S.rm.filter(r => r.status === 'odoslana').slice(0, 30);
 const open = [...D, ...E, ...W];
 if (!open.find(r => r.id === S.usel)) S.usel = open[0] ? open[0].id : null;
 const u = S.rm.find(r => r.id === S.usel);
 D.forEach(r => { if (S.uchk[r.id] === undefined) S.uchk[r.id] = true; });
 const nSel = D.filter(r => S.uchk[r.id]).length;
 const mbOk = S.mb && S.mb.enabled && S.mb.has_password;
 const item = r => { const c = clById(r.client_id) || { name: '?' }; return `<div class="uc ${r.id === S.usel ? 'on' : ''}">${r.status === 'koncept' ? `<button class="cbx ${S.uchk[r.id] ? 'on' : ''}" data-a="uchk" data-id="${r.id}" aria-label="Vybrať ${esc(c.name)}" aria-pressed="${!!S.uchk[r.id]}">${S.uchk[r.id] ? ic('check') : ''}</button>` : `<span style="color:${r.status === 'chyba' ? 'var(--cor)' : 'var(--sky)'}">${ic(r.status === 'chyba' ? 'alert' : 'clock', 18)}</span>`}<button class="open" data-a="usel" data-id="${r.id}"><b>${esc(c.name)}</b><div class="m">${esc(pLabel(r.period))} · ${esc(r.to_email)}</div></button><span class="tag ${r.stage > 1 ? 't-bad' : 't-mut'}">${r.stage}. pripomienka</span></div>`; };
 return `<div class="hd"><div><h1>Urgencie</h1><p>Pripomienky pre klientov, ktorým chýbajú podklady. Text vychádza z vašej šablóny, zoznam chýbajúcich podkladov dopĺňa LessChase.</p></div>
 <div class="seg" role="radiogroup" aria-label="Režim urgencií">${[['vypnute', 'Vypnuté'], ['schvalit', 'Schvaľujem pred odoslaním'], ['automaticky', 'Odosielať automaticky']].map(m => `<button role="radio" aria-checked="${S.o.reminder_mode === m[0]}" class="${S.o.reminder_mode === m[0] ? 'on' : ''}" data-a="mode" data-id="${m[0]}">${m[1]}</button>`).join('')}</div></div>
 ${mbOk ? '' : `<div class="err-box" style="margin-bottom:16px">Urgencie sa odosielajú z vašej schránky. Kým ju nepripojíte, zostanú pripravené a neodídu. <a href="#nastavenia/schranka"><b>Pripojiť schránku</b></a></div>`}
 <div class="panel pad" style="display:flex;flex-wrap:wrap;gap:14px;align-items:center;margin-bottom:16px"><span class="ico" style="color:var(--tl)">${ic('clock')}</span><div style="flex:1 1 260px"><b>${{ vypnute: 'Automatická príprava je vypnutá', schvalit: 'LessChase pripraví urgencie, vy ich schválite', automaticky: 'Urgencie odchádzajú automaticky' }[S.o.reminder_mode]}</b><div style="color:var(--mut);font-size:13px">Pracovné dni od ${S.o.send_hour}:00 · začína ${dny(S.o.reminder_start_days)} pred termínom · ďalšia najskôr o ${dny(S.o.reminder_gap_days)} · najviac ${S.o.reminder_max}-krát · <a href="#nastavenia/urgencie">upraviť</a></div></div>
 <button class="btn" data-a="prep-now">${ic('refresh')}Pripraviť za ${esc(pLabel(S.period))}</button>${D.length ? `<button class="btn pri" data-a="approve-sel" ${nSel ? '' : 'disabled'}>${ic('send')}Schváliť a odoslať (${nSel})</button>` : ''}</div>
 <div class="ug">
  <section class="panel" style="overflow:hidden">
   <div class="ph"><h2>Na schválenie</h2><span>${D.length}</span></div>${D.map(item).join('') || '<div class="empty" style="padding:20px">Nič nečaká na schválenie.</div>'}
   ${E.length ? `<div class="ph" style="border-top:1px solid var(--ln)"><h3>Neodoslané pre chybu</h3><span>${E.length}</span></div>${E.map(item).join('')}` : ''}
   ${W.length ? `<div class="ph" style="border-top:1px solid var(--ln)"><h3>Čaká na odoslanie</h3><span>${W.length}</span></div>${W.map(item).join('')}` : ''}
   <div class="ph" style="border-top:1px solid var(--ln)"><h3>Odoslané</h3><span>${S.rm.filter(r => r.status === 'odoslana').length}</span></div>
   ${O.map(r => `<div class="row" style="font-size:14px"><span style="color:var(--tl)">${ic('check', 16)}</span><span style="flex:1">${esc((clById(r.client_id) || {}).name || '')}<br><small style="color:var(--mut)">${r.stage}. pripomienka · ${esc(pLabel(r.period))}</small></span><small style="color:var(--dim)">${fDT(r.sent_at)}</small></div>`).join('') || '<div class="empty" style="padding:20px">Zatiaľ nič.</div>'}
  </section>
  ${u ? `<form class="panel pad" data-form="rem" data-id="${u.id}"><div class="flt" style="justify-content:space-between;margin-bottom:12px"><h2>${u.status === 'koncept' ? 'Náhľad a úprava' : u.status === 'chyba' ? 'Neodoslané' : 'Čaká na odoslanie'}</h2><span class="tag t-mut">Odošle sa z ${esc((S.mb && S.mb.email) || 'vašej schránky')}</span></div>
   ${u.status === 'chyba' ? `<div class="err-box" style="margin-bottom:12px">${esc(u.error)}</div>` : ''}
   ${u.status === 'schvalena' ? `<p style="color:var(--mut);margin:0 0 12px">Schválené ${fDT(u.approved_at)}. Odíde pri najbližšej kontrole, zvyčajne do 15 minút.</p>` : ''}
   <div class="g" style="gap:12px"><label class="f">Komu<input class="in" type="email" name="to" value="${esc(u.to_email)}" required ${u.status === 'schvalena' ? 'readonly' : ''}></label>
   <label class="f">Predmet<input class="in" name="subject" value="${esc(u.subject)}" required ${u.status === 'schvalena' ? 'readonly' : ''}></label>
   <label class="f">Text<textarea class="in" name="body" style="min-height:300px" ${u.status === 'schvalena' ? 'readonly' : ''}>${esc(u.body)}</textarea></label></div>
   <div class="acts">${u.status === 'schvalena' ? `<button class="btn" type="button" data-a="rem-back" data-id="${u.id}">${ic('undo')}Vrátiť do konceptov</button>` : `<button class="btn pri" type="submit">${ic('send')}${u.status === 'chyba' ? 'Skúsiť znova' : 'Schváliť a odoslať'}</button><button class="btn" type="button" data-a="rem-save" data-id="${u.id}">Uložiť úpravu</button><button class="btn bad" type="button" data-a="rem-cancel" data-id="${u.id}">${ic('x')}Neposielať</button>`}</div>
  </form>` : `<section class="panel empty"><h2>Žiadna otvorená urgencia</h2><p>${S.o.reminder_mode === 'vypnute' ? 'Automatická príprava je vypnutá. Urgenciu pripravíte tlačidlom vyššie alebo pri klientovi.' : `LessChase ich pripraví sám ${dny(S.o.reminder_start_days)} pred termínom. Hneď ich pripravíte tlačidlom vyššie.`}</p></section>`}
 </div>`;
}

/* ---------- Výsledky (čo LessChase urobil a koľko času to ušetrilo) ---------- */
const SAVE_DEF = { save_doc_min: 3, save_check_min: 1, save_reminder_min: 5, save_approve_min: 1, save_match_min: 1, save_hour_rate: 15 };
const saveVal = k => Number(S.o[k] ?? SAVE_DEF[k]);
const WORK0 = { docs_auto: 0, docs_confirmed: 0, docs_fixed: 0, reminders_sent: 0, reminders_approved: 0, payments_matched: 0, payments_missing: 0, payments_decided: 0 };
const workOf = p => ({ period: p, ...WORK0, ...(S.wr || []).find(x => x.period === p) });
const nf = (n, d = 1) => Number(n).toLocaleString('sk-SK', { maximumFractionDigits: d });
const fMin = m => { const a = Math.round(Math.abs(m)), h = Math.floor(a / 60), r = a % 60; return (m < 0 && a ? '−' : '') + (h ? `${h} h${r ? ` ${r} min` : ''}` : `${r} min`); };
function saving(w) {
 w = { ...WORK0, ...w };
 const lines = [
  ['Doklady, ktoré zaradil sám', w.docs_auto, saveVal('save_doc_min'), 1],
  ['Doklady, pri ktorých ste jeho návrh len potvrdili', w.docs_confirmed, saveVal('save_doc_min'), 1],
  ['Odoslané urgencie', w.reminders_sent, saveVal('save_reminder_min'), 1],
  ['Platby z výpisu, ku ktorým sám našiel faktúru', w.payments_matched, saveVal('save_match_min'), 1],
  ['Vaša kontrola dokladov a platieb', w.docs_confirmed + w.docs_fixed + w.payments_decided, saveVal('save_check_min'), -1],
  ['Vaše schvaľovanie urgencií', w.reminders_approved, saveVal('save_approve_min'), -1]
 ].map(([label, n, min, sign]) => ({ label, n, min, sign, total: sign * n * min }));
 return { lines, net: lines.reduce((a, l) => a + l.total, 0) };
}
const eur = m => nf(m / 60 * saveVal('save_hour_rate'), 0) + ' €';
function vVysledky() {
 const head = `<div class="hd"><div><h1>Výsledky</h1><p>Čo LessChase urobil s podkladmi za ${esc(pLabel(S.period))} a koľko času vám tým odhadom ušetril. Počty sú zo skutočných záznamov, čas je odhad podľa vašich predpokladov.</p></div></div>`;
 if (!S.wr) return head + '<section class="panel empty"><h2>Prehľad sa nepodarilo načítať</h2><p>Skúste to o chvíľu znova.</p></section>';
 const w = workOf(S.period), sv = saving(w), docs = w.docs_auto + w.docs_confirmed;
 const field = (k, l, max) => `<label class="f">${l}<input class="in" type="number" name="${k}" min="0" max="${max}" step="0.5" required value="${saveVal(k)}"></label>`;
 return `${head}
 <div class="g kpis">${[
   ['Ušetrený čas (odhad)', fMin(sv.net), 'po odpočítaní vašej kontroly', 'clock'],
   ['Zaradené doklady', docs, w.docs_auto === docs ? 'všetky bez vášho zásahu' : `${w.docs_auto} bez vášho zásahu, ${w.docs_confirmed} ste potvrdili`, 'file'],
   ['Spárované platby', w.payments_matched, w.payments_missing ? `pri ${w.payments_missing} ${w.payments_missing === 1 ? 'platbe' : 'platbách'} chýba faktúra` : 'z bankových výpisov', 'link'],
   ['Odoslané urgencie', w.reminders_sent, w.reminders_approved ? `${w.reminders_approved} ste schválili` : 'bez vášho zásahu', 'send'],
   ['Hodnota času (odhad)', eur(sv.net), `pri ${nf(saveVal('save_hour_rate'), 2)} € za hodinu práce`, 'trend']]
  .map(k => `<div class="panel kpi"><div class="l"><span class="ico">${ic(k[3])}</span>${k[0]}</div><div class="v">${k[1]}</div><div class="s">${docs || w.reminders_sent || w.payments_matched || w.payments_missing || k[3] === 'trend' || k[3] === 'clock' ? k[2] : 'za toto obdobie zatiaľ nič'}</div></div>`).join('')}</div>
 <div class="g two">
  <section class="panel"><div class="ph"><h2>Ako odhad vznikol</h2><span>${esc(pLabel(S.period))}</span></div>
   <div class="tbl"><table class="ct wr"><thead><tr><th>Úkon</th><th>Počet</th><th>Minút</th><th>Spolu</th></tr></thead><tbody>
   ${sv.lines.map(l => `<tr><td>${l.label}</td><td>${l.n}</td><td>${nf(l.min)}</td><td>${l.total < 0 ? '' : l.total ? '+' : ''}${fMin(l.total)}</td></tr>`).join('')}
   </tbody><tfoot><tr><th scope="row" colspan="3">Ušetrený čas</th><td>${fMin(sv.net)}</td></tr></tfoot></table></div>
   <p class="wrn">${w.docs_fixed ? `Doklady, pri ktorých ste museli niečo zmeniť alebo doplniť (${w.docs_fixed}), sa ako úspora nerátajú. ` : ''}Doklady, ktoré ste nahrali sami, a doklady čakajúce na potvrdenie v prehľade nie sú. Platby bez faktúry sa ako úspora nerátajú.</p>
  </section>
  <form class="panel" data-form="saveset"><div class="ph"><h2>Predpoklady</h2>${S.o.save_set_at ? tag(['Vaše hodnoty', 't-ok']) : tag(['Predvolené odhady', 't-mut'])}</div>
   <div class="form"><p class="full" style="margin:0;color:var(--mut);font-size:14px">${S.o.save_set_at ? `Uložené ${fDT(S.o.save_set_at)}. Zmena prepočíta všetky obdobia.` : 'Zatiaľ počítame s našimi odhadmi. Zadajte, koľko to trvá u vás, a výsledok bude presnejší.'}</p>
   ${field('save_doc_min', 'Ručné zaradenie jedného dokladu (min)', 120)}${field('save_check_min', 'Kontrola dokladu alebo platby (min)', 120)}
   ${field('save_reminder_min', 'Ručné napísanie jednej urgencie (min)', 120)}${field('save_approve_min', 'Schválenie jednej urgencie (min)', 120)}
   ${field('save_match_min', 'Ručné dohľadanie faktúry k platbe (min)', 120)}${field('save_hour_rate', 'Cena hodiny práce (€)', 1000)}
   <div class="full"><button class="btn pri" type="submit">Uložiť a prepočítať</button></div></div></form>
 </div>
 ${S.wr.length ? `<section class="panel" style="margin-top:16px"><div class="ph"><h2>Podľa období</h2><span>najviac 12 posledných</span></div><div class="tbl"><table class="ct wr obd"><thead><tr><th>Obdobie</th><th>Doklady</th><th>Platby</th><th>Urgencie</th><th>Čas</th><th>Hodnota</th></tr></thead><tbody>
 ${S.wr.map(x => { const n = saving(x).net; return `<tr><td>${esc(pLabel(x.period))}</td><td>${x.docs_auto + x.docs_confirmed}</td><td>${x.payments_matched || 0}</td><td>${x.reminders_sent}</td><td>${fMin(n)}</td><td>${eur(n)}</td></tr>`; }).join('')}</tbody></table></div></section>` : ''}`;
}

/* ---------- Nastavenia ---------- */
const PROV = { gmail: ['Gmail', 'imap.gmail.com', 993, 'smtp.gmail.com', 465], websupport: ['Websupport', 'imap.websupport.sk', 993, 'smtp.websupport.sk', 465], iny: ['Iný (IMAP)', '', 993, '', 465] };
const SECS = [['kancelaria', 'Kancelária'], ['schranka', 'Schránka'], ['urgencie', 'Urgencie'], ['prirucka', 'Pracovná príručka'], ['podklady', 'Podklady'], ['ai', 'AI a upozornenia'], ['ucet', 'Účet a bezpečnosť']];
function vNastavenia() {
 const o = S.o, mb = S.mb || {}, pv = PROV[mb.provider] ? mb.provider : 'iny';
 if (sub) afterFns.push(() => { const e = document.getElementById('s-' + sub); if (e) e.scrollIntoView({ block: 'start' }); });
 return `<div class="hd"><div><h1>Nastavenia</h1><p>${esc(o.name)} · údaje uložené v EÚ (Frankfurt) · prístup len s heslom</p></div></div>
 <div class="st"><nav class="panel sn" aria-label="Sekcie nastavení">${SECS.map(s => `<a class="nav ${sub === s[0] ? 'on' : ''}" href="#nastavenia/${s[0]}">${s[1]}</a>`).join('')}</nav>
 <div class="g">
 <form class="panel sec" id="s-kancelaria" data-form="office"><div class="ph"><h2>Kancelária</h2><span>objaví sa v podpise urgencií</span></div>
  <div class="form"><label class="f">Názov kancelárie<input class="in" name="name" required value="${esc(o.name)}"></label>
  <label class="f">IČO<input class="in" name="ico" value="${esc(o.ico)}"><small>LessChase ho na dokladoch ignoruje, aby si vás nepomýlil s klientom.</small></label>
  <label class="f">E-mail<input class="in" type="email" name="email" value="${esc(o.email)}"></label><label class="f">Telefón<input class="in" name="phone" value="${esc(o.phone)}"></label>
  <label class="f">Termín podkladov<select class="in" name="deadline_day">${Array.from({ length: 28 }, (_, i) => i + 1).map(d => `<option value="${d}" ${d === o.deadline_day ? 'selected' : ''}>${d}. deň nasledujúceho mesiaca</option>`).join('')}</select></label>
  <label class="f full">Podpis v e-mailoch<textarea class="in" name="signature" style="min-height:110px">${esc(o.signature)}</textarea></label>
  <div class="full"><button class="btn pri" type="submit">Uložiť</button></div></div></form>

 <form class="panel sec" id="s-schranka" data-form="mailbox"><div class="ph"><h2>Schránka</h2>${mb.enabled && mb.has_password ? (mb.last_error ? tag(['Chyba', 't-bad']) : tag(['Pripojená', 't-ok'])) : tag(['Nepripojená', 't-mut'])}</div>
  <div class="form">
  <p class="full" style="margin:0;color:var(--mut);font-size:14px">Adresa, na ktorú vám klienti posielajú doklady. LessChase z nej každých 10 až 15 minút stiahne nové prílohy a odosiela z nej urgencie. Správy v schránke nemení ani nemaže.</p>
  ${mb.last_error ? `<div class="err-box full">${esc(mb.last_error)}</div>` : ''}
  <label class="f">Poskytovateľ<select class="in" name="provider" id="prov">${Object.entries(PROV).map(([k, v]) => `<option value="${k}" ${k === pv ? 'selected' : ''}>${v[0]}</option>`).join('')}</select></label>
  <label class="f">E-mailová adresa<input class="in" type="email" name="email" value="${esc(mb.email)}" required></label>
  <label class="f">${pv === 'gmail' ? 'Heslo aplikácie (16 znakov)' : 'Heslo k schránke'}<input class="in" type="password" name="password" autocomplete="new-password" placeholder="${mb.has_password ? '•••••••• uložené, zmeníte zadaním nového' : ''}"><small>Uloží sa šifrovane na serveri. Prehliadač ho už nikdy nezobrazí.</small></label>
  <label class="f">Priečinok<input class="in" name="imap_folder" value="${esc(mb.imap_folder || 'INBOX')}"></label>
  <details class="full" ${pv === 'iny' ? 'open' : ''}><summary style="cursor:pointer;color:var(--mut);min-height:32px">Pokročilé: servery</summary><div class="form" style="padding:12px 0 0">
   <label class="f">IMAP server<input class="in" name="imap_host" id="imh" value="${esc(mb.imap_host)}"></label><label class="f">IMAP port<input class="in" type="number" name="imap_port" id="imp" value="${mb.imap_port || 993}"></label>
   <label class="f">SMTP server<input class="in" name="smtp_host" id="smh" value="${esc(mb.smtp_host)}"></label><label class="f">SMTP port<input class="in" type="number" name="smtp_port" id="smp" value="${mb.smtp_port || 465}"></label>
   <label class="f">Prihlasovacie meno<input class="in" name="username" value="${esc(mb.username)}" placeholder="rovnaké ako e-mail"></label></div></details>
  ${pv === 'gmail' ? `<div class="why full"><b>Ako získať heslo aplikácie v Gmaile</b>1. V účte Google zapnite dvojstupňové overenie. 2. Otvorte <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener">myaccount.google.com/apppasswords</a>. 3. Zadajte názov LessChase a kliknite na Vytvoriť. 4. Skopírujte 16 písmen sem. Bežné heslo k Gmailu nefunguje.</div>` : ''}
  <div class="checks full"><label><input type="checkbox" name="enabled" ${mb.enabled ? 'checked' : ''}>Sťahovať doklady a odosielať urgencie z tejto schránky</label></div>
  <div class="full flt"><button class="btn pri" type="submit">Uložiť schránku</button><button class="btn" type="button" data-a="resync">${ic('refresh')}Načítať znova posledných 14 dní</button><span style="color:var(--mut);font-size:13px">Posledná kontrola: ${ago(mb.last_sync)}</span></div>
  </div></form>

 <form class="panel sec" id="s-urgencie" data-form="remset"><div class="ph"><h2>Urgencie</h2><span>kedy a čo LessChase pošle</span></div>
  <div class="form">
  <label class="f">Začať urgovať<select class="in" name="reminder_start_days">${[0, 1, 2, 3, 4, 5, 7, 10, 14].map(d => `<option value="${d}" ${d === o.reminder_start_days ? 'selected' : ''}>${d ? dny(d) + ' pred termínom' : 'v deň termínu'}</option>`).join('')}</select></label>
  <label class="f">Ďalšia pripomienka najskôr o<select class="in" name="reminder_gap_days">${[1, 2, 3, 4, 5, 7].map(d => `<option value="${d}" ${d === o.reminder_gap_days ? 'selected' : ''}>${dny(d)}</option>`).join('')}</select></label>
  <label class="f">Najviac pripomienok za obdobie<select class="in" name="reminder_max">${[1, 2, 3, 4, 5, 6].map(d => `<option value="${d}" ${d === o.reminder_max ? 'selected' : ''}>${d}</option>`).join('')}</select></label>
  <label class="f">Odosielať od<select class="in" name="send_hour">${Array.from({ length: 13 }, (_, i) => i + 6).map(h => `<option value="${h}" ${h === o.send_hour ? 'selected' : ''}>${h}:00</option>`).join('')}</select></label>
  <label class="f full">Predmet<input class="in" name="subject_tpl" value="${esc(o.subject_tpl)}"></label>
  <label class="f full">Text<textarea class="in" name="body_tpl" style="min-height:200px">${esc(o.body_tpl)}</textarea><small>Doplní sa automaticky: {obdobie} november 2026 · {klient} názov klienta · {zoznam} chýbajúce podklady · {termin} termín · {podpis} váš podpis</small></label>
  <div class="full"><button class="btn pri" type="submit">Uložiť</button></div></div></form>

 <section class="panel sec" id="s-prirucka"><div class="ph"><h2>Pracovná príručka</h2><span>čo sa LessChase o vašej kancelárii naučil</span></div>
  <p style="margin:0;padding:0 20px 8px;color:var(--mut);font-size:14px">LessChase sa podľa týchto pravidiel riadi pri každom doklade, odpovedi klienta aj v rozhovore. Pravidlá pribúdajú z rozhovoru a z vašich odpovedí na jeho otázky. Ak pravidlo posúva urgencie, LessChase do niekoľkých minút nastaví deň pri klientovi. Keď pravidlo odstránite, zruší sa aj toto nastavenie.</p>
  <div class="hbe">${S.hb.map(h => `<div class="row"><span class="src">${ic(h.source === 'rucne' ? 'edit' : h.source === 'odpoved' ? 'check' : 'chat')}</span><div style="flex:1"><div class="t1" style="white-space:normal">${esc(h.text)}</div><div class="m1">${{ rucne: 'pridané ručne', rozhovor: 'z rozhovoru', odpoved: 'z vašej odpovede', nasadenie: 'pri nasadení' }[h.source] || ''} · ${fDT(h.created_at)}</div></div><button class="btn sm bad" data-a="hb-del" data-id="${h.id}" aria-label="Odstrániť pravidlo">${ic('trash')}</button></div>`).join('') || '<div class="empty"><p>Zatiaľ žiadne pravidlá.</p></div>'}</div>
  <form class="form" data-form="hb"><label class="f full">Nové pravidlo<textarea class="in" name="text" style="min-height:70px" placeholder="Napr. Pekáreň Lipa posiela výpisy vždy až 10. deň, neurguj ich skôr." required></textarea></label><div class="full"><button class="btn pri" type="submit">${ic('plus')}Pridať pravidlo</button></div></form></section>

 <section class="panel sec" id="s-podklady"><div class="ph"><h2>Podklady</h2><span>čo klienti odovzdávajú</span></div>
  <div class="tbl"><table class="ct"><thead><tr><th>Skratka</th><th>Názov</th><th>Kľúčové slová na rozpoznanie</th><th>Nový klient</th><th></th></tr></thead><tbody>
  ${S.dt.map(t => `<tr><td><input class="in" style="width:70px" maxlength="3" data-dt="${t.id}" data-k="short" value="${esc(t.short)}" aria-label="Skratka"></td><td><input class="in" data-dt="${t.id}" data-k="label" value="${esc(t.label)}" aria-label="Názov"></td><td><input class="in" data-dt="${t.id}" data-k="keywords" value="${esc(t.keywords)}" aria-label="Kľúčové slová"></td><td><label class="checks" style="display:flex"><label><input type="checkbox" data-dt="${t.id}" data-k="default_required" ${t.default_required ? 'checked' : ''}>predvolene</label></label></td><td>${S.cl.length ? '' : `<button class="btn sm bad" data-a="dt-del" data-id="${t.id}" aria-label="Odstrániť">${ic('trash')}</button>`}</td></tr>`).join('')}
  </tbody></table></div>
  <div class="acts" style="padding:0 20px 20px"><button class="btn pri" data-a="dt-save">Uložiť zmeny</button><button class="btn" data-a="dt-add">${ic('plus')}Pridať podklad</button></div></section>

 <section class="panel sec" id="s-ai"><div class="ph"><h2>AI a upozornenia</h2><span>obsah dokladov číta externá AI, spracovanie nemusí prebiehať v EÚ</span></div>
  <div class="opt"><div><b>Rozpoznávanie podľa pravidiel</b><small>Odosielateľ, IČO na doklade, názov súboru, text PDF a kľúčové slová. Beží vždy.</small></div>${tag(['Zapnuté', 't-ok'])}</div>
  <div class="opt"><div><b>Čítanie obsahu cez AI</b><small>${o.ai_available ? 'Prečíta dodávateľa, sumu, dátumy a obdobie aj z neštandardných dokladov.' : 'Zapne sa po aktivácii na serveri. Dovtedy LessChase triedi podľa pravidiel.'}</small></div><button class="sw" role="switch" aria-checked="${o.ai_enabled && o.ai_available}" aria-label="Čítanie obsahu cez AI" data-a="ai" ${o.ai_available ? '' : 'disabled'}></button></div>
  <form class="opt" data-form="notify"><div><b>Upozornenia správcovi</b><small>Keď si LessChase nie je istý, pošle e-mail s otázkami (najviac raz za 30 minút).</small></div><span class="flt"><input class="in" type="email" name="notify_email" style="width:240px" placeholder="${esc(o.email || (S.mb && S.mb.email) || 'e-mail správcu')}" value="${esc(o.notify_email || '')}" aria-label="E-mail pre upozornenia"><label class="checks"><label><input type="checkbox" name="notify_questions" ${o.notify_questions !== false ? 'checked' : ''}>zapnuté</label></label><button class="btn sm" type="submit">Uložiť</button></span></form>
  <div class="opt"><div><b>Odškrtnúť automaticky od istoty</b><small>Pod touto hranicou doklad čaká na vaše potvrdenie.</small></div><select class="in" style="width:110px" data-a="thr" aria-label="Hranica istoty">${[70, 80, 85, 90, 95, 100].map(v => `<option value="${v}" ${v === o.auto_threshold ? 'selected' : ''}>${v === 100 ? 'nikdy' : v + ' %'}</option>`).join('')}</select></div>
 </section>

 <section class="panel sec" id="s-ucet"><div class="ph"><h2>Účet a bezpečnosť</h2><span>${ic('shield', 16)}</span></div>
  <form class="form" data-form="me"><label class="f">Vaše meno<input class="in" name="full" value="${esc((S.me && S.me.full_name) || '')}"></label><label class="f">Prihlasovací e-mail<input class="in" value="${esc(S.user.email)}" readonly></label><div class="full"><button class="btn" type="submit">Uložiť meno</button></div></form>
  <form class="form" data-form="pw" style="border-top:1px solid var(--ln)"><label class="f">Nové heslo<input class="in" type="password" name="pw" minlength="10" autocomplete="new-password" required></label><label class="f">Zopakujte heslo<input class="in" type="password" name="pw2" minlength="10" autocomplete="new-password" required></label><div class="full"><button class="btn" type="submit">Zmeniť heslo</button></div></form>
  <div class="opt"><div><b>Vzhľad</b><small>Tmavý alebo svetlý režim</small></div><button class="btn sm" data-a="theme">${ic('moon')}Prepnúť</button></div>
  ${S.cl.length ? (o.is_demo ? `<div class="opt"><div><b>Ukážkové údaje</b><small>Odstráni ukážkových klientov, doklady aj urgencie.</small></div><button class="btn sm bad" data-a="demo-del">Odstrániť ukážku</button></div>` : '') : `<div class="opt"><div><b>Ukážkové údaje</b><small>Nahrá 10 fiktívnych klientov, aby ste si mohli všetko vyskúšať.</small></div><button class="btn sm" data-a="demo">Nahrať</button></div>`}
  <div class="opt"><div><b>Odhlásiť sa</b><small>Na tomto zariadení</small></div><button class="btn sm" data-a="logout">${ic('out')}Odhlásiť</button></div>
 </section>
 </div></div>`;
}

/* ---------- nahranie dokladu ---------- */
function uploadModal(clientId) {
 openLayer(`<form class="modal" role="dialog" aria-modal="true" aria-label="Nahrať doklad" data-form="upload" style="padding:0">
 <div class="ph"><h2>Nahrať doklad</h2><button class="ibtn" type="button" data-close aria-label="Zavrieť">${ic('x')}</button></div>
 <div class="form"><p class="full" style="margin:0;color:var(--mut);font-size:14px">Napríklad fotky dokladov, ktoré vám klient poslal cez WhatsApp. Ak klienta nevyberiete, LessChase ho skúsi rozpoznať sám.</p>
 <label class="f full">Súbory (PDF, foto, XML, najviac 25 MB)<input class="in" type="file" name="files" multiple required accept=".pdf,.jpg,.jpeg,.png,.heic,.webp,.xml,.isdoc,.csv,.xlsx,.xls,.doc,.docx,.zip,.txt"></label>
 <label class="f">Klient<select class="in" name="client"><option value="">rozpoznať automaticky</option>${activeCl().map(c => `<option value="${c.id}" ${c.id === clientId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
 <label class="f">Podklad<select class="in" name="type"><option value="">rozpoznať automaticky</option>${S.dt.map(t => `<option value="${t.id}">${esc(t.label)}</option>`).join('')}</select></label>
 <label class="f">Obdobie<select class="in" name="period">${periods().map(p => `<option value="${p}" ${p === S.period ? 'selected' : ''}>${pLabel(p)}</option>`).join('')}</select></label>
 <div class="full flt"><button class="btn pri" type="submit">${ic('up')}Nahrať</button><button class="btn" type="button" data-close>Zrušiť</button></div></div></form>`, true);
}
const safeName = n => n.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.\-]+/g, '_').slice(-80) || 'subor';
async function doUpload(form) {
 const fd = new FormData(form); const files = [...form.files.files]; const cl = fd.get('client'), ty = fd.get('type'), per = fd.get('period');
 if (!files.length) throw new Error('Vyberte súbor.');
 for (const f of files) if (f.size > 25 * 1048576) throw new Error(`${f.name} je väčší ako 25 MB.`);
 const name = (S.me && S.me.full_name) || S.user.email;
 for (const f of files) {
  const [m] = await DB.ins('inbox', [{ office_id: S.oid, source: 'rucne', from_name: name, subject: f.name, status: 'na_potvrdenie', processed: false, client_id: cl || null, doc_type_id: ty || null, period: per }]);
  const path = `${S.oid}/rucne/${m.id}/${safeName(f.name)}`;
  await DB.upload(path, f);
  await DB.ins('attachments', [{ office_id: S.oid, inbox_id: m.id, filename: f.name, mime: f.type || '', size: f.size, storage_path: path }]);
  if (cl && ty) await DB.rpc('confirm_inbox', { p_id: m.id, p_client: cl, p_doc_type: ty, p_period: per });
 }
 return files.length;
}

/* ---------- paleta ---------- */
function palette() {
 openLayer(`<div class="pb" role="dialog" aria-modal="true" aria-label="Hľadať"><input id="pq" placeholder="Klient, IČO, doklad…" autocomplete="off" aria-label="Hľadať"><div id="pr"></div></div>`, true);
 const draw = () => { const q = $('#pq').value.trim().toLowerCase();
  const cs = S.cl.filter(c => !q || (c.name + ' ' + c.ico + ' ' + c.email).toLowerCase().includes(q)).slice(0, 7).map(c => `<button class="pr" data-a="pal-c" data-id="${c.id}">${ic('users')}${esc(c.name)}<small>klient</small></button>`);
  const ms = q ? S.ib.filter(m => (m.subject + ' ' + m.from_email + ' ' + m.from_name).toLowerCase().includes(q)).slice(0, 5).map(m => `<button class="pr" data-a="pal-m" data-id="${m.id}">${ic('file')}${esc(m.subject || m.from_email)}<small>${fDT(m.received_at)}</small></button>`) : [];
  const nv = NAV.filter(n => !q || n[1].toLowerCase().includes(q)).map(n => `<button class="pr" data-a="pal-n" data-id="${n[0]}">${ic(n[2])}${n[1]}<small>stránka</small></button>`);
  $('#pr').innerHTML = [...cs, ...ms, ...nv].join('') || '<div class="empty">Nič sa nenašlo</div>'; };
 $('#pq').addEventListener('input', draw); draw();
}

/* ---------- udalosti ---------- */
document.addEventListener('click', async e => {
 const t = e.target;
 if (t.matches('.layer[data-close]') || t.closest('button[data-close]')) { closeLayer(); return; }
 const g = t.closest('[data-a]'); if (!g) return;
 const a = g.dataset.a, id = g.dataset.id;
 const re = async () => { await loadAll(); render(true); };
 switch (a) {
  case 'forgot': forgotView(); break;
  case 'tologin': loginView(); break;
  case 'logout': await DB.signOut(); S.oid = null; S.user = null; loginView(); break;
  case 'theme': { const n = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'; document.documentElement.dataset.theme = n; try { localStorage.setItem('lc-theme', n); } catch (x) {} break; }
  case 'palette': palette(); break;
  case 'pal-c': closeLayer(); location.hash = '#klienti'; setTimeout(() => clientDrawer(id), 50); break;
  case 'pal-m': closeLayer(); S.sel = id; S.ibf = 'vsetko'; location.hash = '#dorucene/vsetko'; render(); break;
  case 'pal-n': closeLayer(); location.hash = '#' + id; break;
  case 'open-ib': e.preventDefault(); closeLayer(); S.sel = id; S.ibf = (IBF.cakaju[1](S.ib.find(m => m.id === id) || {})) ? 'cakaju' : 'vsetko'; if (location.hash !== '#dorucene') location.hash = '#dorucene'; else render(); break;
  case 'ibf': S.ibf = id; S.sel = null; history.replaceState(null, '', '#dorucene/' + id); sub = id; render(true); break;
  case 'sel': S.sel = id; render(true); break;
  case 'file': S.file[g.dataset.m] = id; render(true); break;
  case 'dl': { const f = S.at.find(x => x.id === id); await run(async () => { window.open(await DB.url(f.storage_path, f.filename), '_blank', 'noopener'); }); break; }
  case 'upload': uploadModal(); break;
  case 'ib-ignore': await run(async () => { await DB.upd('inbox', { id }, { status: 'ignorovane', processed: true }); await re(); }, 'Označené, že nejde o doklad'); break;
  case 'ib-restore': await run(async () => { await DB.upd('inbox', { id }, { status: 'na_potvrdenie' }); await re(); }, 'Obnovené'); break;
  case 'ib-undo': await run(async () => { const m = S.ib.find(x => x.id === id);
   await DB.rpc('undo_inbox', { p_id: m.id }); S.ibf = 'cakaju'; await re(); }, 'Doklad čaká znova na potvrdenie'); break;
  case 'ib-return': { const f = g.closest('form'), fd = new FormData(f);
   if (!fd.get('client') || !fd.get('type')) { toast('Najprv vyberte klienta a podklad.', true); break; }
   openLayer(`<form class="modal" role="dialog" aria-modal="true" aria-label="Vrátiť klientovi" data-form="ret" data-id="${id}" data-c="${esc(fd.get('client'))}" data-t="${esc(fd.get('type'))}" data-p="${esc(fd.get('period'))}"><h2>Vrátiť klientovi na opravu</h2><p style="color:var(--mut)">Dôvod sa objaví v najbližšej urgencii, napríklad „výpis končí 27. 11., chýbajú posledné dni mesiaca“.</p><label class="f">Dôvod<textarea class="in" name="reason" required autofocus style="min-height:90px"></textarea></label><div class="acts"><button class="btn pri" type="submit">Vrátiť</button><button class="btn" type="button" data-close>Zrušiť</button></div></form>`, true); break; }
  case 'cf': S.cf = id; history.replaceState(null, '', '#klienti/' + id); sub = id; render(true); break;
  case 'client': clientDrawer(id); break;
  case 'client-new': clientForm(); break;
  case 'client-edit': clientForm(clById(id)); break;
  case 'client-del': { const c = clById(id);
   openLayer(`<div class="modal" role="dialog" aria-modal="true" aria-label="Odstrániť klienta"><h2>Odstrániť klienta ${esc(c.name)}?</h2><p style="color:var(--mut)">Zmažú sa aj jeho podklady, história a urgencie. Doklady v Doručených zostanú bez priradenia. Ak s klientom len prestávate spolupracovať, stačí ho označiť ako neaktívneho.</p><div class="acts"><button class="btn bad" data-a="client-del2" data-id="${c.id}">${ic('trash')}Odstrániť natrvalo</button><button class="btn" data-close>Zrušiť</button></div></div>`, true); break; }
  case 'client-del2': await run(async () => { await DB.del('clients', { id }); closeLayer(); await re(); }, 'Klient odstránený'); break;
  case 'pall': S.pall = !!id; render(true); break;
  case 'pay-yes': { const b = S.pl.find(x => x.id === id); await decide(id, 'sparovane', b.doc_id); break; }
  case 'pay-miss': await decide(id, 'chyba'); break;
  case 'pay-back': await decide(id, 'robot'); break;
  case 'pay-no2': await decide(id, 'netreba', null, g.dataset.r === '1'); break;
  case 'pay-no': { const b = S.pl.find(x => x.id === id);
   openLayer(`<div class="modal" role="dialog" aria-modal="true" aria-label="Faktúru netreba"><h2>Faktúru netreba</h2><p style="color:var(--mut)">${esc(b.party || b.note || 'Platba')}, ${amt(b.amount, b.currency)}. Má to platiť aj pri ďalších platbách ${b.amount < 0 ? 'tomuto príjemcovi' : 'od tohto platiteľa'}?</p><div class="acts"><button class="btn pri" data-a="pay-no2" data-id="${id}" data-r="0">Len táto platba</button>${b.party || b.iban ? `<button class="btn" data-a="pay-no2" data-id="${id}" data-r="1">Platí vždy</button>` : ''}<button class="btn" data-close>Zrušiť</button></div></div>`, true); break; }
  case 'pay-doc': { const b = S.pl.find(x => x.id === id), used = new Set(S.pl.filter(x => x.status === 'sparovane').map(x => x.doc_id)), ks = b.amount < 0 ? ['pf', 'pk'] : ['vf'];
   const ds = S.ib.filter(m => m.client_id === b.client_id && !used.has(m.id) && ['priradene', 'potvrdene'].includes(m.status) && ks.includes((dtById(m.doc_type_id) || {}).key)).slice(0, 60);
   openLayer(`<form class="modal" role="dialog" aria-modal="true" aria-label="Faktúru máme" data-form="paydoc" data-id="${id}"><h2>Ktorá faktúra patrí k platbe?</h2><p style="color:var(--mut)">${esc(b.party || b.note || 'Platba')}, ${amt(b.amount, b.currency)}</p><label class="f">Faktúra<select class="in" name="doc"><option value="">Máme ju inak, napríklad na papieri</option>${ds.map(m => `<option value="${m.id}" ${m.id === b.doc_id ? 'selected' : ''}>${esc(docLabel(m))}</option>`).join('')}</select></label><div class="acts"><button class="btn pri" type="submit">Uložiť</button><button class="btn" type="button" data-close>Zrušiť</button></div></form>`, true); break; }
  case 'req': { const r = S.rq.find(x => x.id === id), s = g.dataset.s;
   if (s === 'vratene') { openLayer(`<form class="modal" role="dialog" aria-modal="true" aria-label="Dôvod vrátenia" data-form="reqret" data-id="${id}"><h2>Prečo vraciate ${esc(docName(r).toLowerCase())}?</h2><label class="f">Dôvod<textarea class="in" name="reason" required autofocus style="min-height:90px"></textarea></label><div class="acts"><button class="btn pri" type="submit">Uložiť</button><button class="btn" type="button" data-a="client" data-id="${r.client_id}">Späť</button></div></form>`, true); break; }
   await run(async () => { await DB.rpc('set_requirement', { p_client: r.client_id, p_doc_type: r.doc_type_id, p_period: S.period, p_status: s, p_reason: '' }); await loadPeriod(); render(true); clientDrawer(r.client_id); }); break; }
  case 'remind-now': await run(async () => { const n = await DB.rpc('prepare_reminders', { p_office: S.oid, p_period: S.period, p_now: true, p_client: id }); await loadAll(); closeLayer();
   const r = S.rm.find(x => x.client_id === id && ['koncept', 'schvalena'].includes(x.status)); if (r) S.usel = r.id; location.hash = '#urgencie'; render(); return n; }, n => n ? 'Urgencia pripravená na schválenie' : 'Urgencia už čaká na schválenie alebo limit pripomienok je vyčerpaný'); break;
  case 'copy': try { await navigator.clipboard.writeText(g.dataset.v); toast('Odkaz skopírovaný'); } catch (x) { toast('Kopírovanie nefunguje, označte odkaz ručne.', true); } break;
  case 'csv': csv(); break;
  case 'sugg': { const t = $('textarea[name="m"]'); if (t) { t.value = g.dataset.v; t.focus(); } break; }
  case 'q-ans': { const q = S.qs.find(x => x.id === id), i = +g.dataset.i, o = q && q.options[i]; if (!o) break;
   if (o.action === 'open' && q.inbox_id) { S.sel = q.inbox_id; S.ibf = 'vsetko'; location.hash = '#dorucene/vsetko'; render(); break; }
   if (o.action === 'payments') { await openPay(o.client_id, o.period); break; }
   await run(async () => { await DB.rpc('answer_question', { p_id: id, p_choice: i, p_note: '' }); await re(); }, { confirm: 'Zaradené. Ďakujem, nabudúce to už budem vedieť.', ignore: 'Označené, že nejde o doklad' }[o.action] || 'Ďakujem'); break; }
  case 'hb-del': await run(async () => { await DB.del('handbook', { id }); await re(); }, 'Pravidlo odstránené'); break;
  case 'demo': await run(async () => { if (!S.cl.length) { await DB.rpc('seed_demo', { p_office: S.oid }); await DB.rpc('seed_demo_payments', { p_office: S.oid }); } S.period = pShift(pOf(new Date()), -1); await loadAll(); render(); }, 'Ukážkové údaje nahrané'); break;
  case 'demo-del': await run(async () => { await DB.del('inbox', { office_id: S.oid }); await DB.del('clients', { office_id: S.oid }); await DB.upd('offices', { id: S.oid }, { is_demo: false }); await re(); }, 'Ukážka odstránená'); break;
  case 'mode': await run(async () => { S.o = (await DB.upd('offices', { id: S.oid }, { reminder_mode: id }))[0]; render(true); }, { vypnute: 'Urgencie vypnuté', schvalit: 'Každú urgenciu schválite pred odoslaním', automaticky: 'Urgencie budú odchádzať automaticky' }[id]); break;
  case 'prep-now': await run(async () => { const n = await DB.rpc('prepare_reminders', { p_office: S.oid, p_period: S.period, p_now: true }); await re(); return n; }, n => n ? `Pripravené urgencie: ${n}` : 'Nikomu netreba pripravovať novú urgenciu'); break;
  case 'uchk': S.uchk[id] = !S.uchk[id]; render(true); break;
  case 'usel': S.usel = id; render(true); break;
  case 'approve-sel': { const ids = drafts().filter(r => S.uchk[r.id]).map(r => r.id); await run(async () => { await saveRemForm(); await DB.upd('reminders', { id: ids }, { status: 'schvalena', approved_at: new Date().toISOString(), error: '' }); await re(); return ids.length; }, n => `Schválené: ${n}. Odídu do 15 minút.`); break; }
  case 'rem-save': await run(async () => { await saveRemForm(); await re(); }, 'Uložené'); break;
  case 'rem-cancel': await run(async () => { await DB.upd('reminders', { id }, { status: 'zrusena' }); await re(); }, 'Urgencia sa nepošle'); break;
  case 'rem-back': await run(async () => { await DB.upd('reminders', { id, status: 'schvalena' }, { status: 'koncept', approved_at: null }); await re(); }, 'Vrátené do konceptov'); break;
  case 'resync': await run(async () => { await DB.rpc('reset_mailbox_sync', { p_office: S.oid }); await re(); }, 'Pri najbližšej kontrole sa načíta posledných 14 dní'); break;
  case 'ai': await run(async () => { S.o = (await DB.upd('offices', { id: S.oid }, { ai_enabled: !S.o.ai_enabled }))[0]; render(true); }, () => S.o.ai_enabled ? 'Čítanie cez AI zapnuté' : 'Čítanie cez AI vypnuté'); break;
  case 'dt-save': await run(async () => { const m = {}; document.querySelectorAll('[data-dt]').forEach(i => { (m[i.dataset.dt] = m[i.dataset.dt] || {})[i.dataset.k] = i.type === 'checkbox' ? i.checked : i.value.trim(); });
   for (const [k, v] of Object.entries(m)) { if (!v.label || !v.short) throw new Error('Názov a skratka podkladu nesmú byť prázdne.'); await DB.upd('doc_types', { id: k }, { ...v, short: v.short.toUpperCase() }); } await re(); }, 'Podklady uložené'); break;
  case 'dt-add': await run(async () => { const n = S.dt.length + 1; await DB.ins('doc_types', [{ office_id: S.oid, key: 'x' + Date.now().toString(36), label: 'Nový podklad', short: 'NP', keywords: '', position: n, default_required: false }]); await re(); }, 'Pridaný riadok, upravte názov a uložte'); break;
  case 'dt-del': await run(async () => { await DB.del('doc_types', { id }); await re(); }, 'Odstránené'); break;
 }
});
document.addEventListener('change', async e => {
 const t = e.target;
 if (t.id === 'per') { S.period = t.value; await run(async () => { await loadPeriod(); render(true); }); }
 else if (t.dataset.a === 'thr') await run(async () => { S.o = (await DB.upd('offices', { id: S.oid }, { auto_threshold: +t.value }))[0]; }, 'Uložené');
 else if (t.id === 'prov') { const p = PROV[t.value]; if (p[1]) { $('#imh').value = p[1]; $('#imp').value = p[2]; $('#smh').value = p[3]; $('#smp').value = p[4]; } }
});
document.addEventListener('input', e => { if (e.target.id === 'cq') { S.cq = e.target.value; const pos = e.target.selectionStart; render(true); const i = $('#cq'); if (i) { i.focus(); i.setSelectionRange(pos, pos); } } });
document.addEventListener('keydown', e => {
 if (e.key === 'Enter' && !e.shiftKey && e.target.matches('form[data-form="chat"] textarea')) { e.preventDefault(); e.target.form.requestSubmit(); return; }
 if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && S.oid) { e.preventDefault(); palette(); }
 else if (e.key === 'Escape' && layer.innerHTML) closeLayer();
 else if (e.key === 'Enter' && e.target.matches('tr[data-a="client"]')) clientDrawer(e.target.dataset.id);
});
async function saveRemForm() {
 const f = document.querySelector('form[data-form="rem"]'); if (!f) return;
 const r = S.rm.find(x => x.id === f.dataset.id); if (!r || r.status === 'schvalena') return;
 const fd = new FormData(f); const p = { to_email: fd.get('to').trim(), subject: fd.get('subject').trim(), body: fd.get('body') };
 if (p.to_email !== r.to_email || p.subject !== r.subject || p.body !== r.body) await DB.upd('reminders', { id: r.id }, p);
}
document.addEventListener('submit', async e => {
 const f = e.target, k = f.dataset.form; if (!k) return; e.preventDefault();
 const fd = new FormData(f); const btn = f.querySelector('[type=submit]'); if (btn) btn.disabled = true;
 try {
  switch (k) {
   case 'login': {
    const em = fd.get('email').trim(), pw = fd.get('pw'); if (!em || !pw) throw new Error('Zadajte e-mail aj heslo.');
    await DB.signIn(em, pw); S.user = await DB.user(); await start(); break; }
   case 'forgot': await DB.resetPw(fd.get('email').trim()); authBox(`<h1>Skontrolujte e-mail</h1><p>Ak k adrese existuje účet, prišiel vám odkaz na nastavenie nového hesla. Platí 1 hodinu.</p><button class="btn" data-a="tologin">Späť na prihlásenie</button>`); break;
   case 'setpw': {
    if (fd.get('pw') !== fd.get('pw2')) throw new Error('Heslá sa nezhodujú.'); if (fd.get('pw').length < 10) throw new Error('Heslo musí mať aspoň 10 znakov.');
    await DB.setPw(fd.get('pw')); S.needPw = false; history.replaceState(null, '', location.pathname); toast('Heslo nastavené'); await start(); break; }
   case 'onboard': await DB.rpc('create_office', { p_name: fd.get('name').trim(), p_full_name: fd.get('full').trim() }); await start(); break;
   case 'assign': await run(async () => { const m = S.ib.find(x => x.id === f.dataset.id), c = fd.get('client'), t = fd.get('type'), p = fd.get('period');
     if (!c || !t) throw new Error('Vyberte klienta aj podklad.');
     if (['potvrdene', 'priradene', 'vratene'].includes(m.status) && m.client_id && m.doc_type_id && m.period && (m.client_id !== c || m.doc_type_id !== t || m.period !== p))
      await DB.rpc('undo_inbox', { p_id: m.id });
     await DB.rpc('confirm_inbox', { p_id: m.id, p_client: c, p_doc_type: t, p_period: p });
     await loadAll(); const nx = pending()[0]; if (S.ibf === 'cakaju' && nx) S.sel = nx.id; render(true);
     return `${(dtById(t) || {}).label} zaradené pri klientovi ${(clById(c) || {}).name}`; }, x => x); break;
   case 'ret': await run(async () => { const r = fd.get('reason').trim(); if (!r) throw new Error('Napíšte dôvod.');
     await DB.rpc('return_inbox', { p_id: f.dataset.id, p_client: f.dataset.c, p_doc_type: f.dataset.t, p_period: f.dataset.p, p_reason: r }); closeLayer(); await loadAll(); render(true); }, 'Vrátené. Dôvod pôjde v najbližšej urgencii.'); break;
   case 'reqret': await run(async () => { const r = S.rq.find(x => x.id === f.dataset.id), why = fd.get('reason').trim(); if (!why) throw new Error('Napíšte dôvod.');
     await DB.rpc('set_requirement', { p_client: r.client_id, p_doc_type: r.doc_type_id, p_period: S.period, p_status: 'vratene', p_reason: why }); await loadPeriod(); render(true); clientDrawer(r.client_id); }, 'Uložené'); break;
   case 'paydoc': await decide(f.dataset.id, 'sparovane', fd.get('doc')); break;
   case 'client': await run(async () => { const c = await saveClient(f); closeLayer(); await loadAll(); render(true); clientDrawer(c.id); }, 'Klient uložený'); break;
   case 'upload': await run(async () => { const n = await doUpload(f); closeLayer(); await loadAll(); render(true); return n; }, n => `Nahrané súbory: ${n}`); break;
   case 'rem': await run(async () => { await saveRemForm(); await DB.upd('reminders', { id: f.dataset.id }, { status: 'schvalena', approved_at: new Date().toISOString(), error: '' }); await loadAll(); render(true); }, 'Schválené. Odíde do 15 minút.'); break;
   case 'office': await run(async () => { const p = {}; ['name', 'ico', 'email', 'phone', 'signature'].forEach(x => p[x] = fd.get(x).trim()); p.ico = p.ico.replace(/\s/g, ''); p.deadline_day = +fd.get('deadline_day');
     if (!p.name) throw new Error('Názov kancelárie nesmie byť prázdny.'); S.o = (await DB.upd('offices', { id: S.oid }, p))[0]; render(true); }, 'Uložené'); break;
   case 'remset': await run(async () => { const p = { subject_tpl: fd.get('subject_tpl').trim(), body_tpl: fd.get('body_tpl') }; ['reminder_start_days', 'reminder_gap_days', 'reminder_max', 'send_hour'].forEach(x => p[x] = +fd.get(x));
     if (!p.body_tpl.includes('{zoznam}')) throw new Error('Text musí obsahovať {zoznam}, inak klient nebude vedieť, čo chýba.'); S.o = (await DB.upd('offices', { id: S.oid }, p))[0]; render(true); }, 'Uložené'); break;
   case 'mailbox': await run(async () => { const em = fd.get('email').trim().toLowerCase(); if (!em) throw new Error('Doplňte e-mailovú adresu.');
     const p = { provider: fd.get('provider'), email: em, imap_folder: fd.get('imap_folder').trim() || 'INBOX', imap_host: fd.get('imap_host').trim(), imap_port: +fd.get('imap_port') || 993, smtp_host: fd.get('smtp_host').trim(), smtp_port: +fd.get('smtp_port') || 465, username: fd.get('username').trim(), enabled: !!fd.get('enabled') };
     if (p.enabled && (!p.imap_host || !p.smtp_host)) throw new Error('Doplňte IMAP a SMTP server.');
     const old = S.mb || {}; const changed = old.email !== p.email || old.imap_host !== p.imap_host || old.username !== p.username || old.imap_folder !== p.imap_folder;
     await DB.upd('mailbox', { office_id: S.oid }, { ...p, last_error: '', updated_at: new Date().toISOString() });
     const pw = (fd.get('password') || '').trim(); if (pw) await DB.rpc('set_mailbox_password', { p_office: S.oid, p_password: pw });
     if (changed) await DB.rpc('reset_mailbox_sync', { p_office: S.oid });
     if (p.enabled && !pw && !old.has_password) throw new Error('Schránka uložená, ale chýba heslo. Bez neho sa nepripojí.');
     await loadAll(); render(true); }, () => S.mb.enabled ? 'Uložené. Prvá kontrola schránky prebehne do 15 minút.' : 'Uložené'); break;
   case 'chat': { const m = (fd.get('m') || '').trim(); if (!m || S.typing) break;
    S.chat.push({ role: 'user', content: m, created_at: new Date().toISOString(), actions: [] }); S.typing = true; render(true);
    try { const r = await DB.fn('lesschase-chat', { message: m, period: S.period }); S.chat.push(r.message || { role: 'assistant', content: r.reply, actions: r.actions || [], created_at: new Date().toISOString() });
     if ((r.actions || []).some(a => a.ok)) await loadAll(); }
    catch (x) { S.chat.push({ role: 'assistant', content: x.message, actions: [], created_at: new Date().toISOString() }); }
    finally { S.typing = false; render(true); const t = $('textarea[name="m"]'); if (t) t.focus(); } break; }
   case 'hb': await run(async () => { const t = fd.get('text').trim(); if (!t) throw new Error('Napíšte pravidlo.'); await DB.ins('handbook', [{ office_id: S.oid, text: t, source: 'rucne' }]); await loadAll(); render(true); }, 'Pravidlo pridané'); break;
   case 'notify': await run(async () => { S.o = (await DB.upd('offices', { id: S.oid }, { notify_email: fd.get('notify_email').trim(), notify_questions: !!fd.get('notify_questions') }))[0]; render(true); }, 'Uložené'); break;
   case 'saveset': await run(async () => { const p = { save_set_at: new Date().toISOString() };
     for (const k of Object.keys(SAVE_DEF)) { const v = parseFloat(String(fd.get(k)).replace(',', '.')); if (!(v >= 0)) throw new Error('Doplňte všetky hodnoty, môžu byť aj nula.'); p[k] = v; }
     S.o = (await DB.upd('offices', { id: S.oid }, p))[0]; render(true); }, 'Uložené a prepočítané'); break;
   case 'me': await run(async () => { const n = fd.get('full').trim(); await DB.upd('members', { office_id: S.oid, user_id: S.user.id }, { full_name: n }); S.me.full_name = n; render(true); }, 'Uložené'); break;
   case 'pw': await run(async () => { if (fd.get('pw') !== fd.get('pw2')) throw new Error('Heslá sa nezhodujú.'); if (fd.get('pw').length < 10) throw new Error('Heslo musí mať aspoň 10 znakov.'); await DB.setPw(fd.get('pw')); f.reset(); }, 'Heslo zmenené'); break;
  }
 } catch (x) {
  if (k === 'login') loginView(x.message); else if (['forgot', 'setpw', 'onboard'].includes(k)) { let b = f.querySelector('.err-box'); if (!b) { b = document.createElement('div'); b.className = 'err-box'; b.setAttribute('role', 'alert'); f.prepend(b); } b.textContent = x.message; }
  else toast(x.message, true);
 } finally { if (btn && document.contains(btn)) btn.disabled = false; }
});
window.addEventListener('hashchange', () => { if (S.oid && !/access_token|type=/.test(location.hash)) { closeLayer(); render(); } });
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
setInterval(refresh, 90000);

/* ---------- štart ---------- */
async function start() {
 if (!S.user) return loginView();
 if (S.needPw) return setPwView();
 try {
  const m = await DB.q('members', { user_id: S.user.id });
  if (!m.length) return onboardView();
  S.me = m[0]; S.oid = m[0].office_id;
  await loadAll(); shell(); render();
 } catch (e) { console.error(e); authBox(`<h1>Nepodarilo sa načítať údaje</h1><p>${esc(e.message)}</p><button class="btn pri" onclick="location.reload()">Skúsiť znova</button>`); }
}
async function boot() {
 if (!window.LC_DB && !(CFG.url && CFG.key && window.supabase)) return configMissing();
 S.needPw = /type=(recovery|invite)/.test(location.hash);
 DB = window.LC_DB || supaDB();
 DB.onAuth((ev, u) => {
  if (ev === 'PASSWORD_RECOVERY') { S.user = u; S.needPw = true; setPwView(); }
  else if (ev === 'SIGNED_OUT' && S.oid) { S.oid = null; S.user = null; loginView(); }
 });
 S.user = await DB.user();
 await start();
}
boot();
})();
