/* In-memory náhrada databázy pre testy rozhrania (nie je súčasťou nasadenia). */
(() => {
const uid = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const T = { offices: [], members: [], doc_types: [], clients: [], client_doc_types: [], requirements: [], inbox: [], attachments: [], reminders: [], events: [], mailbox: [], questions: [], chat_messages: [], handbook: [], bank_payments: [] };
const files = {};
let user = null; const listeners = [];
const match = (r, f) => Object.entries(f || {}).every(([k, v]) => Array.isArray(v) ? v.includes(r[k]) : v === null ? r[k] == null : r[k] === v);
const MON = ['január','február','marec','apríl','máj','jún','júl','august','september','október','november','december'];
const pl = p => `${MON[+p.slice(5) - 1]} ${p.slice(0, 4)}`;
const ev = (o, c, p, kind, text) => T.events.push({ id: T.events.length + 1, office_id: o, client_id: c, period: p, kind, text, created_at: now() });
const upsertReq = (o, c, d, p, patch) => { let r = T.requirements.find(x => x.client_id === c && x.doc_type_id === d && x.period === p);
 if (!r) { r = { id: uid(), office_id: o, client_id: c, doc_type_id: d, period: p, status: 'chyba', received_at: null, return_reason: '', note: '', updated_at: now() }; T.requirements.push(r); }
 Object.assign(r, patch); return r; };
const DEF = {
 clients: () => ({ ico: '', dic: '', ic_dph: '', vat_mode: 'nie', frequency: 'mesacne', contact_name: '', email: '', sender_emails: '', phone: '', note: '', active: true, upload_token: uid().replace(/-/g, '').slice(0, 24), created_at: now(), updated_at: now() }),
 inbox: () => ({ source: 'email', message_id: '', from_email: '', from_name: '', subject: '', excerpt: '', received_at: now(), status: 'na_potvrdenie', client_id: null, doc_type_id: null, period: null, confidence: 0, reason: '', fields: [], processed: false, return_reason: '', created_at: now() }),
 attachments: () => ({ created_at: now() }), events: () => ({ created_at: now() }), doc_types: () => ({ keywords: '', default_required: true })
};
const RPC = {
 create_office({ p_name, p_full_name }) { const m = T.members.find(x => x.user_id === user.id); if (m) return m.office_id; const id = uid();
  T.offices.push({ id, name: p_name, ico: '', email: '', phone: '', signature: p_full_name + '\n' + p_name, deadline_day: 15, reminder_mode: 'schvalit', reminder_start_days: 5, reminder_gap_days: 3, reminder_max: 4, send_hour: 8, auto_threshold: 90, ai_enabled: false, ai_available: false,
   subject_tpl: 'Podklady za {obdobie} – {klient}', body_tpl: 'Dobrý deň,\n\nna spracovanie účtovníctva za {obdobie} nám ešte chýba:\n{zoznam}\n\nTermín je {termin}.\n\n{podpis}', is_demo: false, last_reminder_run: null, created_at: now() });
  T.members.push({ office_id: id, user_id: user.id, role: 'owner', full_name: p_full_name });
  [['pf','Prijaté faktúry','PF',1,true],['vf','Vydané faktúry','VF',2,true],['bv','Bankový výpis','BV',3,true],['pk','Pokladničné doklady','PK',4,false],['mz','Mzdové podklady','MZ',5,false]].forEach(d => T.doc_types.push({ id: uid(), office_id: id, key: d[0], label: d[1], short: d[2], position: d[3], default_required: d[4], keywords: '' }));
  T.mailbox.push({ office_id: id, provider: 'gmail', email: '', imap_host: 'imap.gmail.com', imap_port: 993, imap_folder: 'INBOX', smtp_host: 'smtp.gmail.com', smtp_port: 465, username: '', enabled: false, has_password: false, last_uid: 0, uid_validity: 0, last_sync: null, last_error: '' });
  return id; },
 ensure_period({ p_office, p_period }) { let n = 0; T.clients.filter(c => c.office_id === p_office && c.active && (c.frequency === 'mesacne' || /-(03|06|09|12)$/.test(p_period))).forEach(c =>
  T.client_doc_types.filter(x => x.client_id === c.id).forEach(x => { if (!T.requirements.find(r => r.client_id === c.id && r.doc_type_id === x.doc_type_id && r.period === p_period)) { upsertReq(p_office, c.id, x.doc_type_id, p_period, {}); n++; } })); return n; },
 set_requirement({ p_client, p_doc_type, p_period, p_status, p_reason }) { const c = T.clients.find(x => x.id === p_client); upsertReq(c.office_id, p_client, p_doc_type, p_period, { status: p_status, return_reason: p_status === 'vratene' ? p_reason : '', received_at: p_status === 'prijate' ? now() : null });
  ev(c.office_id, p_client, p_period, 'stav', T.doc_types.find(d => d.id === p_doc_type).label + ': ' + p_status); },
 confirm_inbox({ p_id, p_client, p_doc_type, p_period }) { const m = T.inbox.find(x => x.id === p_id); Object.assign(m, { status: 'potvrdene', client_id: p_client, doc_type_id: p_doc_type, period: p_period, processed: true });
  upsertReq(m.office_id, p_client, p_doc_type, p_period, { status: 'prijate', received_at: now(), return_reason: '' }); ev(m.office_id, p_client, p_period, 'doklad', T.doc_types.find(d => d.id === p_doc_type).label + ' potvrdené: ' + m.subject); },
 return_inbox({ p_id, p_client, p_doc_type, p_period, p_reason }) { const m = T.inbox.find(x => x.id === p_id); Object.assign(m, { status: 'vratene', client_id: p_client, doc_type_id: p_doc_type, period: p_period, processed: true, return_reason: p_reason });
  upsertReq(m.office_id, p_client, p_doc_type, p_period, { status: 'vratene', return_reason: p_reason }); ev(m.office_id, p_client, p_period, 'vratenie', 'vrátené: ' + p_reason); },
 prepare_reminders({ p_office, p_period, p_now, p_client }) { const o = T.offices.find(x => x.id === p_office); let n = 0;
  T.clients.filter(c => c.office_id === p_office && c.active && c.email && (!p_client || c.id === p_client)).forEach(c => {
   const miss = T.requirements.filter(r => r.client_id === c.id && r.period === p_period && ['chyba', 'vratene'].includes(r.status)); if (!miss.length) return;
   if (T.reminders.find(r => r.client_id === c.id && r.period === p_period && ['koncept', 'schvalena'].includes(r.status))) return;
   const sent = T.reminders.filter(r => r.client_id === c.id && r.period === p_period && r.status === 'odoslana').length; if (sent >= o.reminder_max) return;
   const list = miss.map(r => '– ' + T.doc_types.find(d => d.id === r.doc_type_id).label.toLowerCase() + (r.status === 'vratene' ? ` (oprava: ${r.return_reason})` : '')).join('\n');
   T.reminders.push({ id: uid(), office_id: p_office, client_id: c.id, period: p_period, to_email: c.email, subject: o.subject_tpl.replace('{obdobie}', pl(p_period)).replace('{klient}', c.name),
    body: o.body_tpl.replace('{obdobie}', pl(p_period)).replace('{zoznam}', list).replace('{termin}', '15. 12. 2026').replace('{podpis}', o.signature), stage: sent + 1, status: 'koncept', error: '', created_at: now(), approved_at: null, sent_at: null }); n++; });
  return n; },
 seed_demo({ p_office }) { const per = (() => { const d = new Date(); d.setDate(0); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; })();
  const dts = T.doc_types.filter(d => d.office_id === p_office);
  [['Novák Stavby s.r.o.', '36811274', 'uctovnictvo@novakstavby.sk', 'prijate,prijate,chyba,chyba,prijate'], ['Kaviareň Pod Hradom s.r.o.', '50123457', 'kaviaren@example.sk', 'prijate,prijate,prijate,prijate,prijate'],
   ['Kvetinárstvo Margaréta', '45903118', 'margareta@example.sk', 'chyba,prijate,vratene,,'], ['Dental Clinic Senec s.r.o.', '47255731', 'office@dentalsenec.sk', 'prijate,chyba,chyba,,prijate']].forEach(([n, ico, em, st]) => {
   const c = { id: uid(), office_id: p_office, ...DEF.clients(), name: n, ico, email: em, contact_name: 'Kontakt' }; T.clients.push(c);
   st.split(',').forEach((s, i) => { if (!s) return; T.client_doc_types.push({ client_id: c.id, doc_type_id: dts[i].id, office_id: p_office }); upsertReq(p_office, c.id, dts[i].id, per, { status: s, return_reason: s === 'vratene' ? 'výpis končí 27. 11.' : '', received_at: s === 'prijate' ? now() : null }); }); });
  const c0 = T.clients.find(c => c.name.startsWith('Novák')), c2 = T.clients.find(c => c.name.startsWith('Dental'));
  const i1 = { id: uid(), office_id: p_office, ...DEF.inbox(), from_email: 'uctovnictvo@novakstavby.sk', from_name: 'Peter Novák', subject: 'Výpis z účtu november', status: 'na_potvrdenie', client_id: c0.id, doc_type_id: dts[2].id, period: per, confidence: 75, processed: true, reason: 'Odosielateľ patrí klientovi.', fields: [{ label: 'IBAN', value: 'SK31 0900 0000 0051 2345 6789' }] };
  const i2 = { id: uid(), office_id: p_office, ...DEF.inbox(), from_email: 'neznamy@gmail.com', from_name: 'Ján Malý', subject: 'faktura', status: 'neznamy', processed: true, reason: 'Odosielateľ nie je pri žiadnom klientovi.' };
  const i3 = { id: uid(), office_id: p_office, ...DEF.inbox(), from_email: 'office@dentalsenec.sk', from_name: 'Dental', subject: 'Mzdy', status: 'priradene', client_id: c2.id, doc_type_id: dts[4].id, period: per, confidence: 96, processed: true, reason: 'Priradené automaticky.' };
  T.inbox.push(i1, i2, i3);
  T.attachments.push({ id: uid(), office_id: p_office, inbox_id: i1.id, filename: 'vypis_11.pdf', mime: 'application/pdf', size: 84000, storage_path: `${p_office}/email/${i1.id}/vypis.pdf`, created_at: now() },
   { id: uid(), office_id: p_office, inbox_id: i2.id, filename: 'foto.jpg', mime: 'image/jpeg', size: 240000, storage_path: `${p_office}/email/${i2.id}/foto.jpg`, created_at: now() });
  T.offices.find(o => o.id === p_office).is_demo = true; return 4; },
 seed_demo_payments({ p_office }) { const c = T.clients.find(x => x.name.startsWith('Novák')), ty = k => T.doc_types.find(d => d.office_id === p_office && d.key === k).id;
  const per = T.requirements.find(r => r.client_id === c.id).period, doc = (k, subject, data) => { const m = { id: uid(), office_id: p_office, ...DEF.inbox(), subject, status: 'priradene', client_id: c.id, doc_type_id: ty(k), period: per, processed: true, data }; T.inbox.push(m); return m.id; };
  const st = doc('bv', 'Výpis z účtu', { vypis: { precitany: true, overeny: true, pohyby: 5 } });
  const d1 = doc('pf', 'Faktúra 20260418', { suma: '412.80', cislo: '20260418', dodavatel: 'AutoDiely Centrum s.r.o.' }), d2 = doc('pf', 'Doklad za palivo', { suma: '58.90', cislo: '', dodavatel: 'Čerpacia stanica' });
  [[2, -412.8, 'AutoDiely Centrum s.r.o.', '20260418', 'sparovane', d1, 'Sedí suma a variabilný symbol, účet alebo názov.'], [4, -84.5, 'Orange Slovensko, a.s.', '2026117', 'chyba', null, ''], [12, 1860, 'Taxi Senec s.r.o.', '26045', 'chyba', null, ''],
   [19, -58.9, 'Slovnaft, a.s.', '', 'na_kontrolu', d2, 'Suma sedí, variabilný symbol alebo názov nie.'], [27, -7, 'Poplatok za vedenie účtu', '', 'netreba', null, 'Bankový poplatok alebo úrok.']]
   .forEach(([d, amount, party, vs, status, doc_id, reason]) => T.bank_payments.push({ id: uid(), office_id: p_office, client_id: c.id, period: per, inbox_id: st, day: `${per}-${String(d).padStart(2, '0')}`, amount, currency: 'EUR', party, iban: '', vs, note: '', status, doc_id, reason, decided_by: 'robot', remember: false }));
  upsertReq(p_office, c.id, ty('pf'), per, { status: 'ciastocne' }); return 5; },
 decide_payment({ p_id, p_status, p_doc, p_remember }) { const b = T.bank_payments.find(x => x.id === p_id); Object.assign(b, { status: p_status === 'robot' ? 'na_kontrolu' : p_status, doc_id: p_status === 'sparovane' ? p_doc : null, remember: p_remember, decided_by: 'clovek', reason: 'Rozhodla kancelária.' }); },
 undo_inbox({ p_id }) { Object.assign(T.inbox.find(x => x.id === p_id), { status: 'na_potvrdenie', return_reason: '' }); },
 set_mailbox_password({ p_office }) { T.mailbox.find(m => m.office_id === p_office).has_password = true; },
 answer_question({ p_id, p_choice }) { const q = T.questions.find(x => x.id === p_id), o = q.options[p_choice];
  if (o.action === 'confirm') RPC.confirm_inbox({ p_id: q.inbox_id, p_client: o.client_id, p_doc_type: o.doc_type_id, p_period: o.period });
  if (o.action === 'ignore') Object.assign(T.inbox.find(m => m.id === q.inbox_id), { status: 'ignorovane' });
  Object.assign(q, { status: 'zodpovedana', answer: o.label }); return o.action; },
 work_report({ p_office }) { const P = {}, g = p => P[p] = P[p] || { period: p, docs_auto: 0, docs_confirmed: 0, docs_fixed: 0, reminders_sent: 0, reminders_approved: 0, payments_matched: 0, payments_missing: 0, payments_decided: 0 };
  T.inbox.filter(m => m.office_id === p_office && m.robot && m.period && m.source !== 'rucne' && ['priradene', 'potvrdene', 'vratene'].includes(m.status)).forEach(m => {
   const same = m.robot.join() === [m.client_id, m.doc_type_id, m.period].join(); g(m.period)[!same ? 'docs_fixed' : m.status === 'priradene' ? 'docs_auto' : 'docs_confirmed']++; });
  T.reminders.filter(r => r.office_id === p_office && r.status === 'odoslana').forEach(r => { const x = g(r.period); x.reminders_sent++; if (r.approved_at !== r.created_at) x.reminders_approved++; });
  T.bank_payments.filter(b => b.office_id === p_office).forEach(b => { const x = g(b.period); if (b.decided_by === 'clovek') x.payments_decided++; else if (b.status === 'sparovane') x.payments_matched++; else if (b.status === 'chyba') x.payments_missing++; });
  return Object.values(P).sort((a, b) => a.period < b.period ? 1 : -1).slice(0, 12); },
 reset_mailbox_sync({ p_office }) { Object.assign(T.mailbox.find(m => m.office_id === p_office), { last_uid: 0, last_error: '' }); }
};
const clone = x => JSON.parse(JSON.stringify(x));
window.LC_MOCK = { T, files, setUser(u) { user = u; } };
window.LC_DB = {
 async user() { return user; },
 onAuth(cb) { listeners.push(cb); },
 async signIn(e, p) { if (p !== 'TestHeslo123') throw new Error('Nesprávny e-mail alebo heslo.'); user = { id: 'u1', email: e }; },
 async signOut() { user = null; listeners.forEach(l => l('SIGNED_OUT', null)); },
 async resetPw() {}, async setPw(p) { if (p.length < 10) throw new Error('Heslo musí mať aspoň 10 znakov.'); },
 async q(t, f, o = {}) { let r = T[t].filter(x => match(x, f)); if (o.order) r = r.slice().sort((a, b) => (a[o.order] > b[o.order] ? 1 : a[o.order] < b[o.order] ? -1 : 0) * (o.desc ? -1 : 1)); if (o.limit) r = r.slice(0, o.limit); return clone(r); },
 async ins(t, rows) { const out = rows.map(r => { const x = { ...(DEF[t] ? DEF[t]() : {}), ...r }; if (t !== 'client_doc_types' && !x.id) x.id = t === 'events' ? T.events.length + 1 : uid(); T[t].push(x); return x; }); return clone(out); },
 async upd(t, f, p) { const r = T[t].filter(x => match(x, f)); r.forEach(x => Object.assign(x, p)); return clone(r); },
 async del(t, f) { T[t] = T[t].filter(x => !match(x, f)); if (t === 'clients') { const ids = new Set(T.clients.map(c => c.id)); ['requirements', 'reminders', 'events', 'client_doc_types'].forEach(k => T[k] = T[k].filter(x => !x.client_id || ids.has(x.client_id))); T.inbox.forEach(m => { if (m.client_id && !ids.has(m.client_id)) m.client_id = null; }); } },
 async rpc(fn, a) { return RPC[fn](a); },
 async fn(name, body) { // napodobnenie serverovej funkcie rozhovoru
  const o = T.members.find(m => m.user_id === user.id).office_id; const at = now();
  T.chat_messages.push({ id: uid(), office_id: o, role: 'user', content: body.message, actions: [], created_at: at });
  await new Promise(r => setTimeout(r, 400));
  let reply = 'Za toto obdobie chýbajú podklady 3 klientom. Najviac chýba **Kvetinárstvo Margaréta**.', actions = [];
  if (/zapamätaj/i.test(body.message)) { T.handbook.push({ id: uid(), office_id: o, text: body.message.replace(/,? ?zapamätaj si to\.?/i, '.'), source: 'rozhovor', active: true, created_at: now() }); actions = [{ tool: 'zapamataj_si', ok: true, text: 'Zapamätané' }]; reply = 'Rozumiem, zapísal som si to do pracovnej príručky.'; }
  const m = { id: uid(), office_id: o, role: 'assistant', content: reply, actions, created_at: now() }; T.chat_messages.push(m); return { reply, actions, message: m }; },
 async upload(path, file) { files[path] = file.name; },
 async url() { return 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"><rect width="600" height="800" fill="#fff"/><text x="40" y="80" font-size="28">Ukážkový doklad</text></svg>'); }
};
})();
