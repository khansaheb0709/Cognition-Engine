/* ============================================================
   COG-AI — real local AI engine + simulation gamification
   REAL:  tokenize → BM25 retrieve → extractive QA or a real LLM
          (on-device / Ollama / your OpenAI-compatible key),
          live GitHub learning, live weather, persistent corpus.
   SIM:   evolution tracker, self-update theatre, mode badges.
   ============================================================ */
(() => {
'use strict';
const E = window.COGEngine;
const $ = (s, r = document) => r.querySelector(s);
const pick = a => a[Math.floor(Math.random() * a.length)];
const clamp = (v, a = 0, b = 100) => Math.max(a, Math.min(b, v));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const tFetch = (url, opts = {}, ms = 10000) => { const c = new AbortController(); const t = setTimeout(() => c.abort(), ms); return fetch(url, Object.assign({}, opts, { signal: c.signal })).finally(() => clearTimeout(t)); };

/* ---------- storage ---------- */
const store = (() => {
  try { localStorage.setItem('_t', '1'); localStorage.removeItem('_t'); return localStorage; }
  catch (e) { const m = {}; return { getItem: k => m[k] ?? null, setItem: (k, v) => { m[k] = v; }, removeItem: k => { delete m[k]; } }; }
})();
const KEY = 'cognition-engine-v2';
const SYNC_KEY = 'cog-engine-sync-v1';
const syncCfg = (() => { try { return Object.assign({ url: 'https://vnbtutwwqxqgwklcjhua.supabase.co', key: '', auto: false }, JSON.parse(store.getItem(SYNC_KEY) || '{}')); } catch { return { url: 'https://vnbtutwwqxqgwklcjhua.supabase.co', key: '', auto: false }; } })();   // URL pre-filled (not a secret); paste your publishable key in the panel — stored only in this browser
const saveSyncCfg = () => { try { store.setItem(SYNC_KEY, JSON.stringify(syncCfg)); } catch {} };

/* ---------- static data ---------- */
/* ---------- i18n: EN / বাংলা ---------- */
const LANG_KEY = 'cog-engine-lang-v1';
let LANG = 'en';
try { LANG = (typeof store !== 'undefined' && store.getItem(LANG_KEY)) || 'en'; } catch (e) {}
const t = (k, vars) => {
  const d = window.I18N || { en: {}, bn: {}, bnx: {} };
  let s = (LANG === 'bn' ? d.bn[k] : d.en[k]);
  if (s == null) s = d.en[k];
  if (s == null) return k;
  if (vars) for (const v in vars) s = s.split('{' + v + '}').join(vars[v]);
  return s;
};
const bnx = () => (window.I18N && window.I18N.bnx) || {};
const bnT = () => (LANG === 'bn' ? bnx() : {});   // Bengali variants only in bn mode — EN always falls back to English
const lp = (enObj, bnObj) => (LANG === 'bn' && bnObj) ? Object.assign({}, enObj, bnObj) : enObj;
const localizedModes = () => { const o = {}; for (const k in MODES) o[k] = lp(MODES[k], (bnx().MODES || {})[k]); return o; };
const localizedStages = () => STAGES.map((st, i) => lp(st, (bnx().STAGES || [])[i]));
const localizedActions = () => { const o = {}; for (const k in ACTIONS) o[k] = lp(ACTIONS[k], (bnx().ACTIONS || {})[k]); return o; };
const localizedAch = () => ACH.map(a => lp(a, (bnx().ACH || {})[a.id]));

const MODES = {
  dev:  { name: 'Developer',        icon: '🛠', desc: 'Full visibility into the machine.', unlocks: ['Real system diagnostic', 'Optimize → index rebuild', 'inspect code · rollback', 'Behavior Code Inspector'] },
  llm:  { name: 'LLM Expert',       icon: '🧠', desc: 'Language-model tooling & grounded answers.', unlocks: ['Expand Knowledge → live GitHub learn', 'Real token counter', 'LLM backend panel'] },
  self: { name: 'Self-Modification',icon: '🧬', desc: 'Engine rewrites its own behavior config.',   unlocks: ['Run Self-Update → real index rebuild', 'self-modify command', 'Autonomous behavior tuning'] },
  agi:  { name: 'AGI',              icon: '🌌', desc: 'Everything. Allegedly.',            unlocks: ['agi command', 'Autonomous GitHub Learner', 'Stages 4 → 5 of the SIM tracker'] }
};
const STAGES = [
  { n: 'Basic NLP',          goals: ['Tokenize & parse commands', 'Match user intents', 'Hold a short conversation'] },
  { n: 'Task Automation',    goals: ['Run scripted operations', 'Schedule background jobs', 'Report results clearly'] },
  { n: 'Self-Modification',  goals: ['Read own behavior config', 'Patch own settings safely', 'Roll back bad changes'] },
  { n: 'Predictive AI',      goals: ['Anticipate user commands', 'Forecast resource load', 'Plan multi-step goals'] },
  { n: 'General Intelligence (AGI)', goals: ['Transfer skills across domains', 'Learn autonomously, forever', 'Pass the "it\'s just a demo" test'] }
];
const GREETINGS = ['Hello', 'Greetings', 'Hey there', 'Salutations', 'Ahoy', 'Namaste', 'Good day'];
const TONES = ['neutral', 'playful', 'formal', 'terse'];
const JOKES = ['Why did the neural net go to therapy? Too many unresolved layers.', 'I would tell you a UDP joke, but you might not get it.', 'There are 10 kinds of AI: those with a real LLM attached, and those with a progress bar.', 'My code is self-documenting. Unfortunately it documents "TODO" a lot.'];
const LEARN_TOPICS = ['topic:llm', 'topic:machine-learning', 'topic:rust', 'topic:typescript', 'topic:database', 'topic:compiler'];

/* ---------- state ---------- */
const STATS_0 = () => ({ questionsAsked: 0, reposLearned: 0, facts: 0, selfUpdates: 0, diagnostics: 0, optimizeOps: 0, expansions: 0, healsRun: 0, healsFixed: 0, rollbacks: 0, wikiLearned: 0, codeFiles: 0, skillMerges: 0, intelRuns: 0, intelUnique: 0 });
const defaults = () => ({
  modes: { dev: true, llm: true, self: true, agi: true },
  m: { load: 42, know: 58, auto: 64, quality: 71 },
  evo: { stage: 2, prog: 34 },
  behavior: { greeting: 'Hello', tone: 'neutral', verbosity: 2, emoji: false, thinkMs: 350, curiosity: 0.3, reflection: true },
  version: 1, history: [], memory: [], topicCursor: 0, wikiCursor: 0, auto: true, unknown: 0, finished: false, lastDiag: 0,
  stats: STATS_0(), achievements: [], intelTotals: {}
});
let S = defaults();
(function loadState() {
  const read = k => { try { return store.getItem(k); } catch { return null; } };
  let saved = null;
  try { saved = JSON.parse(read(KEY) || 'null'); } catch {}
  if (!saved) {   // legacy state keys from older builds — merge old memories forward, never orphan them
    for (const legacy of ['cognition-engine-v1', 'cog-engine-v1', 'cog-engine-state-v1']) {
      try { const raw = read(legacy); if (raw) { saved = JSON.parse(raw); break; } } catch {}
    }
  }
  if (saved && typeof saved === 'object') {
    const d = defaults();
    S = Object.assign(d, saved, {
      m: Object.assign(d.m, saved.m || {}),
      evo: Object.assign(d.evo, saved.evo || {}),
      modes: Object.assign(d.modes, saved.modes || {}),
      behavior: Object.assign(d.behavior, saved.behavior || {}),
      stats: Object.assign(d.stats, saved.stats || {}),
      intelTotals: Object.assign({}, d.intelTotals || {}, saved.intelTotals || {}),
      achievements: Array.isArray(saved.achievements) ? saved.achievements : d.achievements
    });
  }
})();
S.stats = Object.assign(STATS_0(), S.stats || {});
if (!Array.isArray(S.achievements)) S.achievements = [];
if (!S.intelTotals || typeof S.intelTotals !== 'object') S.intelTotals = {};
/* self-repair: clamp a corrupted behavior config back into range */
(function sanitizeBehavior() {
  const B = S.behavior || (S.behavior = defaults().behavior);
  if (!GREETINGS.includes(B.greeting)) B.greeting = 'Hello';
  if (!TONES.includes(B.tone)) B.tone = 'neutral';
  B.verbosity = clamp(+B.verbosity || 2, 1, 3);
  B.thinkMs = clamp(+B.thinkMs || 350, 50, 3000);
  B.curiosity = clamp(+B.curiosity || 0.3, 0, 1);
  B.emoji = !!B.emoji; B.reflection = !!B.reflection;
})();
const save = () => { try { store.setItem(KEY, JSON.stringify(S)); } catch (e) {} try { scheduleServerSave(); } catch (e) {} };
/* localStorage probe — sandboxed iframes block storage (SecurityError); say so instead of silently resetting */
const storeOK = (() => { try { localStorage.setItem('__cog_probe', '1'); localStorage.removeItem('__cog_probe'); return true; } catch { return false; } })(); /* probes the REAL browser storage — true only when persistence is actually possible */

/* GitHub token — OPT-IN machine persistence (Skill Engine panel checkbox). Separate file .cog-gh.json, never in corpus snapshots. */
const GH_SERVER = '/api/gh';
async function ghServerLoad() { try { const r = await tFetch(GH_SERVER, {}, 5000); if (!r.ok) return null; const d = await r.json(); return (d && d.token) ? String(d.token) : null; } catch (e) { return null; } }
async function ghServerSave(tok) { try { const r = await tFetch(GH_SERVER, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: tok }) }, 5000); return r.ok; } catch (e) { return false; } }
async function ghServerDelete() { try { const r = await tFetch(GH_SERVER, { method: 'DELETE' }, 5000); return r.ok; } catch (e) { return false; } }
async function ghRestoreFromServer() {
  const tok = await ghServerLoad();
  if (!tok) return;
  if (!E.gh.config.token) {   // never clobber a token chosen for this session
    E.gh.config.token = tok; E.gh.save();
    const tf = $('#ghToken'); if (tf) tf.value = tok;
    ghLastAccount = null; ghPaintStatus(); ghVerify(false);   // silent 1-call check
    log('ok', t('gh.rememberRestored'));
  }
  const rem = $('#ghRemember'), warn = $('#ghRememberWarn');
  if (rem) rem.checked = true;
  if (warn) warn.hidden = false;
}

/* server-side persistence tier — used ONLY when the browser blocks all storage (sandboxed preview).
   Same-origin /api/state (serve.py) keeps a JSON snapshot on disk in this workspace — survives close/start. */
const SERVER_STATE = '/api/state';
let serverSaveT = null;
function scheduleServerSave() {
  if (storeOK) return;   // a real browser profile is primary — never clobber cross-environment
  clearTimeout(serverSaveT);
  serverSaveT = setTimeout(() => {
    try {
      tFetch(SERVER_STATE, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(backupPayload('server')) }, 8000).catch(() => {});
    } catch (e) { /* serialization failure — skip this snapshot */ }
  }, 700);
}
async function restoreFromServer() {
  if (storeOK) return;
  try {
    const r = await tFetch(SERVER_STATE, {}, 5000);
    if (!r.ok) return;   // 404 = no snapshot yet; fine
    const d = await r.json();
    const res = applyBackup(d);
    if (res.ok) {
      log('ok', '♻ ' + res.msg + ' — restored from the preview server (browser storage is blocked in this view)');
      const sw = $('#storageWarn'); const span = sw && sw.querySelector('[data-i18n-html]');
      if (sw && span) { span.setAttribute('data-i18n-html', 'warn.serverSync'); span.innerHTML = t('warn.serverSync'); sw.classList.add('ok'); }
      toast(t('backup.restored'));
    }
  } catch (e) { /* snapshot unreadable or server absent — in-memory session continues */ }
}
/* persistent memory backup: survives storage wipes, browser changes, code upgrades */
const BACKUP_LATEST = 'cog-backup-v1-latest', BACKUP_PREV = 'cog-backup-v1-prev';
function backupPayload(reason) { return { v: 1, ts: Date.now(), reason, state: S, corpus: (typeof E !== 'undefined' && E.exportCorpus) ? E.exportCorpus() : [] }; }
function backupState(reason) {
  try {
    const prev = store.getItem(BACKUP_LATEST);
    if (prev) { try { store.setItem(BACKUP_PREV, prev); } catch {} }
    store.setItem(BACKUP_LATEST, JSON.stringify(backupPayload(reason)));
    return true;
  } catch (e) { return false; }
}
function lastBackupTs() { try { const raw = store.getItem(BACKUP_LATEST); return raw ? (JSON.parse(raw).ts || 0) : 0; } catch { return 0; } }
function downloadBackup() {
  const json = JSON.stringify(backupPayload('manual'), null, 2);
  try {
    const blob = new Blob([json], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'cog-backup.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 500);
  } catch (e) {
    const a = document.createElement('a'); a.href = 'data:application/json;charset=utf-8,' + encodeURIComponent(json); a.download = 'cog-backup.json'; a.click();
  }
}
function applyBackup(d) {
  if (!d || d.v !== 1 || !d.state || typeof d.state !== 'object') return { ok: false, msg: 'invalid backup file' };
  const docs = Array.isArray(d.corpus) ? d.corpus : [];
  let added = 0;
  for (const doc of docs) {
    if (!doc || typeof doc.text !== 'string' || !doc.text.trim()) continue;
    added += E.addDocument({ kind: doc.kind || 'fact', title: doc.title || 'Restored', source: doc.source || 'backup', text: doc.text });
  }
  const d2 = defaults();
  S = Object.assign(d2, d.state, {
    m: Object.assign(d2.m, (d.state.m || {})),
    evo: Object.assign(d2.evo, (d.state.evo || {})),
    modes: Object.assign(d2.modes, (d.state.modes || {})),
    behavior: Object.assign(d2.behavior, (d.state.behavior || {})),
    stats: Object.assign(d2.stats, (d.state.stats || {})),
    intelTotals: Object.assign({}, d2.intelTotals, d.state.intelTotals || {}),
    achievements: Array.isArray(d.state.achievements) ? d.state.achievements : []
  });
  // restore LLM config from server state (persisted separately from localStorage)
  if (d.state.llm && typeof d.state.llm === 'object') {
    Object.assign(E.llm.config, d.state.llm);
    try { E.llm.save(); } catch (e) {}
  }
  S.memory = Array.isArray(S.memory) ? S.memory : [];
  // clamp restored behavior config into safe ranges (mirror of sanitizeBehavior, which is not reachable from here)
  const B = S.behavior;
  B.verbosity = clamp(+B.verbosity || 2, 1, 3); B.thinkMs = clamp(+B.thinkMs || 350, 50, 3000);
  B.curiosity = clamp(+B.curiosity || 0.3, 0, 1); B.emoji = !!B.emoji; B.reflection = !!B.reflection;
  if (!GREETINGS.includes(B.greeting)) B.greeting = 'Hello';
  if (!TONES.includes(B.tone)) B.tone = 'neutral';
  render(); save(); syncCorpus(true);
  return { ok: true, msg: `restored ${added} chunk(s) · ${S.memory.length} repo(s) remembered` };
}
let busy = false, learning = false;

/* ---------- logging ---------- */
const term = $('#terminal'), chat = $('#chat');
function log(cls, text) {
  const d = document.createElement('div'); d.className = 'ln ' + cls; d.textContent = text;
  term.appendChild(d); term.scrollTop = term.scrollHeight; return d;
}
function chatMsg(who, text) {
  const d = document.createElement('div'); d.className = 'msg ' + who;
  if (who === 'bot') { const w = document.createElement('span'); w.className = 'who'; w.textContent = 'COG-AI'; d.appendChild(w); }
  d.appendChild(document.createTextNode(text)); chat.appendChild(d); chat.scrollTop = chat.scrollHeight; return d;
}
function toast(text) {
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = text; $('#toasts').appendChild(t);
  setTimeout(() => { t.style.transition = '.4s'; t.style.opacity = 0; setTimeout(() => t.remove(), 400); }, 3600);
}

/* ---------- mode helpers ---------- */
const on = k => !!S.modes[k];
const lockMsg = k => [['warn', t('lock.needs', { name: localizedModes()[k].name })]];
const anyBusyMsg = () => [['warn', t('busy.wait')]];

/* ---------- behavior config (really mutated) ---------- */
function snapshot(note) {
  S.history.push({ v: S.version, behavior: JSON.parse(JSON.stringify(S.behavior)), note });
  if (S.history.length > 20) S.history.shift();
}
function selfModify(auto) {
  const B = S.behavior; snapshot(auto ? 'autonomous tuning' : 'self-modify');
  const muts = [
    () => { const o = B.greeting; B.greeting = pick(GREETINGS.filter(g => g !== o)); return `greeting: "${o}" → "${B.greeting}"`; },
    () => { const o = B.tone; B.tone = pick(TONES.filter(g => g !== o)); return `tone: "${o}" → "${B.tone}"`; },
    () => { const o = B.verbosity; B.verbosity = o >= 3 ? 2 : o <= 1 ? 2 : pick([1, 3]); return `verbosity: ${o} → ${B.verbosity}`; },
    () => { B.emoji = !B.emoji; return `emoji: ${!B.emoji} → ${B.emoji}`; },
    () => { const o = B.thinkMs; B.thinkMs = pick([250, 400, 600, 800].filter(x => x !== o)); return `thinkMs: ${o} → ${B.thinkMs}`; },
    () => { const o = B.curiosity; B.curiosity = +(0.1 + Math.random() * 0.8).toFixed(2); return `curiosity: ${o} → ${B.curiosity}`; }
  ];
  const change = pick(muts)(); S.version++;
  S.history[S.history.length - 1].change = change;
  return change;
}
function rollback() {
  const h = S.history.pop(); if (!h) return null;
  S.behavior = h.behavior; S.version = h.v;
  return h;
}
const style = s => {
  const B = S.behavior;
  if (B.tone === 'playful') s += B.emoji ? ' ✨' : ' ~';
  else if (B.tone === 'formal') s = s.replace(/^Hey/, 'Good day').replace(/!/g, '.');
  else if (B.tone === 'terse') s = s.split(/(?<=[.!?])\s/)[0];
  else if (B.emoji) s += ' 🙂';
  return s;
};

/* ---------- achievements (real counters, sim rewards) ---------- */
const ACH = [
  { id: 'q10', icon: '❓', name: 'Inquisitor',    desc: 'Ask 10 questions',        reward: '+4 evolution', test: st => st.questionsAsked >= 10 },
  { id: 'q50', icon: '🔮', name: 'Oracle',        desc: 'Ask 50 questions',        reward: '+8 evolution', test: st => st.questionsAsked >= 50 },
  { id: 'r1',  icon: '🌱', name: 'First Harvest', desc: 'Learn 1 repo',            reward: '+4 evolution', test: st => st.reposLearned >= 1 },
  { id: 'r3',  icon: '📚', name: 'Knowledge Hoarder', desc: 'Learn 3 repos',       reward: 'PERK — Knowledge Momentum: Expand Knowledge +50% evolution', test: st => st.reposLearned >= 3, perk: 'momentum' },
  { id: 'r10', icon: '🏛', name: 'Archivist Prime', desc: 'Learn 10 repos',        reward: '+10 evolution', test: st => st.reposLearned >= 10 },
  { id: 'w3',  icon: '🌐', name: 'Polymath',      desc: 'Learn 3 Wikipedia articles', reward: '+4 evolution', test: st => st.wikiLearned >= 3 },
  { id: 'u1',  icon: '🧬', name: 'First Patch',   desc: 'Run Self-Update once',    reward: '+4 evolution', test: st => st.selfUpdates >= 1 },
  { id: 'u5',  icon: '🔧', name: 'Code Surgeon',  desc: 'Run Self-Update 5 times', reward: '+8 evolution', test: st => st.selfUpdates >= 5 },
  { id: 'd3',  icon: '🩺', name: 'Health Inspector', desc: 'Run Diagnostic 3 times', reward: '+4 evolution', test: st => st.diagnostics >= 3 },
  { id: 'o3',  icon: '⚡', name: 'Optimizer',     desc: 'Run Optimize 3 times',    reward: '+4 evolution', test: st => st.optimizeOps >= 3 },
  { id: 'h1',  icon: '🩹', name: 'Auto-Repair',   desc: 'One heal that fixes ≥1 issue', reward: 'PERK — Auto-Repair Protocol: Diagnostic now self-repairs first', test: st => st.healsFixed >= 1, perk: 'autoRepair' },
  { id: 'f5',  icon: '📝', name: 'Note Taker',    desc: 'Remember 5 facts',        reward: 'PERK — Neural Archive: recall shows relevance bars', test: st => st.facts >= 5, perk: 'archive' },
  { id: 'rb1', icon: '⏪', name: 'Time Traveler', desc: 'Roll back a behavior change', reward: '+4 evolution', test: st => st.rollbacks >= 1 },
  { id: 'c5',  icon: '⚒', name: 'Code Merchant', desc: 'Learn 10 GitHub source files',  reward: '+6 evolution', test: st => st.codeFiles >= 10 },
  { id: 's1',  icon: '🧬', name: 'Skill Fusion',  desc: 'Complete a Skill Merge (repos + code + wiki → your corpus)', reward: '+8 evolution', test: st => st.skillMerges >= 1 },
  { id: 'i1',  icon: '🛰', name: 'Intel Operative', desc: 'Run 1 GitHub Intel source',   reward: '+4 evolution', test: st => st.intelRuns >= 1 },
  { id: 'i12', icon: '🕷', name: 'The Crawler',   desc: 'Cover all 12 GitHub Intel sources', reward: '+10 evolution', test: st => st.intelUnique >= 12 }
];
const hasAch = id => S.achievements.includes(id);
const PERK = { momentum: () => hasAch('r3'), autoRepair: () => hasAch('h1'), archive: () => hasAch('f5') };
function checkAchievements() {
  for (const a of ACH) {
    if (!hasAch(a.id) && a.test(S.stats)) {
      S.achievements.push(a.id);
      const _lan = (LANG === 'bn' && (bnx().ACH || {})[a.id]) ? bnx().ACH[a.id] : {};
      log('agi', `🏆 ACHIEVEMENT — ${a.icon} ${_lan.name || a.name}: ${_lan.desc || a.desc}${a.perk ? ' · PERK UNLOCKED' : ''}`);
      toast(t('toast.ach', { name: (LANG === 'bn' && (bnx().ACH || {})[a.id]) ? (bnx().ACH[a.id].name || a.name) : a.name }));
      addEvo((a.id === 'q50' || a.id === 'r10' || a.id === 'u5') ? 8 : 4);
    }
  }
}
function bumpStats(patch) { for (const k in patch) S.stats[k] = (S.stats[k] || 0) + patch[k]; checkAchievements(); }

/* ---------- sim metrics (derived from REAL engine state) ---------- */
function engineLoadTarget() { return busy ? 72 : clamp(34 + E.stats().totalDocs * 0.06 + (S.auto ? 6 : 0)); }
function engineKnow() { const s = E.stats(); return clamp(12 + s.totalDocs * 1.15 + Math.log10(s.words + 10) * 4); }
function engineAuto() { return clamp(18 + (S.auto ? 28 : 0) + S.evo.stage * 9 + Object.values(S.modes).filter(Boolean).length * 2); }
function engineQuality() { return clamp(58 + (S.lastDiag || 0) + (E.stats().totalDocs > 20 ? 8 : 0)); }
const bump = d => { for (const k in d) S.m[k] = clamp(S.m[k] + d[k]); };
const evoMultiplier = () => 1 + Object.values(S.modes).filter(Boolean).length * 0.25;
function addEvo(n) {
  if (S.finished) return;
  S.evo.prog += n;
  while (S.evo.prog >= 100) {
    if (S.evo.stage >= 4) { S.evo.prog = 100; S.finished = true; log('agi', '🏁 FINAL STAGE COMPLETE — simulated AGI milestone reached (still not real intelligence).'); toast('🏁 Final stage complete (simulated)'); break; }
    if (S.evo.stage === 3 && !on('agi')) { S.evo.prog = 99; if (!S.gateWarned) { S.gateWarned = true; log('warn', '🔒 Stage 4 → 5 requires AGI mode. Progress held at 99%.'); } break; }
    S.evo.prog -= 100; S.evo.stage++;
    log('agi', `⬆ STAGE UP → ${S.evo.stage + 1}. ${STAGES[S.evo.stage].n}`);
    toast(`⬆ Evolved to stage ${S.evo.stage + 1}: ${STAGES[S.evo.stage].n}`);
    S.gateWarned = false;
  }
}
const bar = (v, n = 20) => '█'.repeat(Math.round(v / 100 * n)) + '░'.repeat(n - Math.round(v / 100 * n));
const fmtTime = () => new Date().toLocaleString([], { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });

/* ---------- help & status ---------- */
function help() {
  return [
    ['sys', t('help.r1')],
    ['ok', t('help.r2')],
    ['ok', t('help.r3')],
    ['ok', t('help.r4')],
    ['ok', t('help.r5')],
    ['ok', t('help.r6')],
    ['ok', t('help.r7')],
    ['ok', t('help.r8')],
    ['ok', t('help.r9')],
    ['ok', t('help.r10')],
    ['ok', t('help.math')],
    ['ok', t('help.gk')],
    ['sys', t('help.s1')],
    ['ok', t('help.s2')],
    ['ok', t('help.s3')],
    ['sys', t('help.foot')]
  ];
}
function status() {
  const m = S.m, st = localizedStages()[S.evo.stage], e = E.stats();
  const lm = localizedModes();
  return [
    ['sys', '—— REAL ENGINE ——'],
    ['ok',  t('status.corpus', { n: e.totalDocs, w: e.words })],
    ['ok',  t('status.backend', { b: E.llm.config.backend })],
    ['sys', '—— SIMULATION ——'],
    ['ok',  `${(bnT().METRICS || {}).load || 'Cognitive Load'}   ${bar(m.load)} ${m.load.toFixed(0)}%`],
    ['ok',  `${(bnT().METRICS || {}).know || 'Knowledge Base'}   ${bar(m.know)} ${m.know.toFixed(0)}%`],
    ['ok',  `${(bnT().METRICS || {}).auto || 'Autonomy Level'}   ${bar(m.auto)} ${m.auto.toFixed(0)}%`],
    ['ok',  `${(bnT().METRICS || {}).quality || 'Code Quality'}     ${bar(m.quality)} ${m.quality.toFixed(0)}%`],
    ['agi', t('status.stage', { s: S.evo.stage + 1, name: st.n, p: S.evo.prog.toFixed(1) })],
    ['sys', t('status.behavior', { v: S.version, n: S.memory.length, modes: Object.keys(S.modes).filter(on).map(k => lm[k].name).join(', ') || t('status.none') })]
  ];
}

/* ---------- REAL brain ---------- */
async function brain(raw) {
  const t = raw.trim(), l = t.toLowerCase();
  if (!t) return [];
  if (l === 'help' || l === '?' || l === 'commands') return help();
  if (l === 'math' || l.startsWith('math ') || l === 'gk' || l.startsWith('gk ')) return mathGkCommand(t, l);
  if (l === 'status') return status();
  if (l === 'clear' || l === 'cls') { term.innerHTML = ''; return []; }
  if (l === 'time') return [['ai', 'Local time: ' + fmtTime()]];
  if (l === 'date') return [['ai', new Date().toDateString()]];
  if (/^(hello|hi|hey|yo|sup)\b/.test(l)) return [['ai', style(`${S.behavior.greeting}! I'm COG-AI — a real retrieval engine with an LLM optional on top. Ask me anything, or type "help".`)]];
  if (l === 'name' || /who are you|your name|what are you/.test(l)) return [['ai', `I'm COG-AI v${S.version}. Under the hood: a BM25 retrieval index over ${E.stats().totalDocs} documents with optional grounded LLM generation. The "AGI" badges are a simulation layer — this part is a real, working information system, not a mind.`]];
  if (l.startsWith('weather')) {
    const city = t.slice(7).trim() || undefined;
    try {
      const w = await E.weather(city);
      return [['ai', style(`Weather in ${w.city}: ${w.temp}°C (feels ${w.feels}°C), ${w.desc}, humidity ${w.humidity}%, wind ${w.wind} km/h. — live from Open-Meteo.`)]];
    } catch (e) { return [['err', `Weather fetch failed: ${e.message}. (Needs network; nothing is faked.)`]]; }
  }
  if (l.startsWith('calc ')) {
    const expr = t.slice(5).trim();
    if (!/^[\d+\-*/().%\s]+$/.test(expr)) return [['err', 'calc only accepts digits and + - * / ( ) % — got: ' + expr]];
    try { const v = Function('"use strict";return (' + expr + ')')(); return [['ai', `${expr} = ${typeof v === 'number' && isFinite(v) ? +v.toPrecision(12) : 'undefined'}`]]; }
    catch (e) { return [['err', 'Calc error: ' + e.message]]; }
  }
  if (l === 'joke' || /tell.*joke/.test(l)) return [['ai', pick(JOKES)]];
  if (l === 'modes') return [['sys', 'Modes:'], ...Object.keys(MODES).map(k => [on(k) ? 'ok' : 'warn', `  ${on(k) ? '●' : '○'} ${MODES[k].name} — ${on(k) ? 'enabled' : 'disabled'}`])];

  /* SIM-layer commands */
  if (l === 'self-modify' || l === 'self modify' || l === 'selfmodify') {
    if (!on('self')) return lockMsg('self');
    const c = selfModify(false); addEvo(1.5); bump({ auto: 2, quality: 1 });
    return [['self', '🧬 Snapshot saved. Mutating behavior config…'], ['self', `✔ Patched: ${c}`], ['self', `Now running behavior v${S.version}. Type "rollback" to undo. (Config, not weights — the neural nets are untouched.)`]];
  }
  if (l === 'inspect code' || l === 'inspect' || l === 'code') {
    if (!on('dev')) return lockMsg('dev');
    return [['dev', '// behavior.js (live, v' + S.version + ')'], ['code', JSON.stringify(S.behavior, null, 2)], ['dev', `History: ${S.history.length} snapshot(s) available for rollback.`]];
  }
  if (l === 'rollback') {
    if (!on('dev')) return lockMsg('dev');
    const h = rollback(); if (!h) return [['warn', 'Nothing to roll back — no snapshots.']];
    bumpStats({ rollbacks: 1 });
    return [['dev', `⏪ Rolled back to behavior v${S.version} (undid: ${h.change || h.note}).`]];
  }
  if (l === 'agi' || /\bagi\b/.test(l)) {
    if (!on('agi')) return lockMsg('agi');
    const st = STAGES[S.evo.stage];
    return [['agi', `🌌 SIM evolution: stage ${S.evo.stage + 1}/5 — ${st.n} at ${S.evo.prog.toFixed(1)}%.`],
      ['sys', 'Honest note: the tracker is gamification. The REAL side of me is the retrieval/LLM pipeline — no artificial general intelligence exists here.']];
  }
  if (l === 'update' || l === 'expand' || l === 'diagnostic' || l === 'optimize') {
    runAction({ update: 'update', expand: 'expand', diagnostic: 'diag', optimize: 'optim' }[l]); return [];
  }

  /* REAL memory commands */
  if (l === 'memory' || /what do you (know|remember|learn)/.test(l)) {
    const e = E.stats();
    const out = [['ai', style(`Corpus: ${e.totalDocs} chunks, ~${e.words} words (${Object.entries(e.byKind).map(([k,v])=>v+' '+k).join(', ')}). Repos learned: ${S.memory.length}.`)]];
    S.memory.slice(-5).reverse().forEach(r => out.push(['ok', `  • ${r.name} ★${(r.stars||0).toLocaleString()} — ${r.concepts.join(', ')}`]));
    return out;
  }
  if (l.startsWith('forget memory')) { backupState('forgetMemory'); const n = E.clearCorpus(); S.memory = []; save(); syncCorpus(true); render(); return [['warn', `Cleared ${n} non-seed chunks from the corpus. Seed knowledge kept.`]]; }
  if (l.startsWith('remember ')) {
    const fact = t.slice(9).trim(); if (fact.length < 3) return [['err', 'Usage: remember <fact>']];
    const n = E.addDocument({ kind: 'fact', title: 'User fact · ' + new Date().toLocaleDateString(), source: 'you', text: fact });
    bumpStats({ facts: 1 }); bump({ know: 1 }); addEvo(0.5); syncCorpus(true); render();
    return [['ai', style(`Remembered (${n} chunk${n > 1 ? 's' : ''} indexed). Ask me about it — it is really in the corpus now.`)]];
  }
  if (l.startsWith('recall ')) {
    const res = E.search(t.slice(7).trim(), 3);
    if (!res.length) return [['sys', 'No matches in corpus.']];
    const rel = PERK.archive() ? (r => ' ' + '▰'.repeat(Math.max(1, Math.min(10, Math.round(r.score)))).padEnd(10, '▱')) : () => '';
    return [['sys', 'Top matches:' + (PERK.archive() ? '  (Neural Archive: relevance ▰)' : '')], ...res.map(r => ['ok', `  [${r.score.toFixed(2)}]${rel(r)} ${r.doc.title} — ${r.doc.text.slice(0, 140)}…`])];
  }
  if (l.startsWith('search ')) {
    try {
      const rs = await E.searchRepos(t.slice(7).trim(), 5);
      if (!rs.length) return [['sys', 'No repos found.']];
      return [['sys', 'GitHub — top 5 by stars:'], ...rs.map(r => ['ok', `  ${r.name} ★${r.stars.toLocaleString()} (${r.lang}) — ${r.desc}`]), ['sys', 'Learn one with: learn owner/repo']];
    } catch (e) { return [['err', 'GitHub search failed: ' + e.message]]; }
  }
  if (/^codeberg(\s+|$)/.test(l)) {
    const arg = t.slice('codeberg'.length).trim();
    if (arg && arg.includes('/')) { learnCodebergSpecific(arg, true); return [['ai', style(`⏳ Fetching ${arg} from Codeberg… (real network call; 🎓 on success, ✖ with the reason on failure)`)]]; }
    return [['sys', 'Usage: codeberg owner/repo — e.g.  codeberg forgejo/forgejo', 'Learns repo metadata + README from codeberg.org (Forgejo API v1). Anonymous works; the optional Codeberg token lifts throttling. Note: Codeberg has no code-search API — that stays GitHub-only.']];
  }
  if (l === 'learn' || l.startsWith('learn ')) {
    if (!on('agi')) return lockMsg('agi');
    const arg = t.slice(5).trim();
    const cbMatch = arg.match(/^codeberg[:\s]+(\S+\/\S+)/i);
    if (cbMatch) { learnCodebergSpecific(cbMatch[1], true); return [['ai', style(`⏳ Fetching ${cbMatch[1]} from Codeberg… (real network call; 🎓 on success, ✖ with the reason on failure)`)]]; }
    if (arg && arg.includes('/')) { learnSpecific(arg, true); return [['ai', style(`⏳ Fetching ${arg} from GitHub… (real network call — up to ~12 s per request; 🎓 on success, ✖ with the reason on failure)`)]]; }
    learnOne(true); return [['ai', style('Learning cycle started — watch the learner panel. (Live GitHub fetch.)')]];
  }

  /* REAL llm commands */
  if (l === 'llm' || /^llm (status|test|auto|none|builtin|ollama|lmstudio|github|openai|puter|pollinations|gemini|xai|bazaarlink)$/.test(l)) {
    const [, cmd] = l.match(/^llm(?:\s+(\w+))?$/) || [];
    if (!cmd || cmd === 'status') {
      const probe = await E.llm.probe();
      const lines = [['sys', 'LLM backends (live probe):'],
        ['ok', `  active backend : ${E.llm.config.backend}`]];
      for (const p of probe) {
        const mark = p.state === 'ready' ? '● READY  ' : p.state === 'error' ? '✖ ERROR  ' : p.state === 'unconfigured' ? '○ NOT SET' : '○ ABSENT ';
        lines.push([p.state === 'ready' ? 'ok' : p.state === 'error' ? 'err' : 'warn', `  ${mark} ${p.id.padEnd(7)} ${p.detail}`]);
        if (p.state !== 'ready') lines.push(['sys', `            → ${p.hint}`]);
      }
      lines.push(['sys', '  Switch: llm auto|builtin|ollama|lmstudio|github|openai|puter|pollinations|gemini|xai|bazaarlink|none · Deep test: llm test']);
      if (!probe.some(p => p.state === 'ready')) lines.push(['warn', '  Nothing ready yet — answers run in extractive mode (still real, cited, offline). Attach any one backend to unlock fluent LLM answers.']);
      return lines;
    }
    if (cmd === 'test') {
      try { const r = await E.llm.complete('Reply with exactly: COG-AI online.', 'You are a terse connectivity probe.'); return [['ok', `✔ Backend responded (${r.via}): ${r.text}`]]; }
      catch (e) {
        const lines = [['err', '✖ LLM test failed: ' + e.message], ['sys', 'Per-backend probe:']];
        for (const p of await E.llm.probe()) lines.push([p.state === 'ready' ? 'ok' : 'warn', `  ${p.state.toUpperCase().padEnd(12)} ${p.id.padEnd(7)} ${p.detail}`]);
        lines.push(['sys', 'Fix any line above, or keep using extractive mode — it needs nothing.']);
        return lines;
      }
    }
    if (['auto', 'builtin', 'ollama', 'lmstudio', 'github', 'openai', 'pollinations', 'puter', 'gemini', 'xai', 'bazaarlink', 'none'].includes(cmd)) { E.llm.config.backend = cmd; E.llm.save(); renderEnginePanel(); return [['ok', `Answer backend → ${cmd}`]]; }
  }

  if (l === 'diagnose' || l === 'diagnostic --real') {
    if (PERK.autoRepair()) { const rep = await E.heal(); const fixed = rep.filter(r => r.status === 'FIXED').length; bumpStats({ healsRun: 1, healsFixed: fixed }); log('self', `🩹 Auto-Repair: ${fixed} issue(s) fixed before diagnostic`); }
    bumpStats({ diagnostics: 1 });
    return runRealDiagnostic();
  }
  if (l === 'intel' || l.startsWith('intel ')) {
    if (l.trim() === 'intel sweep') { $('#intelSweepNow').click(); return [['agi', '🛰 Full Intel sweep started — watch the Intel panel.']]; }
    const totals = S.intelTotals || {};
    const lines = [['sys', t('intel.helpHeader')], ...E.intelSources().map(src => { const n = totals[src.id] || 0; return [n > 0 ? 'ok' : 'warn', `  ${n > 0 ? '●' : '○'} ${src.label} — ${n} stored`]; }), ['sys', t('intel.helpRun')]];
    return lines;
  }
  if (l === 'skill') { renderSkillReport(S.lastSkillReport); return S.lastSkillReport ? [['ok', `🧬 Last merge: ${S.lastSkillReport.topic} — ${S.lastSkillReport.newConcepts.length} new concept(s) fused. See the Skill Engine panel.`]] : [['sys', 'No Skill Merge yet — press “🧬 Run Skill Merge” or type: skill merge LLM']]; }
  if (l.startsWith('skill merge') || l === 'skillmerge') { const topic = t.slice(11).trim() || 'LLM'; runSkillMergeCmd(topic); return [['ai', style(`Running Skill Merge for "${topic}" — live GitHub + Wikipedia. Watch the Skill Engine panel.`)]]; }
  if (l.startsWith('learn code')) {
    const q = t.slice(10).trim() || 'LLM';
    try { const c = await E.learnCode(q, 4); bumpStats({ codeFiles: c.learned.length }); return [['sys', `⌨ Code learning ("${q}"${E.gh.config.token ? ', code search' : ', tree fallback'}):`], ...c.learned.map(f => ['ok', `  ↳ ${f.repo} · ${f.file} — ${f.concepts.slice(0, 4).join(', ')}`]), ['ok', `✔ ${c.learned.length} file(s) indexed into your corpus. Ask me about them.`]]; }
    catch (e) { return [['err', '✖ ' + e.message]]; }
  }
  if (l.startsWith('learn repos')) {
    const m = l.match(/^learn repos\s*(stars|forks)?\s*(.*)$/); const sort = (m && m[1]) || 'stars'; const q = (m && m[2].trim()) || 'LLM';
    try { const rs = await E.searchReposExtended(q, sort, 5); return [['sys', `GitHub repos "${q}" sort=${sort}:`], ...rs.map(r => ['ok', `  ${r.name} ★${r.stars.toLocaleString()} ⑂${r.forks.toLocaleString()} (${r.lang}) — ${r.desc}`]), ['sys', 'Learn one fully with: learn owner/repo']]; }
    catch (e) { return [['err', '✖ ' + e.message]]; }
  }
  if (l === 'fix' || l === 'heal' || l === 'autofix') {
    const rep = await E.heal(); const fixed = rep.filter(r => r.status === 'FIXED').length;
    bumpStats({ healsRun: 1, healsFixed: fixed });
    return [['sys', '🩹 Self-heal report:'], ...rep.map(r => [r.status === 'pass' ? 'ok' : r.status === 'FIXED' ? 'self' : r.status === 'FAIL' ? 'err' : 'warn', `  ${String(r.status).padEnd(5)} ${r.check}${r.detail ? ' — ' + r.detail : ''}`]), ['ok', `✔ ${fixed} issue(s) repaired.`]];
  }
  if (l.startsWith('learn article ')) {
    if (!on('llm')) return lockMsg('llm');
    const topic = t.slice(14).trim(); if (!topic) return [['err', 'Usage: learn article <topic>']];
    try { const art = await E.learnArticle(topic); bumpStats({ wikiLearned: 1 }); bump({ know: 1 }); addEvo(2); return [['ok', `🌐 Learned Wikipedia · ${art.title} (+${art.chunks} chunks indexed). Ask me about it.`]]; }
    catch (e) { return [['err', '✖ ' + e.message]]; }
  }

  if (l.startsWith('tokens ')) {
    if (!on('llm')) return lockMsg('llm');
    const txt = t.slice(7).trim() || 'hello world';
    const toks = txt.match(/\w+|[^\w\s]/g) || [];
    return [['ai', `${toks.length} tokens (regex word tokenizer — real, but not a BPE vocabulary):`], ['ok', toks.map(w => `[${w}]`).join(' ')]];
  }
  if (l.startsWith('explain ')) {
    if (!on('llm')) return lockMsg('llm');
    const topic = t.slice(8).trim() || 'attention';
    const hits = E.search(topic, 1);
    if (hits.length) return [['ai', `Grounded in corpus — [${hits[0].doc.title}]: ${hits[0].doc.text}`]];
    return [['ai', `No corpus entry for "${topic}" yet — try: learn huggingface/transformers, or ask a fuller question.`]];
  }

  /* identity & small-talk — always answered honestly, offline */
  if (/who are you|what are you|what is your name|your name\b|about yourself|tell me about you|who made you|who built you|who created you/.test(l)) return [['ai', 'I am COG-AI — a retrieval engine that lives in this page: BM25 search over a real document corpus, answers with citations, live GitHub/web learning when you add keys, plus a simulated evolution console for fun. Type "help" — or ask me a question.']];
  if (/are you (a )?(human|person|robot|bot|assistant|ai|gpt|claude|gemini|chatgpt)\b/.test(l)) return [['ai', 'I am software — a retrieval engine running entirely in your browser. Any LLM I answer through is one you configured; the evolution meter is theater. I do not have consciousness — I have an index and some fetch calls.']];

  /* SIM fallback chatter */
  if (/how are you|how.?s it going/.test(l)) return [['ai', `Telemetry: load ${S.m.load.toFixed(0)}%, corpus ${E.stats().totalDocs} chunks, evolution stage ${S.evo.stage + 1}/5 (SIM). Systems nominal.`]];
  if (/thank/.test(l)) return [['ai', "You're welcome!"]];
  if (/\b(bye|goodbye|see you)\b/.test(l)) return [['ai', 'Goodbye! I keep learning while this tab is open — and I mean that literally.']];
  if (/are you (real|conscious|alive|sentient)|real agi|truly self/.test(l)) return [['ai', 'The retrieval and any configured LLM are real. The evolution tracker, self-update show and AGI claims are theater. I do not have consciousness or desires — I have an index and some fetch calls.']];
  if (/what can you do|capabilit/.test(l)) return [['ai', 'I can answer from a real BM25 corpus (and a real LLM if you attach one), fetch + index live GitHub repos, tell real weather, remember facts you dictate, and run a simulated evolution console for fun. Type "help".']];

  /* default: REAL question answering */
  const res = await E.ask(t);
  S.unknown++; bump({ load: 2 }); addEvo(0.2);
  const prefix = res.mode === 'llm' ? `🤖 via ${res.via || 'LLM'}\n` : res.mode === 'extractive' ? '📖 extractive answer (no LLM needed)\n' : '';
  return [['ai', prefix + res.text]];
}
const B = () => S.behavior;

/* ---------- I/O handling ---------- */
let thinking = false;
async function handle(text, channel) {
  if (thinking || !text.trim()) return;
  thinking = true;
  if (channel === 'term') log('user', text); else chatMsg('me', text);
  const typing = channel === 'term' ? log('sys', 'Thinking') : chatMsg('bot', '');
  if (channel === 'term') typing.innerHTML = 'Thinking<span class="dots"><span>.</span><span>.</span><span>.</span></span>';
  else typing.insertAdjacentHTML('beforeend', '<span class="dots"><span>●</span> <span>●</span> <span>●</span></span>');
  await sleep(120 + Math.random() * 150);
  let lines = [];
  try { lines = await brain(text); } catch (e) { lines = [['err', 'Internal error: ' + (e && e.message || e)]]; }
  typing.remove();
  if (channel === 'term') { for (const [c, t] of lines) { if (t) log(c, t); await sleep(30); } }
  else { const body = lines.map(x => x[1]).filter(Boolean).join('\n'); if (body) chatMsg('bot', body); }
  bumpStats({ questionsAsked: 1 }); bump({ load: 2 }); render(); save();
  thinking = false;
}

$('#form').addEventListener('submit', e => {
  e.preventDefault(); const v = $('#input').value; $('#input').value = '';
  if (v.trim()) { hist.push(v); hi = hist.length; }
  handle(v, tab);
});
const hist = []; let hi = 0;
$('#input').addEventListener('keydown', e => {
  if (e.key === 'ArrowUp' && hist.length) { hi = Math.max(0, hi - 1); e.target.value = hist[hi]; e.preventDefault(); }
  if (e.key === 'ArrowDown' && hist.length) { hi = Math.min(hist.length, hi + 1); e.target.value = hist[hi] || ''; e.preventDefault(); }
});
let tab = 'term';
function setTab(next) {
  tab = next;
  document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x.dataset.tab === next));
  $('#paneTerm').classList.toggle('hidden', next !== 'term');
  $('#paneChat').classList.toggle('hidden', next !== 'chat');
  const showInput = next === 'term' || next === 'chat';
  $('#form').style.display = showInput ? '' : 'none';
  $('#prompt').textContent = next === 'term' ? 'cog@engine:~$' : 'you ▸';
  $('#input').placeholder = next === 'term' ? 'Type a command or any question… try  help' : 'Ask COG-AI anything — real answers, cited…';
  if (showInput) $('#input').focus();
}
document.querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => setTab(b.dataset.tab)));
['hello', 'intel sweep', 'skill merge LLM', 'learn code LLM', 'learn codeberg forgejo/forgejo', 'what is retrieval augmented generation?', 'learn pytorch/pytorch', 'fix', 'diagnose'].forEach(c => {
  const b = document.createElement('button'); b.className = 'chip'; b.type = 'button'; b.textContent = c;
  b.onclick = () => handle(c, tab); $('#chips').appendChild(b);
});

async function runSkillMergeCmd(topic) {
  if (busy) { log('warn', anyBusyMsg()[0][1]); return; }
  const fakeBtn = null;
  busy = true; render();
  log('sys', `🧬 Skill Merge for "${topic}" — running live…`);
  try {
    const report = await E.skillMerge(topic);
    S.lastSkillReport = report;
    for (const r of report.topStarred || []) log('ok', '  ★ top starred: ' + r);
    for (const r of report.topForked || []) log('ok', '  ⑂ top forked : ' + r);
    log('ok', `  repos ingested: ${report.repos.join(', ') || 'none'}`);
    log('ok', `  code files: ${report.codeFiles}${report.codeMode ? ' (' + report.codeMode + ')' : ''}${report.codeError ? ' — ' + report.codeError : ''}`);
    log('ok', `  Wikipedia: ${report.wiki || 'n/a'}`);
    log('agi', `  🧬 NEW concept(s) fused: ${report.newConcepts.join(', ') || 'none — already covered'}`);
    const repoOk = report.repos.filter(x => !x.includes('failed')).length;
    const wikiOk = report.wiki && !String(report.wiki).startsWith('unavailable');
    bumpStats({ skillMerges: 1, codeFiles: report.codeFiles, reposLearned: repoOk, wikiLearned: wikiOk ? 1 : 0 });
    bump({ know: 10, auto: 3 }); addEvo(8);
    renderSkillReport(report); save();
  } catch (e) { log('err', '✖ Skill Merge failed: ' + e.message + ' (needs network; nothing was faked)'); }
  busy = false; render(); save();
}

/* ---------- ACTIONS: real work + SIM reward ---------- */
const ACTIONS = {
  update: { title: '🧬 Run Self-Update', desc: 'REAL: rebuilds the BM25 index & verifies corpus integrity; SIM: mutates behavior + feeds evolution', need: 'self', evo: 7, fx: { auto: 6, quality: 4, load: 6 } },
  expand: { title: '📚 Expand Knowledge', desc: 'REAL: learns a live-star-ranked GitHub repo + a Wikipedia article — both indexed for answers', need: 'llm', evo: 6, fx: { know: 9, load: 6 } },
  diag:   { title: '🩺 Run Diagnostic',  desc: 'REAL: deep health check — storage, index, network, LLMs. Auto-repairs when Auto-Repair perk is unlocked', need: 'dev', evo: 3, fx: { load: -6, quality: 2 } },
  optim:  { title: '⚡ Optimize Code',   desc: 'REAL: rebuilds & re-times the search index, reports corpus stats', need: 'dev', evo: 5, fx: { quality: 7, load: -12, auto: 1 } },
  skill:  { title: '🧬 Skill Merge', desc: 'REAL: runs your 4 GitHub search links (starred/forked repos, code search) — ingests READMEs + source files, synthesizes a Skill doc, reports new concepts', need: 'llm', evo: 8, fx: { know: 10, auto: 3 } },
  heal:   { title: '🩹 Auto-Fix (Self-Heal)', desc: 'REAL: finds broken state — malformed/duplicate chunks, quota overflow, stale index — and repairs it', need: 'dev', evo: 4, fx: { quality: 3, load: -4 } }
};
const WIKI_TOPICS = ['Large language model', 'Retrieval-augmented generation', 'Transformer (deep learning)', 'Prompt engineering', 'Artificial general intelligence', 'Generative artificial intelligence'];
const actBox = $('#actions');
function buildActions() {
  actBox.innerHTML = '';
  Object.entries(localizedActions()).forEach(([k, a]) => {
    const b = document.createElement('button'); b.className = 'act'; b.dataset.k = k;
    b.innerHTML = `<div class="t"><span>${a.title}</span><span class="lk"></span></div><div class="d">${a.desc}</div><div class="mini"><i></i></div>`;
    b.onclick = () => runAction(k);
    actBox.appendChild(b);
  });
}
buildActions();
async function runAction(k) {
  const a = ACTIONS[k];
  if (!on(a.need)) { log('warn', lockMsg(a.need)[0][1]); toast(t('toast.needMode', { name: localizedModes()[a.need].name })); return; }
  if (busy) { log('warn', anyBusyMsg()[0][1]); return; }
  busy = true; render();
  const wd = setTimeout(() => { busy = false; actBox.querySelectorAll('.act.running').forEach(b => { b.classList.remove('running'); const f = b.querySelector('.mini i'); if (f) f.style.width = '0%'; }); log('warn', '⌛ Operation timed out — buttons re-enabled.'); render(); }, 60000);
  const btn = actBox.querySelector(`[data-k=${k}]`), fill = btn.querySelector('.mini i');
  btn.classList.add('running'); fill.style.width = '15%';
  log('sys', `▶ ${a.title.replace(/^\S+\s/, '')} — real operation started`);
  try {
    if (k === 'update') {
      const t0 = performance.now(); fill.style.width = '40%';
      const s = E.rebuildIndex();
      const ms = (performance.now() - t0).toFixed(0); fill.style.width = '75%'; await sleep(250);
      const change = selfModify(false); bumpStats({ selfUpdates: 1 }); fill.style.width = '100%';
      log('self', `✔ Index rebuilt: ${s.totalDocs} chunks in ${ms} ms (real).`);
      log('self', `✔ Behavior config mutated (real, cosmetic): ${change}`);
      bump(a.fx); addEvo(a.evo);
    } else if (k === 'expand') {
      const topic = LEARN_TOPICS[S.topicCursor % LEARN_TOPICS.length]; S.topicCursor++;
      fill.style.width = '25%'; log('sys', `  Searching GitHub for "${topic}" (sorted by stars)…`);
      const rs = await E.searchRepos(topic, 1);
      if (!rs.length) throw new Error('no results');
      fill.style.width = '45%'; log('sys', `  Learning ${rs[0].name}…`);
      const repo = await learnRepoIntoCorpus(rs[0].name);
      fill.style.width = '70%';
      const wikiTopic = WIKI_TOPICS[(S.wikiCursor || 0) % WIKI_TOPICS.length]; S.wikiCursor = (S.wikiCursor || 0) + 1;
      log('sys', `  Fetching Wikipedia article "${wikiTopic}"…`);
      let wikiMsg;
      try { const art = await E.learnArticle(wikiTopic); bumpStats({ wikiLearned: 1, expansions: 1 }); wikiMsg = `Wikipedia: ${art.title} (+${art.chunks} chunks)`; }
      catch (e) { bumpStats({ expansions: 1 }); wikiMsg = 'Wikipedia failed: ' + e.message; }
      fill.style.width = '100%';
      log('ok', `✔ Learned ${repo.name} ★${repo.stars.toLocaleString()} — ${repo.concepts.slice(0, 4).join(', ')} (indexed).`);
      log('ok', `✔ ${wikiMsg}`);
      bump(a.fx); addEvo(PERK.momentum() ? a.evo * 1.5 : a.evo);
    } else if (k === 'diag') {
      if (PERK.autoRepair()) { log('self', '🩹 Auto-Repair Protocol engaged — self-heal first…'); const rep = await E.heal(); const fixed = rep.filter(r => r.status === 'FIXED').length; bumpStats({ healsRun: 1, healsFixed: fixed }); rep.filter(r => r.status === 'FIXED').forEach(r => log('self', `  FIXED ${r.check} — ${r.detail}`)); }
      fill.style.width = '35%';
      const lines = await E.diagnose(); bumpStats({ diagnostics: 1 }); fill.style.width = '80%';
      let pass = 0; lines.forEach(([n, st, detail]) => { log(st === 'PASS' || st === 'CONFIGURED' ? 'ok' : st === 'FAIL' ? 'err' : 'warn', `  ${st.padEnd(10)} ${n}${detail ? ' — ' + detail : ''}`); if (st === 'PASS') pass++; });
      S.lastDiag = Math.round((pass / lines.length) * 30); fill.style.width = '100%';
      log('ok', `✔ Diagnostic complete: ${pass}/${lines.length} checks passed.`);
      bump(a.fx); addEvo(a.evo);
    } else if (k === 'skill') {
      fill.style.width = '15%';
      const topic = ($('#skillTopic') && $('#skillTopic').value.trim()) || 'LLM';
      log('sys', `  Skill Merge starting — topic "${topic}" (live GitHub)…`);
      fill.style.width = '30%';
      const report = await E.skillMerge(topic);
      fill.style.width = '85%';
      S.lastSkillReport = report;
      for (const r of report.topStarred || []) log('ok', '  ★ top starred: ' + r);
      for (const r of report.topForked || []) log('ok', '  ⑂ top forked : ' + r);
      log('ok', `  repos ingested: ${report.repos.join(', ') || 'none'}`);
      log('ok', `  code files ingested: ${report.codeFiles}${report.codeMode ? ' (' + report.codeMode + ')' : ''}${report.codeError ? ' — ' + report.codeError : ''}`);
      log('ok', `  Wikipedia: ${report.wiki || 'n/a'}`);
      log('agi', `  🧬 ${report.newConcepts.length} NEW concept(s) fused: ${report.newConcepts.slice(0, 10).join(', ') || 'corpus already covered them'}`);
      const repoOk = report.repos.filter(x => !x.includes('failed')).length;
      const wikiOk = report.wiki && !String(report.wiki).startsWith('unavailable');
      bumpStats({ skillMerges: 1, codeFiles: report.codeFiles, reposLearned: repoOk, wikiLearned: wikiOk ? 1 : 0 });
      fill.style.width = '100%';
      renderSkillReport(report); save();
      bump(a.fx); addEvo(PERK.momentum() ? a.evo * 1.5 : a.evo);
    } else if (k === 'heal') {
      fill.style.width = '25%';
      const rep = await E.heal(); fill.style.width = '70%';
      let fixed = 0;
      for (const r of rep) {
        if (r.status === 'FIXED') fixed++;
        log(r.status === 'pass' ? 'ok' : r.status === 'FIXED' ? 'self' : r.status === 'FAIL' ? 'err' : 'warn', `  ${String(r.status).padEnd(5)} ${r.check}${r.detail ? ' — ' + r.detail : ''}`);
      }
      fill.style.width = '100%';
      bumpStats({ healsRun: 1, healsFixed: fixed });
      log('ok', `✔ Self-heal complete: ${rep.length} checks · ${fixed} issue(s) repaired.`);
      bump(a.fx); addEvo(fixed > 0 ? 6 : 2);
    } else if (k === 'optim') {
      const t0 = performance.now(); fill.style.width = '45%';
      const s = E.rebuildIndex(); const ms = (performance.now() - t0).toFixed(0); fill.style.width = '85%';
      const probe = E.search('language model', 3);
      fill.style.width = '100%'; bumpStats({ optimizeOps: 1 });
      log('ok', `✔ Index rebuilt in ${ms} ms · probe query returned ${probe.length} hits (real benchmark).`);
      log('sys', `  Corpus: ${s.totalDocs} chunks · ~${s.words} words. Try  "recall machine learning".`);
      bump(a.fx); addEvo(a.evo);
    }
  } catch (e) {
    log('err', `✖ Operation failed: ${e.message || e} (nothing was faked — check network/config and retry.)`);
    toast('✖ Failed — see console');
  }
  clearTimeout(wd);
  await sleep(400); btn.classList.remove('running'); fill.style.width = '0%';
  busy = false; render(); save();
}
async function runRealDiagnostic() {
  const lines = await E.diagnose();
  return lines.map(([n, st, detail]) => [st === 'PASS' || st === 'CONFIGURED' ? 'ok' : st === 'FAIL' ? 'err' : 'warn', `  ${st.padEnd(10)} ${n}${detail ? ' — ' + detail : ''}`]).concat([['sys', '— full report: type "diagnostic". PASS/FAIL are real checks, not theatre.']]);
}

/* ---------- GitHub learner (LIVE) ---------- */
function recordRepo(repo) {
  const ex = S.memory.find(r => r.name === repo.name);
  if (ex) { ex.reads++; ex.ts = Date.now(); ex.concepts = repo.concepts; ex.stars = repo.stars; }
  else S.memory.push({ ...repo, reads: 1, ts: Date.now() });
}
async function learnRepoIntoCorpus(fullName) {
  const repo = await E.learnRepo(fullName);
  recordRepo(repo); bumpStats({ reposLearned: 1 }); bump({ know: 1.5, auto: 0.4, load: 2 }); addEvo(1);
  if (!repo.chunks) log('sys', `${repo.name} — already in the corpus (no new chunks indexed).`);
  syncCorpus(true); render(); save();
  return repo;
}
async function learnOne(announce) {
  if (learning) { if (announce) log('warn', '⏳ Autonomous learn is already in flight — nothing was queued.'); return; }
  if (!on('agi')) { log('warn', 'Autonomous learner is locked — enable AGI mode first.'); return; }
  learning = true;
  const wd = setTimeout(() => { if (learning) { learning = false; log('warn', '⌛ learn timed out — network may be blocked here; open the live URL in a normal browser tab.'); render(); } }, 45000);
  const topic = LEARN_TOPICS[S.topicCursor % LEARN_TOPICS.length]; S.topicCursor++;
  try {
    const rs = await E.searchRepos(topic, 5);
    if (!rs.length) throw new Error('empty search result');
    const pick_ = rs[Math.floor(Math.random() * rs.length)];
    const repo = await learnRepoIntoCorpus(pick_.name);
    log('agi', `🌐 learned ${repo.name} ★${(repo.stars||0).toLocaleString()} → ${repo.concepts.slice(0,4).join(', ')}`);
    if (announce && tab === 'chat') chatMsg('bot', `Learned ${repo.name}.`);
  } catch (e) {
    log('warn', `🌐 live learning failed — nothing stored (no fake data). ${e.message}`);
  } finally { clearTimeout(wd); learning = false; render(); save(); }
}
async function learnSpecific(fullName, announce) {
  if (learning) { log('warn', '⏳ A learn operation is still in flight — nothing was queued. Wait for it to finish (or 45 s, then it auto-releases).'); return; }
  learning = true;
  const wd = setTimeout(() => { if (learning) { learning = false; log('warn', '⌛ learn timed out — nothing was stored. If this preview keeps blackholing network, open the live URL in a normal browser tab.'); render(); } }, 45000);
  try {
    const repo = await learnRepoIntoCorpus(fullName);
    log('agi', `🎓 learned ${repo.name} — indexed ${repo.chunks} chunk(s). Ask me things about it!`);
    if (announce && tab === 'chat') chatMsg('bot', `Learned ${repo.name}. Try: "what does ${repo.name.split('/')[1]} do?"`);
  } catch (e) { log('err', `✖ learn failed: ${e.message}`); } finally { clearTimeout(wd); learning = false; render(); save(); }
}
/* ---------- Codeberg learner (LIVE; anonymous works for public repos) ---------- */
async function learnCbIntoCorpus(fullName) {
  const repo = await E.cbLearnRepo(fullName);
  recordRepo({ ...repo, source: 'codeberg' }); bumpStats({ reposLearned: 1 }); bump({ know: 1.5, auto: 0.4, load: 2 }); addEvo(1);
  if (!repo.chunks) log('sys', `${repo.name} — already in the corpus (no new chunks indexed).`);
  syncCorpus(true); render(); save();
  return repo;
}
async function learnCodebergSpecific(fullName, announce) {
  if (learning) { log('warn', '⏳ A learn operation is still in flight — nothing was queued. Wait for it to finish (or 45 s, then it auto-releases).'); return; }
  learning = true;
  const wd = setTimeout(() => { if (learning) { learning = false; log('warn', '⌛ Codeberg learn timed out — nothing was stored. Open the live URL in a normal browser tab and check codeberg.org reachability.'); render(); } }, 45000);
  try {
    const repo = await learnCbIntoCorpus(fullName);
    log('agi', `🎓 learned ${repo.name} (Codeberg) — indexed ${repo.chunks} chunk(s). Ask me things about it!`);
    if (announce && tab === 'chat') chatMsg('bot', `Learned ${repo.name} from Codeberg. Try: "what does ${repo.name.split('/')[1]} do?"`);
  } catch (e) { log('err', `✖ Codeberg learn failed: ${e.message} (nothing was faked)`); } finally { clearTimeout(wd); learning = false; render(); save(); }
}
$('#learnNow').onclick = () => learnOne(true);
$('#autoLearn').onchange = e => { S.auto = e.target.checked; log('agi', S.auto ? '♾ Autonomous learning ON — live GitHub fetches while this tab is open.' : '⏸ Autonomous learning paused.'); save(); render(); };
const liveFetchEl = $('#liveFetch'); if (liveFetchEl) liveFetchEl.closest('label').style.display = 'none'; // always live now
$('#clearMem').onclick = () => { backupState('clearMemory'); const n = E.clearCorpus(); S.memory = []; log('warn', `Memory cleared (${n} chunks removed). Seed knowledge kept.`); syncCorpus(true); render(); save(); };
$('#backupNow').onclick = () => { backupState('manual'); downloadBackup(); log('ok', '💾 Backup downloaded — keep cog-backup.json somewhere safe; ♻ Restore brings memories back across any upgrade or storage wipe.'); };
$('#restoreBackup').onclick = () => {
  try {
    const raw = store.getItem(BACKUP_LATEST);
    if (!raw) { toast(t('backup.none')); log('warn', t('backup.none')); return; }
    const res = applyBackup(JSON.parse(raw));
    log(res.ok ? 'ok' : 'err', (res.ok ? '♻ ' : '✖ ') + res.msg); toast(res.ok ? t('backup.restored') : res.msg);
  } catch (e) { log('err', '✖ Restore failed: ' + (e && e.message || e)); }
};
$('#restoreFileBtn').onclick = () => $('#restoreFile').click();
$('#restoreFile').addEventListener('change', e => {
  const f = e.target.files && e.target.files[0]; if (!f) return;
  const r = new FileReader();
  r.onload = () => { let res; try { res = applyBackup(JSON.parse(String(r.result || 'null'))); } catch (e) { res = { ok: false, msg: 'not a valid backup file (' + (e && e.message || e) + ')' }; } log(res.ok ? 'ok' : 'err', (res.ok ? '♻ ' : '✖ ') + res.msg); toast(res.ok ? t('backup.restored') : res.msg); };
  r.onerror = () => log('err', '✖ Could not read the backup file.');
  r.readAsText(f); e.target.value = '';
});
$('#exportMem').onclick = () => {
  try {
    const json = JSON.stringify(E.exportCorpus(), null, 2);
    if (typeof URL !== 'undefined' && URL.createObjectURL) {
      const blob = new Blob([json], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'cog-corpus.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 500);
      toast(t('toast.export'));
    } else {
      // no object-URL support (or sandboxed iframe) — download via data URI instead
      const a = document.createElement('a'); a.href = 'data:application/json;charset=utf-8,' + encodeURIComponent(json.slice(0, 2000000)); a.download = 'cog-corpus.json'; a.click();
      toast(t('toast.export'));
    }
  } catch (e) { log('err', '✖ Export failed: ' + (e && e.message || e)); toast(t('toast.exportFail')); }
};

/* ---------- Supabase sync (optional, real) ---------- */
$('#sbUrl').value = syncCfg.url; $('#sbKey').value = syncCfg.key;
const sbStatus = $('#sbStatus'); sbStatus.textContent = (syncCfg.url && syncCfg.key) ? 'configured' : 'not connected';
$('#sbUrl').addEventListener('change', e => { syncCfg.url = e.target.value.trim(); saveSyncCfg(); sbStatus.textContent = (syncCfg.url && syncCfg.key) ? 'configured' : 'not connected'; });
$('#sbKey').addEventListener('change', e => { syncCfg.key = e.target.value.trim(); saveSyncCfg(); sbStatus.textContent = (syncCfg.url && syncCfg.key) ? 'configured' : 'not connected'; });
let syncing = false;
async function syncCorpus(quiet) {
  if (syncing || !syncCfg.url || !syncCfg.key) return;
  syncing = true; if (!quiet) sbStatus.textContent = 'syncing…';
  try {
    const rows = E.exportCorpus().map(d => ({ id: d.id, kind: d.kind, title: d.title, source: d.source, body: d.text }));
    const r = await tFetch(syncCfg.url.replace(/\/$/, '') + '/rest/v1/cog_memory?on_conflict=id', {
      method: 'POST', headers: { 'Content-Type': 'application/json', apikey: syncCfg.key, Authorization: 'Bearer ' + syncCfg.key, Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(rows)
    });
    if (!r.ok) { const t = await r.text(); throw new Error('HTTP ' + r.status + (t.includes('cog_memory') ? ' — table missing? run the SQL in the panel' : ' ' + t.slice(0, 80))); }
    sbStatus.textContent = `✓ synced ${rows.length} docs · ${new Date().toLocaleTimeString()}`;
    if (!quiet) toast('⇅ Corpus synced to Supabase');
  } catch (e) { sbStatus.textContent = '✖ ' + e.message; }
  syncing = false;
}
$('#sbSyncNow').onclick = () => syncCorpus(false);

/* ---------- GitHub Intel panel ---------- */
const intelBox = $('#intelSources');
function intelKindIcon(t) { return { repositories: '📁', issues: '🐛', code: '⌨', discussions: '💬', topics: '🏷', wikipedia: '📚', wikis: '📚' }[t] || '·'; }
function renderIntel() {
  if (!intelBox) return;
  const totals = S.intelTotals || {};
  intelBox.innerHTML = '';
  for (const src of E.intelSources()) {
    const n = totals[src.id] || 0;
    const b = document.createElement('button');
    b.className = 'intel-btn' + (n > 0 ? ' done' : '');
    const label = (LANG === 'bn' && (bnx().INTEL || {})[src.id]) ? bnx().INTEL[src.id] : src.label;
    const typeKey = src.type.replace('_', ' ');
    const typeName = (LANG === 'bn' && (bnx().TYPES || {})[typeKey]) ? bnx().TYPES[typeKey] : typeKey;
    b.innerHTML = `<span class="il">${esc(label)}</span><span class="im">${intelKindIcon(src.type)} ${esc(typeName)} · ${n > 0 ? `<b>${t('intel.stored', { n })}</b>` : t('intel.notRun')}</span>`;
    b.onclick = () => runIntel(src.id);
    intelBox.appendChild(b);
  }
  const run = Object.keys(totals).length, stored = Object.values(totals).reduce((a, v) => a + v, 0);
  const sum = $('#intelSummary'); if (sum) sum.textContent = t('intel.summaryLine', { n: run, m: stored });
}
async function runIntel(id) {
  if (busy) { log('warn', anyBusyMsg()[0][1]); return; }
  busy = true; renderIntel();
  const wd = setTimeout(() => { busy = false; log('warn', '⌛ Intel source timed out — controls re-enabled.'); render(); renderIntel(); }, 90000);
  log('sys', `🛰 Intel source "${id}" — live GitHub query…`);
  try {
    const r = await E.intel(id);
    S.intelTotals[id] = (S.intelTotals[id] || 0) + (r.stored || 0);
    if (r.kind === 'repositories') bump({ know: 3 }); else if (r.kind === 'issues') bump({ know: 2, quality: 1 }); else bump({ know: 2 });
    S.stats.intelUnique = Object.keys(S.intelTotals).length;
    bumpStats({ intelRuns: 1 });
    (r.topStarred || []).forEach(x => log('ok', '  ★ ' + x));
    (r.items || []).forEach(x => log('ok', '  ↳ ' + x));
    log('ok', `✔ ${r.label}: ${r.stored} chunk(s) stored${r.mode ? ' (' + r.mode + ')' : ''} · ${r.ms} ms`);
    $('#intelReport').innerHTML = `<div class="sr-head">${esc((LANG === 'bn' && (bnx().INTEL || {})[id]) ? bnx().INTEL[id] : r.label)} — <b>${t('intel.reportStored', { n: r.stored })}</b></div><div>${(r.items || []).map(x => `<div>· ${esc(x)}</div>`).join('')}</div><div class="hint">${t('sr.corpusHint', { n: E.stats().totalDocs })}</div>`;
    addEvo(2); syncCorpus(true); save();
  } catch (e) {
    log('err', `✖ ${id}: ${e.message}`);
    $('#intelReport').innerHTML = `<div class="sr-head" style="color:var(--bad)">${esc(id)} — ${t('intel.unavailable')}</div><div>${esc(String(e.message))}</div>`;
    toast('Source unavailable — see console');
  }
  clearTimeout(wd);
  busy = false; render(); renderIntel(); save();
}
$('#intelSweepNow').addEventListener('click', async () => {
  if (busy) { log('warn', anyBusyMsg()[0][1]); return; }
  busy = true; render();
  log('sys', '🛰 Full GitHub Intel sweep — all 12 sources, sequential (may take a minute, respects rate limits)…');
  try {
    const rs = await E.rateStatus();
    const warnBucket = (b, name) => { if (!b || !b.limit || b.remaining > 0) return; const when = b.reset ? new Date(b.reset * 1000).toLocaleTimeString() : 'unknown'; log('warn', `⚠ GitHub ${name} quota exhausted (${b.remaining}/${b.limit}) — resets ${when}. Live calls may fail honestly until then; a PAT (Skill Engine panel) gives 5,000/h.`); };
    warnBucket(rs.core, 'core'); warnBucket(rs.search, 'search');
    if (!rs.token) log('sys', '  (anonymous mode — search bucket is only 10 req/min; PAT enables discussions + true code search)');
  } catch (e) { log('warn', '⚠ GitHub quota check failed (' + (e.message || e) + ') — continuing anyway.'); }
  const wd = setTimeout(() => { busy = false; const b = $('#intelSweepNow'); if (b) { b.disabled = false; b.textContent = t('intel.sweepBtn'); } log('warn', '⌛ Intel sweep timed out — controls re-enabled.'); render(); renderIntel(); }, 240000);
  const btn = $('#intelSweepNow'); btn.disabled = true; btn.textContent = t('intel.sweeping');
  try {
    const rep = await E.intelSweep();
    for (const r of rep.results) {
      if (r.ok) { S.intelTotals[r.id] = (S.intelTotals[r.id] || 0) + (r.stored || 0); log('ok', `  ✔ ${r.label}: ${r.stored} stored`); }
      else log('warn', `  ✖ ${r.label}: ${r.error}`);
    }
    S.stats.intelUnique = Object.keys(S.intelTotals).length;
    bumpStats({ intelRuns: rep.results.length });
    log('agi', `🧬 Sweep synthesize → corpus now ${rep.totalDocs} chunks · ${rep.okSources}/12 sources OK · ${rep.stored} chunks stored`);
    log('agi', `🧬 Skill doc written: 🧪 GitHub Intel Sweep — the engine "knows" how it learns from repos, issues, code.`);
    bump({ know: 15, auto: 4 }); addEvo(10);
    $('#intelReport').innerHTML = `<div class="sr-head">Full sweep complete — <b>${rep.stored} chunks</b> from ${rep.okSources}/12 sources · corpus ${rep.totalDocs} chunks</div>${rep.results.map(r => `<div>· ${r.ok ? '✔' : '✖'} ${esc(r.label)}${r.ok ? ` — ${r.stored}` : ' — ' + esc(r.error.slice(0, 120))}</div>`).join('')}`;
    syncCorpus(true); toast(t('toast.sweepDone'));
  } catch (e) { log('err', '✖ Sweep failed: ' + e.message); }
  clearTimeout(wd);
  btn.disabled = false; btn.textContent = t('intel.sweepBtn');
  busy = false; render(); renderIntel(); save();
});
$('#intelSources') && renderIntel();

/* ---------- Skill Engine panel ---------- */
function renderSkillReport(rep) {
  const el = $('#skillReport'); if (!el) return;
  if (!rep) { el.innerHTML = `<span class="hint">${t('sr.empty')}</span>`; return; }
  el.innerHTML = `
    <div class="sr-head">${t('sr.head', { topic: esc(rep.topic), n: rep.totalDocs })}</div>
    <div class="sr-row"><span>${t('sr.starred')}</span><div>${(rep.topStarred || []).map(esc).map(x => `<div>${x}</div>`).join('')}</div></div>
    <div class="sr-row"><span>${t('sr.forked')}</span><div>${(rep.topForked || []).map(esc).map(x => `<div>${x}</div>`).join('')}</div></div>
    <div class="sr-row"><span>${t('sr.ingested')}</span><div>repos: ${esc((rep.repos || []).join(', ') || 'none')} · code files: ${rep.codeFiles} (${esc(rep.codeMode || 'n/a')}) · wiki: ${esc(rep.wiki || 'n/a')}</div></div>
    <div class="sr-row"><span>${t('sr.concepts')}</span><div class="sr-concepts">${(rep.newConcepts || []).length ? rep.newConcepts.map(c => `<span class="tag">${esc(c)}</span>`).join('') : '<i>' + t('sr.noneConcept') + '</i>'}</div></div>`;
}
const ghTokenEl = $('#ghToken');
let ghLastAccount = null;
const ghPaintStatus = () => {
  const el = $('#ghTokenStatus'); if (!el) return;
  const disc = $('#ghDisconnectBtn');
  if (ghLastAccount) {
    const a = ghLastAccount;
    const bits = [t('gh.connected', { login: a.login, name: a.name })];
    if (a.scopes && a.scopes.length) bits.push(a.scopes.join(', '));
    if (a.rateLimit) bits.push(t('gh.rate', { n: a.rateLimit.toLocaleString() }));
    el.textContent = '🟢 ' + bits.join(' · ');
    el.dataset.state = 'ok';
    if (disc) disc.hidden = false;
    const av = $('#ghAvatar'); if (a.avatar) { av.src = a.avatar; av.classList.remove('hidden'); }
  } else {
    if (E.gh.config.token) { el.textContent = t('gh.savedUnverified'); el.dataset.state = 'warn'; }
    else { el.textContent = t('gh.notConnected'); el.dataset.state = ''; }
    if (disc) disc.hidden = !E.gh.config.token;
    const av = $('#ghAvatar'); if (av) { av.classList.add('hidden'); av.removeAttribute('src'); }
  }
};
async function ghVerify(showFeedback) {
  const el = $('#ghTokenStatus');
  const token = E.gh.config.token;
  if (!token) { if (showFeedback) log('warn', t('gh.pasteFirst')); ghPaintStatus(); return; }
  if (el) { el.textContent = t('gh.verifying'); el.dataset.state = 'warn'; }
  try {
    const acc = await E.gh.account();
    ghLastAccount = acc;
    ghPaintStatus();
    if (showFeedback) { log('ok', `✅ GitHub — ${t('gh.connected', { login: acc.login, name: acc.name })} · ${t('gh.scopes', { scopes: (acc.scopes.join(', ') || 'public_repo') })}`); toast(t('gh.connectedToast', { login: acc.login })); }
  } catch (e) {
    ghLastAccount = null;
    if (el) {
      const rejected = e.code === 'UNAUTHORIZED' || e.code === 'FORBIDDEN' || /401/.test(e.message);
      el.textContent = rejected ? t('gh.rejected') : t('gh.savedUnverified');
      el.dataset.state = rejected ? 'err' : 'warn';
    }
    if (showFeedback) log('err', '✖ GitHub — ' + e.message);
  }
  renderEnginePanel();
}
if (ghTokenEl) {
  ghTokenEl.value = E.gh.config.token;
  ghTokenEl.addEventListener('change', () => {
    E.gh.config.token = ghTokenEl.value.trim();
    E.gh.save();
    const rem = $('#ghRemember');
    if (rem && rem.checked) { if (E.gh.config.token) ghServerSave(E.gh.config.token); else ghServerDelete(); }
    const tokenNote = E.gh.config.token ? t('toast.tokenSaved') : t('gh.tokenCleared');
    ghLastAccount = null;
    ghPaintStatus();
    if (E.gh.config.token) ghVerify(true); else toast(tokenNote);
  });
  const ghRem = $('#ghRemember'), ghWarn = $('#ghRememberWarn');
  if (ghRem) ghRem.addEventListener('change', async () => {
    if (ghRem.checked) {
      const tok = ghTokenEl.value.trim() || E.gh.config.token;
      if (!tok) { ghRem.checked = false; toast(t('gh.pasteFirst')); log('warn', t('gh.pasteFirst')); return; }
      const ok = await ghServerSave(tok);
      if (ok) { if (ghWarn) ghWarn.hidden = false; log('ok', t('gh.rememberSaved')); toast(t('gh.rememberSaved')); }
      else { ghRem.checked = false; log('err', t('gh.rememberFail')); }
    } else {
      await ghServerDelete();
      if (ghWarn) ghWarn.hidden = true;
      log('warn', t('gh.rememberCleared')); toast(t('gh.rememberCleared'));
    }
  });
  ghPaintStatus();
  if (E.gh.config.token) ghVerify(false);   // silent check on load
  ghRestoreFromServer();                    // async — upgrades state if an opted-in machine copy exists
}
const GH_CONNECT_URL = 'https://github.com/settings/tokens/new?description=COG-AI%20local%20engine&scopes=public_repo';
const ghConnectBtn = $('#ghConnectBtn');
if (ghConnectBtn) ghConnectBtn.addEventListener('click', () => { window.open(GH_CONNECT_URL, '_blank', 'noopener'); log('sys', '→ GitHub token page opened — classic token, scope public_repo, Generate → copy → paste above → ✓ Validate.'); });
const ghValidateBtn = $('#ghValidateBtn');
if (ghValidateBtn) ghValidateBtn.addEventListener('click', () => ghVerify(true));
const ghDisconnectBtn = $('#ghDisconnectBtn');
if (ghDisconnectBtn) ghDisconnectBtn.addEventListener('click', () => {
  E.gh.config.token = ''; ghTokenEl.value = ''; E.gh.save(); ghLastAccount = null;
  ghServerDelete();
  const rem = $('#ghRemember'), warn = $('#ghRememberWarn');
  if (rem) rem.checked = false; if (warn) warn.hidden = true;
  ghPaintStatus(); toast(t('gh.tokenCleared')); log('warn', '◌ GitHub disconnected — anonymous rate limits (60 req/h core, 10/min search).'); renderEnginePanel();
});
/* ---------- Codeberg account UI (token optional; anonymous by default; NO machine copy — by design) ---------- */
const cbTokenEl = $('#cbToken');
let cbLastAccount = null;
const cbPaintStatus = () => {
  const el = $('#cbTokenStatus'); if (!el) return;
  const disc = $('#cbDisconnectBtn');
  if (cbLastAccount) {
    el.textContent = '🟢 Codeberg — ' + cbLastAccount.login + (cbLastAccount.name && cbLastAccount.name !== cbLastAccount.login ? ' (' + cbLastAccount.name + ')' : '');
    el.dataset.state = 'ok';
    if (disc) disc.hidden = false;
  } else {
    if (E.cb.config.token) { el.textContent = t('cb.savedUnverified'); el.dataset.state = 'warn'; }
    else { el.textContent = t('cb.anon'); el.dataset.state = ''; }
    if (disc) disc.hidden = !E.cb.config.token;
  }
};
async function cbVerify(showFeedback) {
  const el = $('#cbTokenStatus');
  if (!E.cb.config.token) { if (showFeedback) log('warn', t('cb.pasteFirst')); cbPaintStatus(); return; }
  if (el) { el.textContent = t('gh.verifying'); el.dataset.state = 'warn'; }
  try {
    const acc = await E.cb.account();
    cbLastAccount = acc; cbPaintStatus();
    if (showFeedback) { log('ok', `✅ Codeberg — connected as ${acc.login}`); toast(t('cb.connectedToast', { login: acc.login })); }
  } catch (e) {
    cbLastAccount = null;
    if (el) { const rejected = e.code === 'UNAUTHORIZED' || /401/.test(e.message); el.textContent = rejected ? t('cb.rejected') : t('cb.savedUnverified'); el.dataset.state = rejected ? 'err' : 'warn'; }
    if (showFeedback) log('err', '✖ Codeberg — ' + e.message);
  }
}
if (cbTokenEl) {
  cbTokenEl.value = E.cb.config.token;
  cbTokenEl.addEventListener('change', () => {
    E.cb.config.token = cbTokenEl.value.trim();
    E.cb.save();
    cbLastAccount = null; cbPaintStatus();
    if (E.cb.config.token) cbVerify(true); else toast(t('cb.tokenCleared'));
  });
  cbPaintStatus();
  if (E.cb.config.token) cbVerify(false);
}
const cbValidateBtn = $('#cbValidateBtn');
if (cbValidateBtn) cbValidateBtn.addEventListener('click', () => cbVerify(true));
const cbDisconnectBtn = $('#cbDisconnectBtn');
if (cbDisconnectBtn) cbDisconnectBtn.addEventListener('click', () => { E.cb.config.token = ''; if (cbTokenEl) cbTokenEl.value = ''; E.cb.save(); cbLastAccount = null; cbPaintStatus(); toast(t('cb.tokenCleared')); log('warn', '◌ Codeberg disconnected — anonymous access (public repos read-only).'); });
const cbLearnBtn = $('#cbLearnBtn');
if (cbLearnBtn) cbLearnBtn.addEventListener('click', () => {
  const input = $('#cbRepo'); const full = (input && input.value.trim()) || '';
  if (!/^[^\s/]+\/[^\s/]+$/.test(full)) { log('warn', 'Usage: owner/repo — e.g. forgejo/forgejo (a repo hosted on codeberg.org)'); return; }
  learnCodebergSpecific(full, true);
});
$('#skillMergeNow').addEventListener('click', () => runAction('skill'));
$('#skillListStars').addEventListener('click', async () => { const q = ($('#skillTopic').value.trim()) || 'LLM'; log('sys', `★ GitHub repo search: "${q}" sort=stars`); try { (await E.searchReposExtended(q, 'stars', 5)).forEach((r, i) => log('ok', `  ${i + 1}. ${r.name} ★${r.stars.toLocaleString()} ⑂${r.forks.toLocaleString()} (${r.lang}) — ${r.desc}`)); } catch (e) { log('err', '✖ ' + e.message); } });
$('#skillListForks').addEventListener('click', async () => { const q = ($('#skillTopic').value.trim()) || 'LLM'; log('sys', `⑂ GitHub repo search: "${q}" sort=forks`); try { (await E.searchReposExtended(q, 'forks', 5)).forEach((r, i) => log('ok', `  ${i + 1}. ${r.name} ⑂${r.forks.toLocaleString()} ★${r.stars.toLocaleString()} (${r.lang}) — ${r.desc}`)); } catch (e) { log('err', '✖ ' + e.message); } });
$('#skillLearnCode').addEventListener('click', async () => { const q = ($('#skillTopic').value.trim()) || 'LLM'; log('sys', `⌨ Learning code for "${q}"${E.gh.config.token ? ' (true code search)' : ' (tree fallback — add token for code search)'}…`); try { const c = await E.learnCode(q, 4); bumpStats({ codeFiles: c.learned.length }); bump({ know: 3 }); c.learned.forEach(f => log('ok', `  ↳ ${f.repo} · ${f.file} (concepts: ${f.concepts.slice(0, 4).join(', ')})`)); log('ok', `✔ ${c.learned.length} source file(s) indexed into your corpus.`); render(); save(); } catch (e) { log('err', '✖ ' + e.message); } });

/* ---------- inspector & modes ---------- */
$('#btnSelfMod').onclick = () => handle('self-modify', 'term');
$('#btnRollback').onclick = () => handle('rollback', 'term');
const modesBox = $('#modes');
function buildModesBox() {
  modesBox.innerHTML = '';
  Object.entries(localizedModes()).forEach(([k, m]) => {
    const b = document.createElement('button'); b.className = 'mode ' + k; b.dataset.k = k; b.type = 'button';
    b.innerHTML = `<div class="mh"><span>${m.icon} ${m.name}</span><span class="sw"></span></div><p>${m.desc}</p><ul>${m.unlocks.map(u => `<li>${u}</li>`).join('')}</ul>`;
    b.onclick = () => setMode(k, !S.modes[k]);
    modesBox.appendChild(b);
  });
}
buildModesBox();
function setMode(k, v, quiet) {
  S.modes[k] = v; if (!quiet) { log(v ? 'ok' : 'warn', `${v ? '● Enabled' : '○ Disabled'} ${MODES[k].name} mode`); toast(`${MODES[k].icon} ${MODES[k].name} mode ${v ? 'ON' : 'OFF'}`); }
  render(); save();
}
$('#enableAll').onclick = () => { Object.keys(MODES).forEach(k => S.modes[k] = true); log('agi', '⚡ ALL MODES ENABLED — Developer · LLM Expert · Self-Modification · AGI'); toast('⚡ All modes enabled'); render(); save(); };
$('#disableAll').onclick = () => { Object.keys(MODES).forEach(k => S.modes[k] = false); log('warn', 'All modes disabled — basic chatbot only.'); render(); save(); };
/* ---------- Connected Accounts (Google → Gemini · xAI Grok · records) ---------- */
const ACC_KEY = 'cog-engine-accounts-v1';
const loadAcc = () => { try { return Object.assign({ clientId: '', google: null, log: [] }, JSON.parse(store.getItem(ACC_KEY) || '{}')); } catch (e) { return { clientId: '', google: null, log: [] }; } };
const accCfg = loadAcc();
const saveAcc = () => { try { store.setItem(ACC_KEY, JSON.stringify(accCfg)); } catch (e) {} };
const escAcc = s => esc(s);
function renderAccountActivity() {
  const ul = $('#accountActivity'); if (!ul) return;
  if (!accCfg.log.length) { ul.innerHTML = `<li class="empty">${t('acct.records.empty')}</li>`; }
  else {
    ul.innerHTML = accCfg.log.slice(0, 12).map(e => {
      const ago = new Date(e.ts).toLocaleString();
      const act = t('act.' + (e.action === 'connect' ? 'connect' : e.action === 'disconnect' ? 'disconnect' : e.action === 'verify' ? 'verify' : 'fail'));
      return `<li><b>${escAcc(e.provider)}</b> · ${escAcc(act)}${e.detail ? ' · ' + escAcc(e.detail) : ''} · <span class="hint">${escAcc(ago)}</span></li>`;
    }).join('');
  }
  const sum = $('#accountsSummary'); if (sum) { const n = (E.llm.config.googleToken && (!E.llm.config.googleTokenExp || Date.now() < E.llm.config.googleTokenExp) ? 1 : 0) + (E.llm.config.xaiKey ? 1 : 0) + (E.llm.config.blKey ? 1 : 0); sum.textContent = t('accounts.summary', { n }); }
}
function accLog(provider, action, detail) {
  accCfg.log.unshift({ ts: Date.now(), provider, action, detail: String(detail || '').slice(0, 140) });
  if (accCfg.log.length > 50) accCfg.log.length = 50;
  saveAcc(); renderAccountActivity();
}
function renderAccounts() {
  // Google row
  const gOk = !!(E.llm.config.googleToken && (!E.llm.config.googleTokenExp || Date.now() < E.llm.config.googleTokenExp));
  const gBadge = $('#googleBadge');
  if (gBadge) {
    gBadge.textContent = gOk ? t('acct.badge.connected', { name: E.llm.config.googleEmail || 'Google' }) : t('acct.badge.notConnected');
    gBadge.className = 'acct-badge ' + (gOk ? 'ok' : 'none');
  }
  $('#googleDisconnectBtn').hidden = !gOk; $('#googleUseBtn').hidden = !gOk;
  const cid = $('#googleClientId'); if (cid && !cid.value) cid.value = accCfg.clientId || '';
  // xAI row
  const xOk = !!E.llm.config.xaiKey;
  const xBadge = $('#xaiBadge');
  if (xBadge) { xBadge.textContent = xOk ? t('acct.badge.connected', { name: 'xAI' }) : t('acct.badge.notConnected'); xBadge.className = 'acct-badge ' + (xOk ? 'ok' : 'none'); }
  $('#xaiDisconnectBtn').hidden = !xOk; $('#xaiUseBtn').hidden = !xOk;
  const xk = $('#xaiKey'); if (xk && xOk) xk.placeholder = 'xai-············ (saved — re-type to replace)';
  // BazaarLink row
  const blOk = !!E.llm.config.blKey;
  const blBadge = $('#blBadge');
  if (blBadge) { blBadge.textContent = blOk ? t('acct.badge.connected', { name: 'BazaarLink' }) : t('acct.badge.notConnected'); blBadge.className = 'acct-badge ' + (blOk ? 'ok' : 'none'); }
  $('#blDisconnectBtn').hidden = !blOk; $('#blUseBtn').hidden = !blOk;
  const bk = $('#blKey'); if (bk && blOk) bk.placeholder = 'sk-bl-········ (saved — re-type to replace)';
  renderAccountActivity();
}
// single login button toggles the provider menu
const signInToggle = $('#signInToggle');
if (signInToggle) signInToggle.addEventListener('click', () => {
  const menu = $('#accountMenu'); const open = !menu.classList.contains('open');
  menu.classList.toggle('open', open); signInToggle.setAttribute('aria-expanded', String(open));
});
let gisLoading = null;
function loadGis() {
  if (window.google && window.google.accounts && window.google.accounts.oauth2) return Promise.resolve();
  if (!gisLoading) gisLoading = new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
    s.onload = res; s.onerror = () => rej(new Error('accounts.google.com is blocked or unreachable — allow network for this page and retry.'));
    document.head.appendChild(s);
  });
  return gisLoading;
}
async function connectGoogle() {
  const cid = ($('#googleClientId').value || '').trim();
  if (!cid) { log('warn', t('acct.needClientId')); $('#googleClientId').focus(); return; }
  accCfg.clientId = cid; saveAcc();
  log('sys', '→ Loading Google Identity Services…');
  try { await loadGis(); } catch (e) { accLog('google', 'fail', e.message); log('err', '✖ ' + e.message); return; }
  window.__gisError = null;
  try {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: cid,
      scope: 'openid email profile https://www.googleapis.com/auth/generative-language',
      callback: async (resp) => {
        if (resp && resp.error) { accLog('google', 'fail', resp.error + (resp.error_description ? ' — ' + resp.error_description : '')); renderAccounts(); log('err', '✖ Google sign-in error: ' + resp.error); return; }
        const token = resp.access_token, exp = Date.now() + Math.max(60, Number(resp.expires_in || 3600) - 60) * 1000;
        E.llm.config.googleToken = token; E.llm.config.googleTokenExp = exp;
        try {
          const r = await tFetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: 'Bearer ' + token } }, 8000);
          const u = await r.json();
          E.llm.config.googleEmail = u.email || ''; accCfg.google = { name: u.name || '', email: u.email || '', picture: u.picture || '', at: Date.now() };
        } catch (e) { accCfg.google = { name: '', email: '', picture: '', at: Date.now() }; }
        E.llm.save(); saveAcc();
        accLog('google', 'connect', E.llm.config.googleEmail || 'Google account');
        log('ok', `✅ Google connected${E.llm.config.googleEmail ? ' as ' + E.llm.config.googleEmail : ''} — Gemini (${E.llm.config.geminiModel}) answers via your account. Type "llm gemini".`);
        toast(t('acct.googleOk')); renderAccounts(); renderEnginePanel(); renderModules();
      },
      error_callback: (e) => { accLog('google', 'fail', (e && (e.type || e.message)) || 'popup closed or blocked'); renderAccounts(); }
    });
    client.requestAccessToken({ prompt: 'consent' });
  } catch (e) { accLog('google', 'fail', e.message || String(e)); log('err', '✖ Google sign-in failed: ' + (e.message || e)); }
}
$('#googleConnectBtn').addEventListener('click', connectGoogle);
$('#googleDisconnectBtn').addEventListener('click', () => {
  E.llm.config.googleToken = ''; E.llm.config.googleTokenExp = 0; E.llm.config.googleEmail = ''; E.llm.save();
  if (E.llm.config.backend === 'gemini') { E.llm.config.backend = 'auto'; E.llm.save(); }
  accLog('google', 'disconnect', accCfg.google && accCfg.google.email ? accCfg.google.email : '');
  toast(t('acct.googleDisconnectToast')); renderAccounts(); renderEnginePanel(); renderModules();
});
$('#googleUseBtn').addEventListener('click', () => { E.llm.config.backend = 'gemini'; E.llm.save(); renderEnginePanel(); renderModules(); toast(t('acct.useBackendToast', { name: 'Gemini' })); });
async function connectXai() {
  const key = ($('#xaiKey').value || '').trim();
  if (!key) { log('warn', t('acct.needKey')); $('#xaiKey').focus(); return; }
  const model = (E.llm.config.xaiModel || 'grok-4').trim();
  try {
    const r = await tFetch('https://api.x.ai/v1/models', { headers: { Authorization: 'Bearer ' + key } }, 10000);
    if (r.status === 401) { accLog('xai', 'fail', 'key rejected (401)'); log('err', '✖ xAI key rejected (401) — check console.x.ai'); return; }
    if (!r.ok) { accLog('xai', 'fail', 'HTTP ' + r.status); log('err', '✖ api.x.ai HTTP ' + r.status); return; }
  } catch (e) { accLog('xai', 'fail', 'unreachable'); log('err', '✖ Could not reach api.x.ai — network needed.'); return; }
  E.llm.config.xaiKey = key; E.llm.config.xaiModel = model; E.llm.save();
  $('#xaiKey').value = '';
  accLog('xai', 'connect', 'Grok · ' + model);
  log('ok', `✅ Grok connected — model ${model}. Type "llm xai" or pick the backend in the Real Engine panel.`);
  toast(t('acct.xaiOk')); renderAccounts(); renderEnginePanel(); renderModules();
}
$('#xaiConnectBtn').addEventListener('click', connectXai);
$('#xaiDisconnectBtn').addEventListener('click', () => {
  E.llm.config.xaiKey = ''; E.llm.save();
  if (E.llm.config.backend === 'xai') { E.llm.config.backend = 'auto'; E.llm.save(); }
  accLog('xai', 'disconnect', '');
  toast(t('acct.xaiDisconnectToast')); renderAccounts(); renderEnginePanel(); renderModules();
});
$('#xaiUseBtn').addEventListener('click', () => { E.llm.config.backend = 'xai'; E.llm.save(); renderEnginePanel(); renderModules(); toast(t('acct.useBackendToast', { name: 'Grok' })); });
async function connectBazaarlink() {
  const key = ($('#blKey').value || '').trim();
  if (!key) { log('warn', t('acct.needBlKey')); $('#blKey').focus(); return; }
  if (!/^sk-bl-/.test(key)) { log('warn', t('acct.needBlKey') + ' (starts with sk-bl-)'); $('#blKey').focus(); return; }
  try {
    const r = await tFetch('https://api.bazaarlink.ai/v1/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: JSON.stringify({ model: 'auto:free', max_tokens: 1, messages: [{ role: 'user', content: 'ping' }] }) }, 15000);
    if (r.status === 401) { accLog('bazaarlink', 'fail', 'key rejected (401)'); log('err', '✖ BazaarLink key rejected (401) — check bazaarlink.ai/keys'); return; }
    if (!r.ok) { accLog('bazaarlink', 'fail', 'HTTP ' + r.status); log('err', '✖ api.bazaarlink.ai HTTP ' + r.status); return; }
  } catch (e) { accLog('bazaarlink', 'fail', 'unreachable'); log('err', '✖ Could not reach api.bazaarlink.ai — network needed.'); return; }
  E.llm.config.blKey = key; E.llm.save();
  $('#blKey').value = '';
  accLog('bazaarlink', 'connect', 'BazaarLink · ' + (E.llm.config.blModel || 'qwen/qwen3.7-flash:free'));
  log('ok', `✅ BazaarLink connected — model ${E.llm.config.blModel || 'qwen/qwen3.7-flash:free'}. Type "llm bazaarlink" or pick the backend in the Real Engine panel.`);
  toast(t('acct.blOk')); renderAccounts(); renderEnginePanel(); renderModules();
}
$('#blConnectBtn').addEventListener('click', connectBazaarlink);
$('#blDisconnectBtn').addEventListener('click', () => {
  E.llm.config.blKey = ''; E.llm.save();
  if (E.llm.config.backend === 'bazaarlink') { E.llm.config.backend = 'auto'; E.llm.save(); }
  accLog('bazaarlink', 'disconnect', '');
  toast(t('acct.blDisconnectToast')); renderAccounts(); renderEnginePanel(); renderModules();
});
$('#blUseBtn').addEventListener('click', () => { E.llm.config.backend = 'bazaarlink'; E.llm.save(); renderEnginePanel(); renderModules(); toast(t('acct.useBackendToast', { name: 'BazaarLink' })); });
const clearAccountLog = $('#clearAccountLog');
if (clearAccountLog) clearAccountLog.addEventListener('click', () => { accCfg.log = []; saveAcc(); renderAccountActivity(); });

/* ---------- language switching ---------- */
function applyStaticLang() {
  document.documentElement.lang = LANG === 'bn' ? 'bn' : 'en';
  document.title = t('meta.title');
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.getAttribute('data-i18n')); });
  document.querySelectorAll('[data-i18n-html]').forEach(el => { el.innerHTML = t(el.getAttribute('data-i18n-html')); });
  document.querySelectorAll('[data-i18n-ph]').forEach(el => { el.placeholder = t(el.getAttribute('data-i18n-ph')); });
  document.querySelectorAll('#langToggle button').forEach(b => b.classList.toggle('on', b.dataset.lang === LANG));
}
function setLang(l) {
  if (l !== 'en' && l !== 'bn') return;
  LANG = l;
  try { store.setItem(LANG_KEY, l); } catch (e) {}
  applyStaticLang();
  buildMetrics(); buildTimeline(); buildActions(); buildModesBox();
  render(); renderEnginePanel(); renderIntel(); renderSkillReport(S.lastSkillReport || null); renderEvo(); ghPaintStatus(); renderAccounts();
  toast(t('toast.langSaved'));
}
const langToggleEl = $('#langToggle');
if (langToggleEl) langToggleEl.addEventListener('click', e => { const b = e.target.closest('button[data-lang]'); if (b) setLang(b.dataset.lang); });

$('#resetSim').onclick = () => { backupState('resetSim'); const modes = S.modes, mem = S.memory, autos = S.auto; S = defaults(); S.modes = modes; S.memory = mem; S.auto = autos; term.innerHTML = ''; chat.innerHTML = ''; boot(); render(); save(); toast(t('toast.simReset')); };

/* ---------- rendering ---------- */
const metricDefs = () => [
  { k: 'load', label: (bnT().METRICS || {}).load || 'Cognitive Load', inv: true }, { k: 'know', label: (bnT().METRICS || {}).know || 'Knowledge Base' },
  { k: 'auto', label: (bnT().METRICS || {}).auto || 'Autonomy Level' }, { k: 'quality', label: (bnT().METRICS || {}).quality || 'Code Quality' }
];
const mBox = $('#metrics');
function buildMetrics() {
  mBox.innerHTML = '';
  metricDefs().forEach(d => mBox.insertAdjacentHTML('beforeend', `<div class="m" data-k="${d.k}"><div class="mt"><span>${d.label}</span><b></b></div><div class="bar"><div class="fill"></div></div></div>`));
}
buildMetrics();
const level = (d, v) => d.inv ? (v < 55 ? 'good' : v < 80 ? 'warn' : 'bad') : (v < 35 ? 'bad' : v < 65 ? 'warn' : 'good');
function renderMetrics() {
  // ease displayed sim metrics toward values derived from REAL engine state
  S.m.load += (engineLoadTarget() - S.m.load) * 0.3;
  S.m.know += (engineKnow() - S.m.know) * 0.25;
  S.m.auto += (engineAuto() - S.m.auto) * 0.25;
  S.m.quality += (engineQuality() - S.m.quality) * 0.25;
  metricDefs().forEach(d => {
    const el = mBox.querySelector(`[data-k=${d.k}]`), v = clamp(S.m[d.k]);
    el.querySelector('b').textContent = v.toFixed(0) + '%';
    const f = el.querySelector('.fill'); f.style.width = v + '%'; f.className = 'fill ' + level(d, v);
  });
}
const tl = $('#timeline');
function buildTimeline() {
  tl.innerHTML = '';
  localizedStages().forEach((s, i) => tl.insertAdjacentHTML('beforeend', `<div class="stage" data-i="${i}"><div class="n">${i + 1}</div><h3>${s.n}</h3><div class="bar"><div class="fill"></div></div><span class="sp"></span></div>`));
}
buildTimeline();
function renderEvo() {
  const cur = S.evo.stage;
  tl.querySelectorAll('.stage').forEach((el, i) => {
    const state = i < cur ? 'done' : i === cur ? 'current' : 'locked';
    el.className = 'stage ' + state;
    const p = i < cur ? 100 : i === cur ? S.evo.prog : 0;
    el.querySelector('.fill').style.width = p + '%';
    el.querySelector('.n').textContent = state === 'done' ? '✓' : i + 1;
    el.querySelector('.sp').textContent = state === 'done' ? t('evo.stateDone') : state === 'current' ? (S.finished ? t('evo.stateDone') : p.toFixed(1) + '% · ' + t('evo.stateCurrent')) : t('evo.stateLocked');
  });
  const LSTS = localizedStages();
  $('#evoName').textContent = t('evo.stageLine', { s: cur + 1, name: LSTS[cur].n });
  $('#evoPct').textContent = S.evo.prog.toFixed(1) + '%';
  const eb = $('#evoBar'); eb.style.width = S.evo.prog + '%'; eb.classList.add('evo');
  $('#goals').innerHTML = LSTS[cur].goals.map((g, i) => `<li class="${S.evo.prog >= [25, 60, 90][i] || S.finished ? 'met' : ''}">${g} <span class="hint">(${[25, 60, 90][i]}%)</span></li>`).join('');
  $('#agiBanner').classList.toggle('hidden', !S.finished);
  const gated = cur === 3 && !on('agi') && S.evo.prog >= 99;
  $('#evoRate').textContent = S.finished ? t('evo.complete') : gated ? t('evo.gated') : t('evo.auto', { n: (0.3 * evoMultiplier()).toFixed(2) });
}
function renderModules() {
  const st = S.evo.stage;
  const MN = (bnT().MODULES || []);
  const mods = [
    [MN[0] || 'Natural Language Processor', 'on'], [MN[1] || 'Command Parser', 'on'],
    [MN[2] || 'BM25 Retrieval Index', 'on'], [MN[3] || 'Extractive QA', 'on'],
    [LANG === 'bn' ? `LLM ব্যাকএন্ড (${E.llm.config.backend})` : 'LLM Backend (' + E.llm.config.backend + ')', E.llm.config.backend === 'none' ? 'off' : 'on'],
    [MN[5] || 'GitHub Skill Engine', on('llm') ? 'on' : 'off'],
    [MN[6] || 'GitHub Intel (12 sources)', on('llm') ? 'on' : 'off'],
    [MN[7] || 'Live GitHub Learner', on('agi') ? (S.auto ? 'on' : 'idle') : 'off'],
    [MN[8] || 'Self-Programming Engine', on('self') ? 'idle' : 'off'],
    [MN[9] || 'Code Inspector', on('dev') ? 'on' : 'off'],
    [MN[10] || 'Predictive Model', st >= 3 ? 'on' : 'off'],
    [MN[11] || 'AGI Core', 'off']
  ];
  $('#modules').innerHTML = mods.map(([n, s]) => `<li class="${s}"><span class="dot"></span>${n}<span class="st">${s === 'on' ? t('mods.stateOn') : s === 'idle' ? t('mods.stateIdle') : t('mods.stateOff')}</span></li>`).join('');
}
const hl = s => s.replace(/"([^"]+)":/g, '<span class="k">"$1"</span>:').replace(/: "([^"]*)"/g, ': <span class="s">"$1"</span>').replace(/: (-?[\d.]+|true|false)/g, ': <span class="n">$1</span>');
function renderInspector() {
  $('#codeView').innerHTML = `<span class="c">// behavior.js — live config, v${S.version}</span>\n<span class="k">const</span> behavior = ` + hl(JSON.stringify(S.behavior, null, 2));
  $('#history').innerHTML = S.history.length ? S.history.slice().reverse().map(h => `<li><b>v${h.v}</b> ← ${h.change || h.note}</li>`).join('') : '<li>No snapshots yet — try “Self-modify”.</li>';
}
function renderLearner() {
  const total = S.memory.reduce((a, r) => a + r.reads, 0), cs = new Set(S.memory.flatMap(r => r.concepts));
  $('#memCount').textContent = S.memory.length; $('#conceptCount').textContent = cs.size; $('#readCount').textContent = total;
  $('#memList').innerHTML = S.memory.length ? S.memory.slice().reverse().map(r => `<li><span class="src">${esc(r.source || 'github')}${r.reads > 1 ? ' · ' + r.reads + '×' : ''}${r.stars ? ' · ★' + Number(r.stars).toLocaleString() : ''}</span><span class="nm"><a href="${/^https?:/.test(r.url || '') ? esc(r.url) : '#'}" target="_blank" rel="noopener">${esc(r.name)}</a></span> <span class="hint">${esc(r.lang)}</span><div class="hint">${esc(r.summary)}</div>${r.concepts.map(c => `<span class="tag">${esc(c)}</span>`).join('')}</li>`).join('') : '<li class="empty">Nothing learned yet — press “Learn one repo” (live GitHub fetch).</li>';
  $('#autoLearn').checked = S.auto;
  const bh = $('#backupHint'); if (bh) { const ts = lastBackupTs(); bh.textContent = ts ? t('backup.last', { ts: new Date(ts).toLocaleString() }) : t('backup.noneYet'); }
}
function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function renderModes() {
  const lm = localizedModes();
  const act = Object.keys(S.modes).filter(on);
  modesBox.querySelectorAll('.mode').forEach(b => b.classList.toggle('on', on(b.dataset.k)));
  const colors = { dev: '#3ddc97', llm: '#4cc9f0', self: '#c77dff', agi: '#ffb703' };
  const root = document.documentElement.style;
  if (!act.length) { root.setProperty('--accent', '#6c8cff'); root.setProperty('--grad', 'linear-gradient(90deg,#6c8cff,#6c8cff)'); }
  else {
    const cs = act.map(k => colors[k]);
    root.setProperty('--accent', act.length === 1 ? cs[0] : colors[act.includes('agi') ? 'agi' : act.includes('self') ? 'self' : 'llm']);
    root.setProperty('--grad', `linear-gradient(90deg,${cs.length === 1 ? cs[0] + ',' + cs[0] : cs.join(',')})`);
  }
  $('#badges').innerHTML = act.length === 4 ? '<span class="badge omni">⚡ OMNI MODE · ALL ENABLED</span>' : '';
  $('#badges').innerHTML += act.map(k => `<span class="badge ${k}">${MODES[k].icon} ${String(lm[k].name).toUpperCase()}</span>`).join('') || '<span class="badge none">BASIC MODE</span>';
  document.body.className = act.map(k => 'mode-' + k).join(' ');
  document.querySelectorAll('.lockable').forEach(c => c.classList.toggle('locked', !on(c.dataset.needs)));
  actBox.querySelectorAll('.act').forEach(b => {
    const a = ACTIONS[b.dataset.k], lk = !on(a.need);
    b.classList.toggle('locked', lk); b.querySelector('.lk').textContent = lk ? '🔒' : '';
    b.disabled = busy && !b.classList.contains('running');
  });
  $('#verTag').textContent = 'v' + S.version;
}
function renderAchievements() {
  const box = $('#achievements'); if (!box) return;
  const LACH = localizedAch();
  const earned = LACH.filter(a => hasAch(a.id)).length;
  $('#achieveCount').textContent = t('achieve.count', { n: earned, total: LACH.length });
  box.innerHTML = LACH.map(a => {
    const got = hasAch(a.id);
    return `<div class="ach ${got ? 'got' : ''}" title="${esc(a.reward)}"><span class="ai">${got ? a.icon : '🔒'}</span><span class="an">${esc(a.name)}</span><span class="ad">${esc(a.desc)}</span>${a.perk ? '<span class="perk">perk</span>' : ''}</div>`;
  }).join('');
}
function render() { renderMetrics(); renderEvo(); renderModules(); renderInspector(); renderLearner(); renderModes(); renderAchievements(); }

/* ---------- real engine panel wiring ---------- */
const FREE_PRESETS = {
  groq:       { base: 'https://api.groq.com/openai/v1',                    model: 'openai/gpt-oss-120b' },
  openrouter: { base: 'https://openrouter.ai/api/v1',                      model: 'meta-llama/llama-3.3-70b-instruct:free' },
  cerebras:   { base: 'https://api.cerebras.ai/v1',                        model: 'gpt-oss-120b' },
  aistudio:   { base: 'https://generativelanguage.googleapis.com/v1beta/openai/', model: 'gemini-3.5-flash' },
  nim:        { base: 'https://integrate.api.nvidia.com/v1',               model: 'meta/llama-3.3-70b-instruct' },
  zai:        { base: 'https://api.z.ai/api/paas/v4',                      model: 'glm-4.7-flash' }
};
const freePresetEl = $('#freePreset');
if (freePresetEl) freePresetEl.addEventListener('change', e => {
  const p = FREE_PRESETS[e.target.value]; if (!p) return;
  E.llm.config.openaiBase = p.base; E.llm.config.openaiModel = p.model; E.llm.save();
  E.llm.config.backend = 'openai'; E.llm.save();
  renderEnginePanel(); toast(t('toast.preset', { name: e.target.value }));
});
function renderEnginePanel() {
  document.querySelectorAll('#backendPicker input[name=backend]').forEach(r => { r.checked = (r.value === E.llm.config.backend); });
  $('#ollamaBase').value = E.llm.config.ollamaBase;
  $('#ollamaModel').value = E.llm.config.ollamaModel;
  $('#openaiBase').value = E.llm.config.openaiBase;
  $('#openaiModel').value = E.llm.config.openaiModel;
  $('#openaiKey').value = E.llm.config.openaiKey;
  $('#lmstudioModel').value = E.llm.config.lmstudioModel;
  $('#githubModel').value = E.llm.config.githubModel;
  if ($('#geminiModel')) $('#geminiModel').value = E.llm.config.geminiModel || 'gemini-3.5-flash';
  if ($('#xaiModel')) $('#xaiModel').value = E.llm.config.xaiModel || 'grok-4';
  if ($('#blModel')) $('#blModel').value = E.llm.config.blModel || 'qwen/qwen3.7-flash:free';
  if (freePresetEl) freePresetEl.value = '';
  document.querySelectorAll('.ef-group[data-for]').forEach(g => { const f = g.dataset.for; if (f === 'supabase') { g.classList.remove('dim'); return; } g.classList.toggle('dim', E.llm.config.backend !== 'auto' && E.llm.config.backend !== f); });
  E.llm.probe().then(probe => {
    $('#engineStatusLine').textContent = probe.map(p => `${p.id}: ${p.state}`).join(' · ');
  }).catch(() => { $('#engineStatusLine').textContent = 'status check failed'; });
}
$('#backendPicker').addEventListener('change', e => { E.llm.config.backend = e.target.value; E.llm.save(); renderModules(); renderEnginePanel(); toast(t('toast.backend', { name: e.target.value })); });
[['#ollamaBase', 'ollamaBase'], ['#ollamaModel', 'ollamaModel'], ['#lmstudioModel', 'lmstudioModel'], ['#githubModel', 'githubModel'], ['#openaiBase', 'openaiBase'], ['#openaiModel', 'openaiModel'], ['#openaiKey', 'openaiKey'], ['#geminiModel', 'geminiModel'], ['#xaiModel', 'xaiModel'], ['#blModel', 'blModel']].forEach(([sel, key]) => {
  $(sel).addEventListener('change', e => { E.llm.config[key] = e.target.value.trim(); E.llm.save(); renderEnginePanel(); });
});
$('#btnTestLLM').onclick = async () => {
  $('#engineStatusLine').textContent = 'probing all backends…';
  const probe = await E.llm.probe();
  const ready = probe.find(p => p.state === 'ready');
  if (ready) {
    try { const r = await E.llm.complete('Reply with exactly: COG-AI online.', 'You are a terse connectivity probe.'); $('#engineStatusLine').textContent = `✔ ${r.via} → “${r.text.slice(0, 80)}”`; toast(t('toast.llmOk')); return; } catch (e) { /* fall through to checklist */ }
  }
  const summary = probe.map(p => `${p.id}: ${p.state}`).join(' · ');
  $('#engineStatusLine').textContent = summary;
  toast(t('toast.llmNone'));
  log('sys', 'Backend probe — ' + summary);
  for (const p of probe) if (p.state !== 'ready') log('warn', `  → ${p.id}: ${p.hint}`);
};

/* ---------- boot ---------- */
function boot() {
  const e = E.stats();
  if (!storeOK) {
    log('warn', t('boot.noStorage'));
    const sw = $('#storageWarn');
    if (sw) {
      sw.hidden = false;
      $('#storageWarnBackup').onclick = () => { backupState('manual'); downloadBackup(); log('ok', '💾 Backup downloaded — ♻ Restore file… brings memories back next time.'); };
      $('#storageWarnDismiss').onclick = () => { sw.hidden = true; };
    }
    restoreFromServer();   // async — upgrades the banner to the green "auto-saved" state when a snapshot exists
  }
  backupState('boot');   // one auto-backup per page load — memories survive crashes & upgrades
  log('sys', t('boot.line1', { v: S.version, n: e.totalDocs, backend: E.llm.config.backend }));
  log('sys', t('boot.line2'));
  log('agi', t('boot.line3'));
  chatMsg('bot', style(t('boot.greet', { greet: S.behavior.greeting, n: e.totalDocs })));
  E.llm.probe().then(p => {
    const ready = p.filter(x => x.state === 'ready').map(x => x.id);
    if (ready.length) log('ok', t('boot.ready', { list: ready.join(', ') }));
    else { log('warn', t('boot.noneReady')); }
  }).catch(() => {});
}

/* ---------- background loops ---------- */
setInterval(() => { if (document.hidden) return; addEvo(0.3 * evoMultiplier()); renderEvo(); renderModules(); }, 1000);
setInterval(() => { if (document.hidden) return; renderMetrics(); }, 1500);
/* synchronized auto-sync — every 60s: REAL GitHub learn (if enabled) + SIM meter advances (cosmetic) */
const AUTO_SYNC_ROTATION = ['update', 'expand', 'diag', 'optim', 'skill', 'heal'];
let autoSyncCursor = 0;
setInterval(() => {
  if (document.hidden) return;
  if (S.auto && on('agi') && !learning) learnOne(false);   // REAL work: fetch + index a star-ranked repo
  if (on('self') || on('agi')) {
    const k = AUTO_SYNC_ROTATION[autoSyncCursor % AUTO_SYNC_ROTATION.length]; autoSyncCursor++;
    const a = ACTIONS[k];
    const fx = {}; for (const key in a.fx) fx[key] = Math.max(1, Math.round(a.fx[key] * 0.35));
    bump(fx); addEvo(a.evo * 0.25);
    log('agi', `🔄 auto-sync · SIM advanced → ${a.title.replace(/^\S+\s/, '')} (+${(a.evo * 0.25).toFixed(1)} evolution, cosmetic — the real operation still runs on click)`);
    render(); save();
  }
}, 60000);
setInterval(() => {
  if (on('self') && on('agi') && !busy && !document.hidden) {
    const c = selfModify(true); addEvo(1); bump({ auto: 1 });
    log('self', `🧬 [autonomous] behavior self-tuned → ${c}`); render(); save();
  }
}, 40000);
setInterval(save, 10000);

/* ---------- view tabs (Playground / Settings) ---------- */
const VIEW_KEY = 'cog-view-v1';
function setView(v) {
  const pg = v !== 'settings';
  $('#viewPlayground').classList.toggle('view-hidden', !pg);
  $('#viewSettings').classList.toggle('view-hidden', pg);
  $('#viewTabs').querySelectorAll('.viewtab').forEach(b => { const active = (b.dataset.view === 'settings') !== pg; b.classList.toggle('on', active); b.setAttribute('aria-selected', active ? 'true' : 'false'); });
  try { store.setItem(VIEW_KEY, pg ? 'playground' : 'settings'); } catch (e) {}
}
$('#viewTabs').querySelectorAll('.viewtab').forEach(b => b.addEventListener('click', () => setView(b.dataset.view)));
setView((() => { try { return store.getItem(VIEW_KEY) || 'playground'; } catch (e) { return 'playground'; } })());

applyStaticLang(); boot(); render(); renderEnginePanel(); renderSkillReport(S.lastSkillReport || null); renderIntel(); renderAccounts(); save();
/* ================= MATH ENGINE + GENERAL KNOWLEDGE MODULES ================= */
const MATH = window.COG_MATH || null;
const CONST_NAMES = new Set(['pi', 'e', 'tau', 'phi', 'inf']);

/* ---------- shared helpers ---------- */
const num = v => {
  if (typeof v !== 'number') return String(v);
  if (!isFinite(v)) return String(v);
  const a = Math.abs(v);
  if (a !== 0 && (a >= 1e13 || a < 1e-9)) return v.toExponential(6);
  return String(+v.toPrecision(12));
};
function astVarNames(ast) {
  const out = new Set();
  const walk = n => {
    if (!n) return;
    if (n.t === 'var') { if (!CONST_NAMES.has(n.name)) out.add(n.name); return; }
    if (n.t === 'un') return walk(n.a);
    if (n.t === 'bin') { walk(n.l); walk(n.r); return; }
    if (n.t === 'call') return n.args.forEach(walk);
  };
  walk(ast);
  return [...out];
}
function pickVar(expr) {
  if (!MATH) return 'x';
  const vars = astVarNames(MATH.parse(String(expr)));
  if (vars.length === 1) return vars[0];
  if (vars.includes('x') || !vars.length) return 'x';
  return vars[0];
}
function splitJsonArrays(src) {
  const arrays = []; let depth = 0, start = -1;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === '[') { if (depth === 0) start = i; depth++; }
    else if (ch === ']') { depth--; if (depth === 0 && start >= 0) { arrays.push(src.slice(start, i + 1)); start = -1; } }
  }
  return arrays;
}
const intList = s => (String(s).match(/-?\d+/g) || []).map(BigInt);
const matrixLines = m => { const l = m.map(row => '  [' + row.map(num).join(', ') + ']'); return ['matrix (' + m.length + '×' + m[0].length + '):', ...l]; };
const fmtStats = s => [
  `n = ${s.n} · sum = ${num(s.sum)} · min = ${num(s.min)} · max = ${num(s.max)} · range = ${num(s.range)}`,
  `mean = ${num(s.mean)} · median = ${num(s.median)}${s.modes.length ? ' · mode = ' + s.modes.map(num).join(', ') : ' · mode = none (all unique)'}`,
  `population σ = ${num(s.stdPop)} (var ${num(s.varPop)}) · sample s = ${num(s.stdSample)} (var ${num(s.varSample)})`,
  `Q1 = ${num(s.q1)} · Q3 = ${num(s.q3)} · IQR = ${num(s.iqr)}`
];
const MATH_CHEATSHEET = [
  'Math Engine — commands (or just type expressions):',
  '  2+2·sin(pi/4)        arithmetic, ^ power, ! factorial, % modulo, implicit ×, x = 3 to assign',
  '  diff x^3+2x          symbolic derivative d/dx (add “@ 4” for value at 4)',
  '  int sin(x) 0 pi      numeric definite integral (Simpson, n=1000)',
  '  taylor e^x 0 5       Taylor series at 0, up to degree 5',
  '  solve x^2-5x+6       real roots (exact for quadratics) — or with “;” for systems: solve 2x+y=3; x-y=1',
  '  factor 2520          prime factorization (bigint-exact)',
  '  prime 997            Miller-Rabin primality (probable prime)',
  '  gcd · lcm · modpow a b m · modinv a m · ncr n k · npr n k · fact 20',
  '  stats 2,4,4,5,9      mean/median/mode/σ/Q1/Q3 (population & sample)',
  '  det · inv · trace · trans · mul · rank    matrices as JSON, e.g. det [[1,2],[3,4]]',
];

function mathRun(raw) {
  if (!MATH) return { ok: false, lines: ['✖ Math engine failed to load (math_engine.js missing).'] };
  const s = String(raw || '').trim();
  if (!s) return { ok: false, lines: ['Type an expression or a command — help math'] };
  const lower = s.toLowerCase();
  const parts = s.split(/\s+/);
  const cmd = parts[0].toLowerCase();
  const rest = s.slice(parts[0].length).trim();
  try {
    if (/^help\b/.test(lower)) return { ok: true, lines: MATH_CHEATSHEET };

    if (cmd === 'diff' || cmd === 'd' || cmd === 'derivative') {
      let expr = rest, x0 = null;
      const at = rest.split('@');
      if (at.length === 2) { expr = at[0].trim(); x0 = MATH.evaluate(at[1]).value; }
      const v = pickVar(expr);
      const r = x0 === null ? MATH.differentiate(expr, v) : MATH.derivativeAt(expr, v, x0);
      const lines = [`d/d${v} ${expr} = ${r.infix}`];
      if (x0 !== null) lines.push(`at ${v} = ${num(x0)} → ${num(r.value)}`);
      return { ok: true, lines };
    }
    if (cmd === 'int' || cmd === 'integral') {
      const m = rest.match(/^(.*)\s+(\([^()]*\)|[^\s]+)\s+(\([^()]*\)|[^\s]+)$/);
      if (!m) throw new Error('Usage: int <expr> <a> <b> — e.g. int sin(x) 0 pi');
      const v = pickVar(m[1]);
      const a = MATH.evaluate(m[2]).value, b = MATH.evaluate(m[3]).value;
      const r = MATH.definiteIntegral(m[1], v, a, b);
      return { ok: true, lines: [`∫[${num(a)} → ${num(b)}] ${m[1]} d${v} ≈ ${num(r.value)}`, `(${r.method} — numeric, not a symbolic antiderivative)`] };
    }
    if (cmd === 'taylor' || cmd === 'series') {
      const m = rest.match(/^(.*)\s+([^\s]+)\s+(\d{1,2})$/);
      if (!m) throw new Error('Usage: taylor <expr> <a> <n> — e.g. taylor e^x 0 5');
      const v = pickVar(m[1]);
      const a = MATH.evaluate(m[2]).value, n = Math.min(12, parseInt(m[3], 10));
      const r = MATH.taylor(m[1], v, a, n);
      return { ok: true, lines: [`Taylor series of ${m[1]} at ${v} = ${num(a)} (degree ${n}):`, `≈ ${r.infix}`, `coefficients: ${r.terms.map(num).join(', ')}`, `(${r.method})`] };
    }
    if (cmd === 'solve') {
      if (rest.includes(';')) {
        const r = MATH.solveSystem(rest);
        const lines = ['Solution (residual ' + r.residual.toExponential(2) + '):'];
        r.vars.forEach(v => lines.push(`  ${v} = ${num(r.values[v])}`));
        return { ok: true, lines };
      }
      const r = MATH.solveEquation(rest);
      const lines = [];
      if (r.note && r.roots.length <= 12) lines.push('note: ' + r.note);
      if (r.roots.length) lines.push(`real root(s): ${r.roots.map(num).join(', ')}`);
      if (r.complex) lines.push(`complex pair: ${num(r.complex[0].re)} ± ${num(Math.abs(r.complex[0].im))}i`);
      if (r.note && !r.roots.length && !r.complex) lines.push('note: ' + r.note);
      return { ok: true, lines };
    }
    if (cmd === 'factor' || cmd === 'factorize') {
      const r = MATH.factorize(BigInt((rest.match(/-?\d+/) || ['0'])[0]));
      if (r.one) return { ok: true, lines: ['1 has no prime factors'] };
      if (r.zero) return { ok: true, lines: ['0 is divisible by every integer'] };
      const lines = [`${rest} = ${r.factors.map(f => f.exp > 1 ? f.factor + '^' + f.exp : f.factor).join(' × ')}`];
      if (r.unfactored) lines.push(`unfactored composite remainder: ${r.unfactored} (reported honestly — not broken into invented factors)`);
      return { ok: true, lines };
    }
    if (cmd === 'prime' || cmd === 'isprime') {
      const n = BigInt((rest.match(/\d+/) || ['0'])[0]);
      return { ok: true, lines: [`${n} is ${MATH.isPrime(n) ? 'PRIME (Miller-Rabin probable prime)' : 'COMPOSITE'}`] };
    }
    if (cmd === 'gcd') { const [a, b] = intList(rest); if (a === undefined || b === undefined) throw new Error('Usage: gcd <a> <b>'); return { ok: true, lines: [`gcd(${a}, ${b}) = ${MATH.gcdBig(a, b)}`] }; }
    if (cmd === 'lcm') { const [a, b] = intList(rest); if (a === undefined || b === undefined) throw new Error('Usage: lcm <a> <b>'); return { ok: true, lines: [`lcm(${a}, ${b}) = ${MATH.lcmBig(a, b)}`] }; }
    if (cmd === 'modpow') { const [a, b, m] = intList(rest); if (a === undefined || b === undefined || m === undefined) throw new Error('Usage: modpow <base> <exp> <mod>'); return { ok: true, lines: [`${a}^${b} mod ${m} = ${MATH.modPow(a, b, m)}`] }; }
    if (cmd === 'modinv') { const [a, m] = intList(rest); if (a === undefined || m === undefined) throw new Error('Usage: modinv <a> <m>'); return { ok: true, lines: [`${a}⁻¹ mod ${m} = ${MATH.modInv(a, m)}`] }; }
    if (cmd === 'ncr') { const [n, k] = intList(rest).map(Number); if (n === undefined || k === undefined) throw new Error('Usage: ncr <n> <k>'); return { ok: true, lines: [`C(${n}, ${k}) = ${MATH.binomial(n, k)}`] }; }
    if (cmd === 'npr') { const [n, k] = intList(rest).map(Number); if (n === undefined || k === undefined) throw new Error('Usage: npr <n> <k>'); let r = 1n; for (let i = 0; i < k; i++) r *= BigInt(n - i); return { ok: true, lines: [`P(${n}, ${k}) = ${r}`] }; }
    if (cmd === 'fact' || cmd === 'fac' || cmd === 'factorial') { const n = parseInt(rest, 10); if (!Number.isFinite(n)) throw new Error('Usage: fact <n>'); return { ok: true, lines: [`${n}! = ${MATH.factorial(n)}`] }; }
    if (cmd === 'stats') return { ok: true, lines: fmtStats(MATH.stats(rest)) };
    if (cmd === 'det') return { ok: true, lines: [`det = ${num(MATH.det(MATH.parseMatrix(rest)))}`] };
    if (cmd === 'rank') return { ok: true, lines: [`rank = ${MATH.rank(MATH.parseMatrix(rest))}`] };
    if (cmd === 'trace') return { ok: true, lines: [`trace = ${num(MATH.trace(MATH.parseMatrix(rest)))}`] };
    if (cmd === 'trans' || cmd === 'transpose') return { ok: true, lines: matrixLines(MATH.transpose(MATH.parseMatrix(rest))) };
    if (cmd === 'inv' || cmd === 'inverse') return { ok: true, lines: matrixLines(MATH.inverse(MATH.parseMatrix(rest))) };
    if (cmd === 'mul') { const arrs = splitJsonArrays(rest); if (arrs.length !== 2) throw new Error('Usage: mul [[1,2],[3,4]] [[5,6],[7,8]]'); return { ok: true, lines: matrixLines(MATH.multiply(MATH.parseMatrix(arrs[0]), MATH.parseMatrix(arrs[1]))) }; }

    // default: expression or assignment (x = 5)
    const r = MATH.evaluate(s, mathEnvState);
    if (r.assigned) return { ok: true, lines: [`${r.assigned} = ${num(r.value)}`] };
    mathEnvState.ans = r.value;
    return { ok: true, lines: [`= ${typeof r.value === 'number' ? num(r.value) : r.value}`] };
  } catch (e) {
    return { ok: false, lines: ['✖ ' + (e && e.message || e)] };
  }
}
const mathEnvState = {};

/* ---------- math pane UI ---------- */
const mathScreen = $('#mathScreen');
const mathInput = $('#mathInput');
const mathHistory = [];
function mathScreenRender() {
  if (!mathScreen) return;
  if (!mathHistory.length) {
    mathScreen.innerHTML = '<div class="math-hint">Real computation — arithmetic, algebra, calculus, matrices, number theory, statistics.<br><b>Rad</b>ians · <b>log</b> = base 10 · <b>ln</b> = natural log · <b>ans</b> = last answer · assign with <b>x = 2</b><br>Try: <code>help math</code> for the full command list.</div>';
    return;
  }
  mathScreen.innerHTML = mathHistory.slice(-8).map(h =>
    `<div class="math-entry"><div class="math-entry-in">ƒ(x) ${esc(h.input)}</div><div class="math-entry-out${h.ok ? '' : ' bad'}">${esc(h.lines.join('\n'))}</div></div>`
  ).join('');
  mathScreen.scrollTop = mathScreen.scrollHeight;
}
function mathHistoryRender() {
  if (!mathHistory || !mathHistory.length || !$('#mathHistory')) return;
  $('#mathHistory').innerHTML = '<span class="hint">Recent:</span> ' + mathHistory.slice(-6).map(h => `<button class="math-hist" data-v="${esc(h.input)}">${esc(h.input.length > 34 ? h.input.slice(0, 34) + '…' : h.input)}</button>`).join('');
  $('#mathHistory').querySelectorAll('.math-hist').forEach(b => b.addEventListener('click', () => { if (mathInput) { mathInput.value = b.getAttribute('data-v'); mathInput.focus(); } }));
}
function mathSubmit(raw) {
  const src = String(raw || '').trim();
  if (!src) return;
  const r = mathRun(src);
  mathHistory.push({ input: src, ok: r.ok, lines: r.lines });
  mathScreenRender(); mathHistoryRender();
}
const mathForm = $('#mathForm');
if (mathForm) mathForm.addEventListener('submit', e => { e.preventDefault(); const v = mathInput.value; mathInput.value = ''; mathSubmit(v); });
const MATH_CHIPS = ['2+2*3', 'diff x^3+2x', 'diff sin(x)*x @ 1', 'int sin(x) 0 pi', 'taylor e^x 0 5', 'solve x^2-5x+6', 'factor 2520', 'gcd 1071 462', 'stats 2,4,4,4,5,5,7,9', 'det [[1,2],[3,4]]'];
const mathChipsBox = $('#mathChips');
if (mathChipsBox) {
  MATH_CHIPS.forEach(c => { const b = document.createElement('button'); b.type = 'button'; b.className = 'math-chip'; b.textContent = c; b.addEventListener('click', () => mathSubmit(c)); mathChipsBox.appendChild(b); });
}

/* ---------- general knowledge deck ---------- */
const gkDeck = window.COG_GENERAL_KB || [];
const gkQuizData = window.COG_GK_QUIZ || [];
let gkState = { questions: [], index: 0, score: 0, answered: false, best: null };
const gkBestRead = () => { try { const v = +(store.getItem('cog-engine-gk-v1') || 0); return v > 0 ? v : null; } catch { return null; } };
const gkBestWrite = n => { try { store.setItem('cog-engine-gk-v1', String(n)); } catch { /* sandboxed preview — session-only */ } };
function gkStatRender() {
  const el = $('#gkDeckStat'); if (!el) return;
  const best = gkBestRead();
  el.textContent = `${gkDeck.length} facts · ${gkQuizData.length} quiz questions${best ? ' · best quiz score: ' + best + '/10' : ''}`;
}
const gkEscape = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function gkShowFact(entry) {
  const fact = $('#gkFact'); if (!fact) return;
  $('#gkFactTitle').textContent = entry[0];
  $('#gkFactBody').textContent = entry[1];
  fact.classList.remove('hidden');
}
const gkRandomBtn = $('#gkRandomBtn');
if (gkRandomBtn) gkRandomBtn.addEventListener('click', () => { if (gkDeck.length) gkShowFact(gkDeck[Math.floor(Math.random() * gkDeck.length)]); });
function gkSearchDeck(q, limit = 6) {
  const terms = String(q).toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  const scored = [];
  for (const entry of gkDeck) {
    const hay = (entry[0] + ' ' + entry[1]).toLowerCase();
    let score = 0, ok = true;
    for (const t of terms) { if (hay.includes(t)) score += entry[0].toLowerCase().includes(t) ? 3 : 1; else { ok = false; break; } }
    if (ok) scored.push({ entry, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map(s => ({ title: s.entry[0], text: s.entry[1] }));
}
const gkSearch = $('#gkSearch');
if (gkSearch) gkSearch.addEventListener('input', () => {
  const q = gkSearch.value.trim();
  const box = $('#gkResults'); if (!box) return;
  if (!q) { box.innerHTML = '<div class="hint">' + gkEscape(t('gk.searchHint')) + '</div>'; return; }
  const hits = gkSearchDeck(q, 6);
  if (!hits.length) { box.innerHTML = '<div class="hint">No deck entry matches “' + gkEscape(q) + '”. The deck grows with the app — try another wording, or use the Chatbot.</div>'; return; }
  box.innerHTML = hits.map(h => `<button class="gk-card" type="button"><div class="gk-card-title">${gkEscape(h.title)}</div><div class="gk-card-body">${gkEscape(h.text)}</div></button>`).join('');
  box.querySelectorAll('.gk-card').forEach(c => c.addEventListener('click', () => c.classList.toggle('open')));
});

/* quiz */
const shuffle = arr => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function startGkQuiz() {
  if (!gkQuizData.length) return;
  gkState = { questions: shuffle(gkQuizData).slice(0, 10).map(([q, correct, wrong]) => ({ q, correct, options: shuffle([correct, ...wrong]) })), index: 0, score: 0, answered: false, best: gkBestRead() };
  $('#gkQuiz').classList.remove('hidden');
  $('#gkQuizResult').classList.add('hidden');
  $('#gkQuizAgain').classList.add('hidden');
  $('#gkQuizOptions').classList.remove('hidden');
  gkRenderQuestion();
  gkStatRender();
}
function gkRenderQuestion() {
  const item = gkState.questions[gkState.index];
  $('#gkQuizProgress').textContent = `Question ${gkState.index + 1} / ${gkState.questions.length}`;
  $('#gkQuizScore').textContent = `Score: ${gkState.score}`;
  $('#gkQuizQuestion').textContent = item.q;
  const box = $('#gkQuizOptions'); box.innerHTML = '';
  item.options.forEach(opt => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'gk-quiz-opt'; b.textContent = opt;
    b.addEventListener('click', () => gkAnswer(b, opt));
    box.appendChild(b);
  });
  gkState.answered = false;
}
function gkAnswer(btn, chosen) {
  if (gkState.answered) return;
  gkState.answered = true;
  const item = gkState.questions[gkState.index];
  const correct = chosen === item.correct;
  if (correct) gkState.score++;
  $('#gkQuizOptions').querySelectorAll('.gk-quiz-opt').forEach(b => {
    if (b.textContent === item.correct) b.classList.add('good');
    else if (b === btn) b.classList.add('bad');
    b.disabled = true;
  });
  $('#gkQuizScore').textContent = `Score: ${gkState.score}`;
  setTimeout(() => {
    gkState.index++;
    if (gkState.index < gkState.questions.length) return gkRenderQuestion();
    const total = gkState.questions.length, score = gkState.score;
    const result = $('#gkQuizResult');
    const remark = score === total ? 'Flawless. Even the machine is impressed.' : score >= 7 ? 'Solid — you clearly pay attention.' : score >= 4 ? 'Passable. The deck below can teach you the rest.' : 'Rough round — read two facts, then try again.';
    result.textContent = `Final score: ${score} / ${total} — ${remark}`;
    result.classList.remove('hidden');
    $('#gkQuizOptions').classList.add('hidden');
    $('#gkQuizAgain').classList.remove('hidden');
    if (!gkState.best || score > gkState.best) { gkBestWrite(score); result.textContent += ' New best! 🏆'; }
    gkStatRender();
  }, 900);
}
const gkQuizBtn = $('#gkQuizBtn');
if (gkQuizBtn) gkQuizBtn.addEventListener('click', () => { setTab('chat'); startGkQuiz(); });
const gkQuizAgain = $('#gkQuizAgain');
if (gkQuizAgain) gkQuizAgain.addEventListener('click', startGkQuiz);
gkStatRender();

/* ---------- terminal / chat command bridge ---------- */
function mathGkCommand(raw, l) {
  const space = raw.indexOf(' ');
  const arg = space === -1 ? '' : raw.slice(space + 1).trim();
  const low = l.trim();
  if (low === 'math') { return [['sys', '🧮 Math Engine — type any expression inline, e.g. math 2+2*3 · math diff x^3+2x · math solve x^2-5x+6']]; }
  if (low.startsWith('math ')) { const r = mathRun(arg); return r.lines.map(line => [r.ok ? 'ok' : 'err', line]); }
  if (low === 'gk') { if (!gkDeck.length) return [['warn', 'Deck empty — knowledge.js failed to load.']]; const f = gkDeck[Math.floor(Math.random() * gkDeck.length)]; return [['sys', '🎲 ' + f[0]], ['ok', f[1]]]; }
  if (low === 'gk quiz') { startGkQuiz(); return [['sys', '🧠 Quiz started — answer the questions below. 10 questions, best score is remembered on this device.']]; }
  if (low.startsWith('gk ')) {
    const hits = gkSearchDeck(arg, 3);
    if (!hits.length) return [['warn', `No deck entry for “${arg}” — try another wording, or ask the Chatbot (it answers from the whole corpus).`]];
    const lines = [['sys', `📚 ${hits.length} deck match(es) for “${arg}”:`]];
    hits.forEach(h => lines.push(['ok', '  ' + h.title + ' — ' + (h.text.length > 180 ? h.text.slice(0, 180) + '…' : h.text)]));
    return lines;
  }
  return [['warn', 'Unknown command.']];
}

})();
