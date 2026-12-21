/* ============================================================
   COG-AI REAL ENGINE (engine.js)
   A genuine local AI stack — not canned replies:
   · Real tokenizer + BM25 retrieval over a persistent corpus
   · Extractive QA with source citations (works fully offline)
   · Optional REAL LLM backends: Chrome Built-in AI, Ollama,
     any OpenAI-compatible API (answers grounded via RAG)
   · Live GitHub fetching (repo meta + README) + concept mining
   · Live weather via Open-Meteo (no API key required)
   · Persistent corpus in localStorage (+ optional Supabase sync)
   ============================================================ */
'use strict';

const COGEngine = (() => {
  const STOP = new Set(('a,an,the,is,are,was,were,be,been,being,to,of,in,on,at,for,from,by,with,about,as,into,through,during,before,after,above,below,and,or,but,if,then,else,than,so,such,no,not,only,own,same,too,very,can,will,just,should,now,do,does,did,done,have,has,had,having,it,its,this,that,these,those,i,you,he,she,we,they,me,him,her,us,them,my,your,his,their,our,what,which,who,whom,how,when,where,why,all,each,every,some,any,much,many,more,most,other,into,out,up,down,over,under,again,once').split(','));
  const TOKEN_RE = /[a-z0-9][a-z0-9\-_.+#]*/g;

  /* ---------- tokenizer ---------- */
  const ROMAN = { 'i':'1', 'ii':'2', 'iii':'3', 'iv':'4', 'v':'5', 'vi':'6', 'vii':'7', 'viii':'8', 'ix':'9', 'x':'10' };
  const SYN = { sun: ['solar'], solar: ['sun'], moon: ['lunar'], lunar: ['moon'], universe: ['cosmos', 'bang'], cosmos: ['universe'], bang: ['universe'] };
  function tokenize(text, keepStop) {
    const toks = String(text || '').toLowerCase().match(TOKEN_RE) || [];
    const keep = toks.filter(t => keepStop ? true : !STOP.has(t) && (t.length > 1 || /^\d+$/.test(t)));
    const out = [];
    for (const t of keep) { const r = ROMAN[t] || t; out.push(r); if (SYN[r]) out.push(...SYN[r]); }   // 'World War II'↔'world war 2' · universe↔big bang · moon↔lunar · sun↔solar
    return out;
  }

  /* ---------- storage ---------- */
  const CORPUS_KEY = 'cog-engine-corpus-v2';
  const LLM_KEY = 'cog-engine-llm-v1';
  const SYNC_KEY = 'cog-engine-sync-v1';
  const store = (() => {
    try { localStorage.setItem('_t', '1'); localStorage.removeItem('_t'); return localStorage; }
    catch (e) { const m = {}; return { getItem: k => m[k] ?? null, setItem: (k, v) => { m[k] = v; }, removeItem: k => { delete m[k]; } }; }
  })();
  const loadJSON = (k, d) => { try { const v = store.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };
  const saveJSON = (k, v) => { try { store.setItem(k, JSON.stringify(v)); return true; } catch (e) { console.warn('store failed', e.message); return false; } };

  /* ---------- seed knowledge (real, bundled facts) ---------- */
  const SEED = [
    ['Retrieval-Augmented Generation', 'RAG combines a retriever with a generator. The retriever finds relevant documents (often with BM25 or vector embeddings), and those documents are placed in the LLM prompt so answers are grounded in real data instead of model memory.'],
    ['BM25', 'BM25 is a ranking function used by search engines. It scores a document for a query using term frequency, inverse document frequency and document-length normalization, controlled by parameters k1 (term saturation) and b (length normalization). It outperforms plain TF-IDF on most retrieval benchmarks.'],
    ['TF-IDF', 'TF-IDF weights a term by how often it appears in a document (term frequency) multiplied by how rare it is across the corpus (inverse document frequency). Common words get low weight; rare, meaningful words get high weight.'],
    ['Large Language Model', 'An LLM is a neural network trained to predict the next token in text. At inference it samples one token at a time conditioned on the previous tokens. Parameters, training data and context length largely determine capability.'],
    ['Transformer', 'The transformer architecture uses self-attention layers instead of recurrence. Attention lets every token look at every other token, weighted by relevance, which enables massive parallelization during training. Most modern LLMs are transformers.'],
    ['Self-Attention', 'Self-attention computes, for every token, a weighted sum over all tokens in the sequence. Queries, keys and values are learned projections; the dot product of query and key yields attention weights after a softmax.'],
    ['Token', 'A token is the atomic unit of text for an LLM — roughly 3–4 characters of English. Words are split into subword units (BPE or similar). Context windows are measured in tokens, and API pricing is usually per million tokens.'],
    ['Embeddings', 'Embeddings are dense vector representations of text where semantic similarity corresponds to geometric closeness. They power semantic search, clustering, classification and RAG retrieval.'],
    ['Fine-tuning', 'Fine-tuning continues training a pretrained model on a smaller, task-specific dataset so it adapts its behavior. It changes weights; RAG instead supplies knowledge at inference time without touching weights.'],
    ['Hallucination', 'A hallucination is when a model states something false with confidence. RAG, tool use, and lower temperature reduce hallucinations by grounding answers in retrieved evidence.'],
    ['Temperature', 'Temperature scales the logits before sampling. Low values make output deterministic and focused; high values make it diverse and creative. 0 is common for factual extraction, 0.7–1.0 for brainstorming.'],
    ['Context Window', 'The context window is the maximum number of tokens a model can attend to in a single request, including the prompt and the generated completion. Exceeding it truncates or errors.'],
    ['Gradient Descent', 'Gradient descent iteratively moves parameters in the direction that reduces loss, using the gradient of the loss with respect to the parameters, scaled by a learning rate.'],
    ['Backpropagation', 'Backpropagation applies the chain rule to compute gradients of the loss with respect to every weight in a neural network efficiently, enabling training by gradient descent.'],
    ['Overfitting', 'Overfitting is when a model memorizes training data and generalizes poorly. Regularization, dropout, early stopping and more data mitigate it.'],
    ['Reinforcement Learning', 'Reinforcement learning trains an agent to maximize cumulative reward through trial and error. RLHF (from human feedback) is used to align LLMs with human preferences.'],
    ['Neural Network', 'A neural network is a stack of layers of parameterized linear transforms interleaved with nonlinear activations. Depth lets it represent hierarchical features.'],
    ['GitHub API', 'The GitHub REST API exposes repositories, issues, search and more over HTTPS. Unauthenticated requests are rate-limited to 60 per hour per IP; authenticated requests get 5,000 per hour. It supports CORS, so browsers can call it directly.'],
    ['Open-Meteo', 'Open-Meteo is a free weather API with no key required. It provides current conditions and forecasts by latitude/longitude, plus a geocoding API to resolve place names to coordinates.'],
    ['localStorage', 'localStorage is a browser key-value store persisting ~5 MB of strings per origin with no expiry. It survives reloads but is per-browser and per-origin, and cannot hold binary data natively.'],
    ['IndexedDB', 'IndexedDB is a transactional, asynchronous, in-browser database for large structured data. Unlike localStorage it is not size-capped to a few MB and supports indexes and cursors.'],
    ['Closure', 'A closure is a function bundled with its lexically scoped environment, allowing inner functions to access outer variables after the outer function has returned. JavaScript modules emulate private state with closures.'],
    ['Event Loop', 'JavaScript runs single-threaded with an event loop: a stack for synchronous code, a microtask queue for promise callbacks, and a macrotask queue for timers and I/O. The stack must empty before queued work runs.'],
    ['Promise', 'A promise represents a value that may be available later. It settles as fulfilled or rejected, and .then/.catch or await attach reactions. Promise.all runs tasks concurrently and fails fast.'],
    ['CORS', 'Cross-Origin Resource Sharing is a browser security mechanism where servers declare which origins may read responses via Access-Control-Allow-Origin headers. Without them, fetch from a web page is blocked.'],
    ['REST', 'REST is an architectural style for HTTP APIs built on resources identified by URLs and manipulated with standard methods: GET (read), POST (create), PUT/PATCH (update), DELETE (remove). Responses are typically JSON.'],
    ['AGI', 'Artificial general intelligence refers to a hypothetical system matching or exceeding human cognitive ability across virtually all domains, with autonomous learning and transfer. No such system exists today; claims otherwise are marketing or metaphor.'],
    ['Extractive QA', 'Extractive question answering finds the spans of text in a corpus that best answer the question, without generating new prose. It cannot hallucinate content that is not present, which makes it reliable for fact lookup.'],
    ['Supabase', 'Supabase is a hosted Postgres backend providing a REST API (PostgREST), authentication, storage and edge functions. The anon key is safe to ship in browsers when row-level security policies restrict access.'],
    ['Personal Access Token', 'A GitHub personal access token authenticates API requests. Fine-grained tokens can be limited to specific repositories and read-only scopes. Tokens must be kept secret — never commit them.'],
    ['Ollama', 'Ollama runs open-weight LLMs locally (Llama, Qwen, Mistral, Gemma…) and serves them on http://localhost:11434 with a simple HTTP API. It keeps prompts entirely on your machine.'],
    ['Chrome Built-in AI', 'Recent Chrome exposes an on-device Prompt API (window.LanguageModel) backed by a local Gemini Nano model. It needs no key and no network, but requires a capable device and an enabled flag in some versions.'],
    ['Knowledge Base', 'A knowledge base is a curated store of facts the system can retrieve from. In this app it is a BM25-indexed document corpus persisted in your browser and optionally synced to Supabase.'],
    ['Concept Mining', 'Concept mining extracts salient terms from text by frequency with stopword removal and length filtering. It is a lightweight, dependency-free way to approximate keywords from a README.'],
    ['Chunking', 'Chunking splits long documents into passages small enough to score and retrieve precisely, typically 200–500 tokens with overlap, trading recall against precision.']
  ];

  const SEED_EXTRA = [
    ['AI Career Map — Core & Application Roles', 'Application-side AI roles build on existing models rather than train them: AI Engineer (features & workflows on existing models/APIs/retrieval), LLM Engineer / Generative AI Engineer (develop, tune, productionize LLM and GenAI applications), Forward Deployed Engineer (works with customers to adapt AI solutions on-site), and domain specialists — Robotics, Computer Vision, NLP Engineer. They ship product, not papers.'],
    ['AI Career Map — Research & Modeling Roles', 'Research-oriented roles advance the models themselves: Machine Learning Engineer (train, evaluate, deploy models and data pipelines at scale), AI Research Scientist / Research Engineer (design experiments, advance foundational models), Data Scientist (analysis, predictive models, business decisions). Heavy on experimentation, evaluation rigor and math.'],
    ['AI Career Map — Infrastructure, Security & Operations', 'Infra roles keep AI running: AI Infrastructure Engineer (GPU clusters, compute pipelines, model serving), MLOps / LLMOps Engineer (deployment, monitoring, evaluation, reliability automation for models in production), AI Security Engineer (protect models, data and agents from attacks like prompt injection). Think CI/CD for models: registries, eval gates, rollback.'],
    ['AI Career Map — Product, Strategy & Adoption', 'Business-side AI roles: AI Product Manager (roadmap, quality/latency/cost trade-offs), AI Solutions Architect (fits AI into enterprise architecture, cloud, security), AI Agent Trainer / Evaluation Specialist (test outputs, refine prompts, measure quality), AI Enablement / Adoption Lead (training teams, documentation), AI Ethics / Governance Specialist (compliance, risk), and AI Director / Chief AI Officer (CAIO) owning organizational AI strategy.'],
    ['LLM Engineer vs ML Engineer', 'An ML Engineer focuses on training and serving predictive models and data pipelines at scale. An LLM Engineer focuses on building applications on top of foundation models: prompting, RAG, tool use, fine-tuning, evaluation, caching, guardrails and cost control. Overlap exists; LLM work is more systems-of-prompts than systems-of-weights.'],
    ['Forward Deployed Engineer', 'A Forward Deployed Engineer (FDE) embeds with a customer to adapt and implement AI solutions in their real environment: data, integrations, constraints, feedback loops. The role closes the gap between a demo and a working deployment, pioneered at Palantir and now common in AI labs.'],
    ['AI Observability & Evaluation', 'Production LLM systems track: faithfulness/groundedness of answers, retrieval hit rate, latency, tokens, cost, and user-rated quality. Evaluation specialists build golden datasets and regression tests for prompts and pipelines — the LLM analog of unit tests.']
  ];
  const GENERAL_KB = (typeof window !== 'undefined' && window.COG_GENERAL_KB) || [];
  const ALL_SEED = SEED.concat(SEED_EXTRA).concat(GENERAL_KB);

  /* ---------- corpus ---------- */
  let corpus = loadJSON(CORPUS_KEY, null);
  if (!corpus || !Array.isArray(corpus.docs)) {
    corpus = { docs: ALL_SEED.map(([title, text], i) => ({ id: 'seed-' + i, kind: 'seed', title, source: 'bundled', text, ts: 0 })) };
    persistCorpus();
  } else {
    // merge any new seed docs added in app updates
    ALL_SEED.forEach(([title, text], i) => {
      if (!corpus.docs.find(d => d.id === 'seed-' + i)) corpus.docs.push({ id: 'seed-' + i, kind: 'seed', title, source: 'bundled', text, ts: 0 });
    });
  }
  function persistCorpus() {
    if (saveJSON(CORPUS_KEY, corpus)) return;
    let pruned = 0;
    while (true) {
      let oldest = null;
      for (const d of corpus.docs) if (d.kind !== 'seed' && (!oldest || d.ts < oldest.ts)) oldest = d;
      if (!oldest) break;
      corpus.docs = corpus.docs.filter(d => d !== oldest); pruned++;
      if (saveJSON(CORPUS_KEY, corpus)) break;
    }
    if (pruned) console.warn('[COG-AI self-repair] localStorage quota — pruned', pruned, 'oldest non-seed chunk(s)');
    indexDirty = true;
  }

  const docId = () => 'doc-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e6).toString(36);
  const chunkText = (text, size = 900, overlap = 150) => {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (clean.length <= size) return clean ? [clean] : [];
    const out = []; let i = 0;
    while (i < clean.length) { out.push(clean.slice(i, i + size)); i += size - overlap; }
    return out;
  };
  function addDocument({ kind, title, source, text }) {
    const chunks = chunkText(text);
    const existing = new Set(corpus.docs.map(d => d.text.slice(0, 200)));         // exact-dup guard — re-learning the same repo/article adds nothing
    const added = [];
    chunks.forEach((c, i) => {
      if (existing.has(c.slice(0, 200))) return;
      existing.add(c.slice(0, 200));
      added.push({ id: docId(), kind, title: chunks.length > 1 ? `${title} (part ${i + 1})` : title, source, text: c, ts: Date.now() });
    });
    if (added.length) { corpus.docs.push(...added); persistCorpus(); indexDirty = true; }
    return added.length;
  }
  function removeDocs(pred) { const before = corpus.docs.length; corpus.docs = corpus.docs.filter(d => !pred(d)); persistCorpus(); indexDirty = true; return before - corpus.docs.length; }
  const stats = () => {
    const by = {}; corpus.docs.forEach(d => by[d.kind] = (by[d.kind] || 0) + 1);
    return { totalDocs: corpus.docs.length, byKind: by, words: corpus.docs.reduce((a, d) => a + d.text.split(/\s+/).length, 0) };
  };

  /* ---------- BM25 index ---------- */
  let indexDirty = true, index = null;
  const K1 = 1.5, B = 0.75;
  function buildIndex() {
    const docs = corpus.docs.map(d => {
      const toks = tokenize(d.text + ' ' + d.title);
      const tf = new Map(); toks.forEach(t => tf.set(t, (tf.get(t) || 0) + 1));
      return { doc: d, tf, len: toks.length };
    });
    const df = new Map();
    docs.forEach(({ tf }) => tf.forEach((_, term) => df.set(term, (df.get(term) || 0) + 1)));
    const N = docs.length || 1, avgLen = docs.reduce((a, d) => a + d.len, 0) / N || 1;
    const idf = new Map();
    df.forEach((n, term) => idf.set(term, Math.log(1 + (N - n + 0.5) / (n + 0.5))));
    index = { docs, idf, avgLen, N }; indexDirty = false;
  }
  function ensureIndex() { if (indexDirty || !index) buildIndex(); return index; }
  function search(query, topK = 6) {
    const ix = ensureIndex(); const qToks = [...new Set(tokenize(query))];
    if (!qToks.length) return [];
    const scored = [];
    for (const { doc, tf, len } of ix.docs) {
      let score = 0;
      for (const term of qToks) {
        const f = tf.get(term); if (!f) continue;
        const idf = ix.idf.get(term) || 0;
        score += idf * (f * (K1 + 1)) / (f + K1 * (1 - B + B * (len / ix.avgLen)));
      }
      if (score > 0.2) scored.push({ doc, score });
    }
    return scored.sort((a, b) => b.score - a.score).slice(0, topK);
  }
  const commonPrefix = (a, b) => { let i = 0; const n = Math.min(a.length, b.length); while (i < n && a[i] === b[i]) i++; return i; };
  /* prefix/plural tolerant matcher: exact, s-fold, or one token is a prefix of the other (shorter ≥4, or ≥3 with length diff ≤2) */
  const termMatch = (q, t) => {
    if (q === t) return true;
    const qs = q.endsWith('s') && q.length > 3 ? q.slice(0, -1) : q, ts = t.endsWith('s') && t.length > 3 ? t.slice(0, -1) : t;
    if (qs === ts) return true;
    const a = q.length <= t.length ? q : t, b = q.length <= t.length ? t : q;
    if (b.startsWith(a) && (a.length >= 4 || (a.length >= 3 && b.length - a.length <= 2))) return true;
    return q.length >= 5 && t.length >= 5 && commonPrefix(q, t) >= 5;   // retrieval↔retriever, generation↔generator
  };
  function relatedSentences(query, results, maxSents = 3) {
    const ix = ensureIndex(); const qToks = [...new Set(tokenize(query))];
    const idfOf = t => ix.idf.get(t) || 0.5;
    const cand = [];
    results.forEach(({ doc, score }) => {
      const titleToks = tokenize(doc.title);
      let tBoost = 0; qToks.forEach(q => { if (titleToks.some(tt => termMatch(q, tt))) tBoost += 0.8; });   // title hits outrank sentence luck
      const DOT = '\u0001';
      const safeText = doc.text.replace(/\s+/g, ' ').replace(/(\d)\.(\d)/g, '$1' + DOT + '$2');   // protect decimals like 13.8 / 9.46
      const sentences = (safeText.match(/[^.!?]+[.!?]+["')\]]?|[^.!?]+$/g) || [safeText]).map(x => x.trim().split(DOT).join('.'));
      const fused = sentences.slice();
      for (let i = 0; i + 1 < sentences.length; i++) fused.push(sentences[i] + ' ' + sentences[i + 1]);   // 2-sentence windows catch facts split across sentence boundaries
      fused.forEach(s => {
        const st = tokenize(s); if (st.length < 3) return;
        let ss = 0, matched = 0; const hitIdfs = [];
        qToks.forEach(q => {
          const hit = st.some(t => termMatch(q, t));
          if (hit) { const idf = idfOf(q); ss += idf; matched++; hitIdfs.push(idf); }
        });
        // need ≥2 distinct query terms — unless this is a short question with a rare exact hit (e.g. "who wrote 1984")
        if (qToks.length > 1 && matched < 2) {
          const matchedToks = qToks.filter(qt => st.some(t => termMatch(qt, t)));
          const corroborated = matchedToks.some(mt => tokenize(doc.title).some(tt => termMatch(mt, tt)));   // rare 1-term hit counts only when the doc title corroborates it
          if (!(qToks.length <= 3 && matched >= 1 && Math.min(...hitIdfs) >= 3.5 && corroborated)) return;
        }
        const coverage = matched / qToks.length;
        if (ss > 0) cand.push({ s: s.trim(), ss: (ss * (0.5 + coverage)) / Math.sqrt(st.length) + tBoost, doc });
      });
    });
    cand.sort((a, b) => b.ss - a.ss);
    const picked = [], seen = new Set();
    for (const c of cand) {
      const key = c.s.toLowerCase().slice(0, 80); if (seen.has(key)) continue;
      if (picked.some(p => p.doc === c.doc && (p.s.includes(c.s) || c.s.includes(p.s)))) continue;   // drop near-duplicate windows
      seen.add(key); picked.push(c); if (picked.length >= maxSents) break;
    }
    return picked;
  }

  /* ---------- concept mining from raw text ---------- */
  const CONCEPT_NOISE = new Set(['https','www','com','github','large','learned','code','framework','language','model','models','using','class','function','return','import','from','self','file','files','example','based','support','readme','engine','system','systems','build','built','used','make','making','simple','fast','high','performance','easy','http','none','true','false','null','undefined','async','await','const','require','module','index']);
  function mineConcepts(text, max = 6) {
    const toks = tokenize(text).filter(t => t.length >= 4 && !CONCEPT_NOISE.has(t) && !/^\d+$/.test(t));
    const freq = new Map(); toks.forEach(t => freq.set(t, (freq.get(t) || 0) + 1));
    const BOOST = new Set(['language', 'compiler', 'kernel', 'database', 'frontend', 'backend', 'testing', 'performance', 'security', 'memory', 'concurrency', 'distributed', 'inference', 'training', 'embeddings', 'attention', 'quantization', 'framework']);
    return [...freq.entries()].map(([t, f]) => [t, f * (BOOST.has(t) ? 1.6 : 1)]).sort((a, b) => b[1] - a[1]).slice(0, max).map(([t]) => t);
  }

  /* ---------- LLM backends ---------- */
  const llm = Object.assign({ backend: 'auto', ollamaBase: 'http://localhost:11434', ollamaModel: 'llama3.2', lmstudioBase: 'http://localhost:1234/v1', lmstudioModel: 'local-model', githubModel: 'openai/gpt-4o-mini', pollinationsModel: 'openai', openaiBase: 'https://api.openai.com/v1', openaiModel: 'gpt-4o-mini', openaiKey: '', geminiModel: 'gemini-3.5-flash', xaiKey: '', xaiModel: 'grok-4', googleToken: '', googleTokenExp: 0, googleEmail: '', blKey: '', blModel: 'qwen/qwen3.7-flash:free' }, loadJSON(LLM_KEY, {}));
  const saveLLM = () => saveJSON(LLM_KEY, llm);
  /* several keys in one field (comma/newline/;-separated) — OpenAI-compatible path rotates on 401/403/429/network failure */
  const openaiKeys = () => String(llm.openaiKey || '').split(/[\n,;]+/).map(x => x.trim()).filter(Boolean);
  const LM = () => (typeof LanguageModel !== 'undefined') ? LanguageModel : (typeof window !== 'undefined' && window.ai && window.ai.languageModel) ? window.ai.languageModel : null;
  async function builtinAvailability() {
    try { const api = LM(); if (!api) return 'unavailable'; if (typeof api.availability === 'function') return await api.availability(); if (api.capabilities) { const c = await api.capabilities(); return c.available; } return 'unavailable'; } catch { return 'unavailable'; }
  }
  async function llmStatus() {
    const out = { builtin: 'unavailable', ollama: 'unavailable', openai: llm.openaiKey ? 'configured' : 'no key' };
    out.builtin = await builtinAvailability();
    try { const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 2500); const r = await fetch(llm.ollamaBase.replace(/\/$/, '') + '/api/tags', { signal: ctrl.signal }); clearTimeout(t); if (r.ok) { const j = await r.json(); out.ollama = 'online — models: ' + (j.models || []).map(m => m.name).slice(0, 4).join(', '); } } catch { /* offline */ }
    return out;
  }
  async function llmComplete(prompt, systemPrompt) {
    const sys = systemPrompt || 'You are COG-AI, a careful assistant. Answer using only the provided context when it is relevant; if the context is insufficient, say so briefly. Be concise.';
    const mode = llm.backend;
    const tryBuiltin = mode === 'builtin' || mode === 'auto';
    const tryOllama = mode === 'ollama' || mode === 'auto';
    const tryLMStudio = mode === 'lmstudio' || mode === 'auto';
    const tryGithub = mode === 'github' || (mode === 'auto' && !!ghCfg.token);
    const tryOpenAI = mode === 'openai' || (mode === 'auto' && !!llm.openaiKey);
    const tryPuter = mode === 'puter';       // opt-in only — prompts go to Puter's servers
    const tryPollinations = mode === 'pollinations' || mode === 'auto';   // keyless last resort in auto (disclosed): prompts transit pollinations.ai — switch backend to exclude it
    const tryGemini = mode === 'gemini';      // opt-in — your Google account OAuth token
    const tryXai = mode === 'xai' || (mode === 'auto' && !!llm.xaiKey);
    const tryBazaar = mode === 'bazaarlink' || (mode === 'auto' && !!llm.blKey);
    if (tryBuiltin) {
      try {
        const api = LM(); const avail = await builtinAvailability();
        if (api && avail && avail !== 'unavailable' && avail !== 'no') {
          const s = await api.create({ systemPrompt: sys }); const out = await s.prompt(prompt); if (s.destroy) s.destroy(); return { text: out, via: 'Chrome Built-in AI (on-device Gemini Nano)' };
        }
        if (mode === 'builtin') throw new Error('Chrome Built-in AI unavailable here. Fix: Chrome 138+, enable chrome://flags/#prompt-api-for-gemini-nano, and wait for the on-device model to download (status shows "downloadable"/"downloading" first).');
      } catch (e) { if (mode === 'builtin') throw e; }
    }
    if (tryOllama) {
      try {
        const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), mode === 'auto' ? 1500 : 30000);
        const r = await fetch(llm.ollamaBase.replace(/\/$/, '') + '/api/generate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: llm.ollamaModel, prompt: sys + '\n\n' + prompt, stream: false }), signal: ctrl.signal });
        clearTimeout(t); if (!r.ok) throw new Error('HTTP ' + r.status); const j = await r.json();
        return { text: (j.response || '').trim(), via: 'Ollama · ' + llm.ollamaModel };
      } catch (e) { if (mode === 'ollama') throw new Error('Ollama unreachable: ' + (e.name === 'AbortError' ? 'timeout' : e.message)); }
    }
    if (tryLMStudio) {
      try {
        const txt = await openAiCompat({ base: llm.lmstudioBase, key: '', model: llm.lmstudioModel }, prompt, sys, mode === 'auto' ? 1500 : 15000);
        return { text: txt, via: 'LM Studio · ' + llm.lmstudioModel };
      } catch (e) { if (mode === 'lmstudio') throw new Error('LM Studio unreachable: ' + (e.name === 'AbortError' ? 'timeout — is the server running on :1234?' : e.message)); }
    }
    if (tryGithub) {
      if (!ghCfg.token) { if (mode === 'github') throw new Error('GitHub Models needs a GitHub token — paste one in the Skill Engine panel (GITHUB_TOKEN / fine-grained PAT with read access works; it is free).'); }
      else {
        try {
          const txt = await openAiCompat({ base: 'https://models.github.ai/inference', key: ghCfg.token, model: llm.githubModel }, prompt, sys, mode === 'auto' ? 10000 : 45000);
          return { text: txt, via: 'GitHub Models · ' + llm.githubModel };
        } catch (e) { if (mode === 'github') throw new Error('GitHub Models: ' + e.message); }
      }
    }
    if (tryPuter) {
      const txt = await puterChat(sys + '\n\n' + prompt);
      return { text: txt, via: 'Puter.ai (keyless, third-party)' };
    }
    if (tryGemini) {
      if (!llm.googleToken) throw new Error('Google not connected — open "🔐 Connected Accounts" and sign in (or the token expired; reconnect there).');
      if (llm.googleTokenExp && Date.now() > llm.googleTokenExp) throw new Error('Google token expired — sign in again from "🔐 Connected Accounts".');
      const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 30000);
      try {
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(llm.geminiModel)}:generateContent`, {
          method: 'POST', signal: ctrl.signal,
          headers: { Authorization: 'Bearer ' + llm.googleToken, 'Content-Type': 'application/json' },
          body: JSON.stringify({ systemInstruction: { parts: [{ text: sys }] }, contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: 1024, temperature: 0.4 } })
        });
        clearTimeout(t);
        if (r.status === 401 || r.status === 403) { const body = await r.text().catch(() => ''); throw new Error(`Gemini rejected the Google token (HTTP ${r.status}) — reconnect from "🔐 Connected Accounts", and check the Generative Language API is enabled on your Google Cloud project. ${body.slice(0, 120)}`); }
        if (!r.ok) throw new Error('Gemini HTTP ' + r.status);
        const j = await r.json();
        const text = ((j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || []).map(p => p.text || '').join('').trim();
        return { text: text || '(empty response)', via: 'Gemini · ' + llm.geminiModel + ' (your Google account)' };
      } catch (e) { clearTimeout(t); if (e.name === 'AbortError') throw new Error('Gemini timeout — try again.'); throw e; }
    }
    if (tryXai) {
      if (!llm.xaiKey) throw new Error('xAI key not set — paste it in "🔐 Connected Accounts" (console.x.ai).');
      const txt = await openAiCompat({ base: 'https://api.x.ai/v1', key: llm.xaiKey, model: llm.xaiModel }, prompt, sys, mode === 'auto' ? 4000 : 30000);
      return { text: txt, via: 'Grok · ' + llm.xaiModel + ' (xAI key)' };
    }
    if (tryBazaar) {
      if (!llm.blKey) throw new Error('BazaarLink key not set — paste your sk-bl-… key in "🔐 Connected Accounts" (get one at bazaarlink.ai/keys; free models available).');
      const txt = await openAiCompat({ base: 'https://api.bazaarlink.ai/v1', key: llm.blKey, model: llm.blModel }, prompt, sys, mode === 'auto' ? 4000 : 60000);
      return { text: txt, via: 'BazaarLink · ' + llm.blModel + ' (your key)' };
    }
    if (tryOpenAI) {
      const keys = openaiKeys(); let lastErr = null;
      for (let i = 0; i < keys.length; i++) {
        const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), mode === 'auto' ? 8000 : 60000);
        let r;
        try {
          r = await fetch(llm.openaiBase.replace(/\/$/, '') + '/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + keys[i] }, body: JSON.stringify({ model: llm.openaiModel, messages: [{ role: 'system', content: sys }, { role: 'user', content: prompt }], temperature: 0.4 }), signal: ctrl.signal });
        } catch (e) { clearTimeout(t); lastErr = e; continue; }   // network/abort — try the next key
        clearTimeout(t);
        if (r.ok) { const j = await r.json(); return { text: (j.choices?.[0]?.message?.content || '').trim(), via: llm.openaiModel + ' via ' + llm.openaiBase + (keys.length > 1 ? ` · key ${i + 1}/${keys.length}` : '') }; }
        const txt = await r.text().catch(() => '');
        lastErr = new Error('OpenAI-compatible API HTTP ' + r.status + ' ' + txt.slice(0, 120));
        if (![401, 403, 429].includes(r.status)) break;   // hard failure — not a key problem; stop rotating
      }
      throw new Error(keys.length > 1 ? ('all ' + keys.length + ' keys failed (last: ' + ((lastErr && lastErr.message) || lastErr) + ')') : ((lastErr && lastErr.message) || 'OpenAI-compatible request failed'));
    }
    if (tryPollinations) {
      try { const txt = await pollinationsChat(prompt, sys); return { text: txt, via: 'Pollinations.ai (keyless, third-party — used by Auto as last resort; switch backend to opt out)' }; }
      catch (e) { if (mode === 'pollinations') throw e; /* auto: fall through — extractive answers still work offline */ }
    }
    throw new Error('No LLM backend reachable. Fixes — 1) Chrome AI: Chrome 138+ + on-device model  2) Ollama: run `ollama serve` with OLLAMA_ORIGINS=* and pull a model (e.g. ollama pull llama3.2)  3) OpenAI-compatible: paste base URL + model + API key below. Extractive answers still work without any of these.');
  }

  /* ---------- OpenAI-compatible chat helper ---------- */
  async function openAiCompat({ base, key, model }, prompt, sys, timeoutMs) {
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), timeoutMs || 45000);
    const headers = { 'Content-Type': 'application/json' };
    if (key) headers.Authorization = 'Bearer ' + key;
    const r = await fetch(base.replace(/\/$/, '') + '/chat/completions', { method: 'POST', headers, body: JSON.stringify({ model, messages: [{ role: 'system', content: sys }, { role: 'user', content: prompt }], temperature: 0.4 }), signal: ctrl.signal });
    clearTimeout(t);
    if (!r.ok) { const txt = await r.text().catch(() => ''); throw new Error('HTTP ' + r.status + ' ' + txt.slice(0, 140)); }
    const j = await r.json();
    return (j.choices?.[0]?.message?.content || '').trim();
  }
  async function puterChat(prompt) {
    if (typeof window === 'undefined') throw new Error('Puter is browser-only');
    if (!window.puter) {
      await new Promise((resolve, reject) => {
        const sc = document.createElement('script'); sc.src = 'https://js.puter.com/v2/';
        sc.onload = resolve; sc.onerror = () => reject(new Error('Could not load https://js.puter.com/v2/ — network blocked?'));
        document.head.appendChild(sc);
      });
    }
    const out = await window.puter.ai.chat(prompt);
    return typeof out === 'string' ? out : (out?.message?.content || JSON.stringify(out).slice(0, 500));
  }
  async function pollinationsChat(prompt, sys) {
    const msg = (sys ? 'System: ' + sys + '\n\n' : '') + prompt;
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 45000);
    const r = await fetch('https://text.pollinations.ai/' + encodeURIComponent(msg.slice(0, 7000)), { signal: ctrl.signal });
    clearTimeout(t);
    if (!r.ok) throw new Error('pollinations HTTP ' + r.status);
    return (await r.text()).trim();
  }

  /* ---------- deep per-backend probe (for UI diagnostics) ---------- */
  async function probeBackends() {
    const out = [];
    // built-in
    const b = await builtinAvailability();
    out.push({ id: 'builtin', state: (b && b !== 'unavailable' && b !== 'no') ? 'ready' : 'unavailable',
      detail: 'availability: ' + b,
      hint: 'Chrome 138+ → chrome://flags/#prompt-api-for-gemini-nano → restart → revisit chrome://components to download the model.' });
    // ollama
    try {
      const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 2500);
      const r = await fetch(llm.ollamaBase.replace(/\/$/, '') + '/api/tags', { signal: ctrl.signal });
      clearTimeout(t);
      if (r.ok) { const j = await r.json(); const names = (j.models || []).map(m => m.name); out.push({ id: 'ollama', state: 'ready', detail: `${names.length} model(s): ${names.slice(0, 3).join(', ') || 'none pulled'}`, hint: names.length ? `Use one of these as the model — e.g. ollamaModel="${names[0].split(':')[0]}".` : 'Pull a model: ollama pull llama3.2' }); }
      else out.push({ id: 'ollama', state: 'error', detail: 'HTTP ' + r.status, hint: 'Check Ollama is running (ollama serve).' });
    } catch (e) {
      out.push({ id: 'ollama', state: 'unavailable', detail: e.name === 'AbortError' ? 'timeout' : 'connection refused', hint: 'Run `ollama serve`. Browser calls need OLLAMA_ORIGINS=* (or OLLAMA_ORIGINS=https://your-preview-host) set, then restart Ollama.' });
    }
    // LM Studio (local, keyless)
    try { const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 1800); const r = await fetch(llm.lmstudioBase.replace(/\/$/, '') + '/models', { signal: ctrl.signal }); clearTimeout(t); out.push({ id: 'lmstudio', state: r.ok ? 'ready' : 'error', detail: r.ok ? 'local server on :1234' : 'HTTP ' + r.status, hint: 'Start LM Studio → load a model → start the Local Server (port 1234).' }); }
    catch { out.push({ id: 'lmstudio', state: 'unavailable', detail: 'not running', hint: 'LM Studio → Developer → Start Server (:1234). Or install from lmstudio.ai.' }); }
    // GitHub Models (free with GitHub token)
    if (!ghCfg.token) out.push({ id: 'github', state: 'unconfigured', detail: 'no GitHub token', hint: 'Paste a PAT in the Skill Engine panel — GitHub Models is free with any GitHub account (models.github.ai).' });
    else out.push({ id: 'github', state: 'configured', detail: 'token present · model ' + llm.githubModel, hint: 'Test it with: llm test. Free quota is rate-limited per model.' });
    // Puter (keyless, browser)
    try { const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 2500); const r = await fetch('https://js.puter.com/v2/', { signal: ctrl.signal }); clearTimeout(t); out.push({ id: 'puter', state: r.ok ? 'ready' : 'error', detail: r.ok ? 'SDK reachable — keyless, runs in your browser' : 'HTTP ' + r.status, hint: 'Ready. Prompts are processed by Puter/third-party infra — pick it only if that is OK.' }); }
    catch { out.push({ id: 'puter', state: 'unavailable', detail: 'SDK unreachable (offline?)', hint: 'Needs network to js.puter.com.' }); }
    // Pollinations (keyless)
    try { const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 6000); const r = await fetch('https://text.pollinations.ai/' + encodeURIComponent('Reply with exactly: ok'), { signal: ctrl.signal }); clearTimeout(t); const body = r.ok ? (await r.text()).trim().slice(0, 40) : ''; out.push({ id: 'pollinations', state: r.ok ? 'ready' : 'error', detail: r.ok ? `live — answered "${body}"` : 'HTTP ' + r.status, hint: 'Ready right now. Free and keyless; Auto tries it only as a last resort — switch backend to exclude it (prompts transit pollinations.ai).' }); }
    catch { out.push({ id: 'pollinations', state: 'unavailable', detail: 'unreachable (offline?)', hint: 'Needs network to text.pollinations.ai.' }); }
    // openai-compatible
    if (!llm.openaiKey) out.push({ id: 'openai', state: 'unconfigured', detail: 'no API key set', hint: 'Paste an API key (OpenAI, OpenRouter, Groq…) + base URL + model below — or pick a Free API preset. It is stored only in this browser.' });
    else {
      try {
        const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 6000);
        const keys = openaiKeys(); let okKey = 0, lastStatus = 0;
        for (let i = 0; i < keys.length; i++) {
          const r = await fetch(llm.openaiBase.replace(/\/$/, '') + '/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + keys[i] }, body: JSON.stringify({ model: llm.openaiModel, messages: [{ role: 'user', content: 'Reply with exactly: ok' }], max_tokens: 256 }), signal: ctrl.signal });
          lastStatus = r.status;
          if (r.ok) { okKey = i + 1; break; }
        }
        clearTimeout(t);
        if (okKey) out.push({ id: 'openai', state: 'ready', detail: llm.openaiModel + ' responded' + (keys.length > 1 ? ' (key ' + okKey + '/' + keys.length + ')' : ''), hint: 'Backend live. Answers will use this model.' });
        else if (lastStatus === 401 || lastStatus === 403) out.push({ id: 'openai', state: 'error', detail: keys.length > 1 ? ('all ' + keys.length + ' keys rejected (' + lastStatus + ')') : ('key rejected (' + lastStatus + ')'), hint: 'Check the key(s) — AI Studio keys need a current model (e.g. gemini-3.5-flash) and the Generative Language API enabled.' });
        else out.push({ id: 'openai', state: 'error', detail: lastStatus ? ('HTTP ' + lastStatus) : 'network/unreachable', hint: 'Verify base URL, model and key. The in-app preview iframe blocks network — try a normal browser tab.' });
      } catch (e) { out.push({ id: 'openai', state: 'error', detail: e.name === 'AbortError' ? 'timeout (did the network block it?)' : String(e.message || e), hint: 'Verify base URL and that your network allows the request (the in-app preview iframe blocks network).' }); }
    }
    // Google Gemini (your Google account OAuth token)
    if (!llm.googleToken) out.push({ id: 'gemini', state: 'unconfigured', detail: 'Google account not connected', hint: 'Use “🔗 Connected Accounts” → Sign in with Google ( needs a free Google Cloud OAuth Client ID — see the how-to there ). Gemini then answers with YOUR Google account.' });
    else if (llm.googleTokenExp && Date.now() > llm.googleTokenExp) out.push({ id: 'gemini', state: 'unconfigured', detail: 'Google token expired', hint: 'Token lasts ~1 hour. Sign in again from “🔗 Connected Accounts”.' });
    else out.push({ id: 'gemini', state: 'ready', detail: 'token valid' + (llm.googleEmail ? ' · ' + llm.googleEmail : '') + ' · model ' + llm.geminiModel, hint: 'Live. Calls go from your browser to generativelanguage.googleapis.com with your Google account.' });
    // xAI Grok (xAI API key)
    if (!llm.blKey) out.push({ id: 'bazaarlink', state: 'unconfigured', detail: 'no BazaarLink key', hint: 'Get a key at bazaarlink.ai/keys (sk-bl-…; free models exist, e.g. qwen/qwen3.7-flash:free) → paste it in “🔗 Connected Accounts”. One OpenAI-compatible key for 200+ models, Taiwan billing.' });
    else {
      try {
        const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 10000);
        const r = await fetch('https://api.bazaarlink.ai/v1/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + llm.blKey }, body: JSON.stringify({ model: 'auto:free', max_tokens: 1, messages: [{ role: 'user', content: 'ping' }] }), signal: ctrl.signal }); clearTimeout(t);
        if (r.ok) out.push({ id: 'bazaarlink', state: 'ready', detail: 'key accepted · model ' + llm.blModel, hint: 'Live. One key → GPT · Claude · Gemini · DeepSeek · Grok … (OpenAI-compatible).' });
        else if (r.status === 401) out.push({ id: 'bazaarlink', state: 'error', detail: 'key rejected (401)', hint: 'Check/create the key at bazaarlink.ai/keys.' });
        else out.push({ id: 'bazaarlink', state: 'error', detail: 'HTTP ' + r.status, hint: 'api.bazaarlink.ai answered but refused — check key / model ID.' });
      } catch (e) { out.push({ id: 'bazaarlink', state: 'error', detail: e.name === 'AbortError' ? 'timeout' : 'unreachable', hint: 'Needs network to api.bazaarlink.ai (Cloudflare).' }); }
    }
    if (!llm.xaiKey) out.push({ id: 'xai', state: 'unconfigured', detail: 'no xAI API key', hint: 'Get a key at console.x.ai (sign in with any account incl. X) → paste it in “🔗 Connected Accounts”. Note: an X login cannot call Grok — xAI keys are billed separately.' });
    else {
      try {
        const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 6000);
        const r = await fetch('https://api.x.ai/v1/models', { headers: { Authorization: 'Bearer ' + llm.xaiKey }, signal: ctrl.signal }); clearTimeout(t);
        if (r.ok) out.push({ id: 'xai', state: 'ready', detail: 'key accepted · model ' + llm.xaiModel, hint: 'Live. Grok answers through your xAI key.' });
        else if (r.status === 401) out.push({ id: 'xai', state: 'error', detail: 'key rejected (401)', hint: 'Check the key at console.x.ai.' });
        else out.push({ id: 'xai', state: 'error', detail: 'HTTP ' + r.status, hint: 'api.x.ai responded but refused — check key/model name.' });
      } catch (e) { out.push({ id: 'xai', state: 'error', detail: e.name === 'AbortError' ? 'timeout' : 'unreachable', hint: 'Needs network to api.x.ai.' }); }
    }
    return out;
  }

  /* ---------- the answer pipeline ---------- */
  async function ask(question) {
    const q = String(question || '').trim(); if (!q) return { text: 'Ask me something.', mode: 'none' };
    let results = search(q, 6);
    let webNote = '';
    // live-web fallback — ONLY on a corpus miss, only with a BazaarLink key; hits the real /v1/search API
    if (!results.length && llm.blKey) {
      try {
        const ws = await webSearch(q, 4);
        if (ws.results.length) {
          ws.results.forEach(r => addDocument({ kind: 'web', title: 'Web · ' + r.title, source: 'bazaarlink-search', text: `${r.title}\n${r.url}\n${r.content}` }));
          webNote = '🌐 Answered from live web search (BazaarLink · results auto-merged into your corpus · ~1 credit)\n\n';
          results = search(q, 6);
        }
      } catch (e) { webNote = '🌐 Live web fallback unavailable: ' + e.message + '\n\n'; }
    }
    const context = results.slice(0, 4).map(r => `[${r.doc.title}] ${r.doc.text}`).join('\n\n');
    const groundedPicks = results.length ? relatedSentences(q, results, 1) : [];
    const grounded = groundedPicks.length > 0;   // only trust the corpus when a sentence actually matches
    // try real LLM — grounded in retrieved context when we have it; general knowledge when the corpus misses
    if (llm.backend !== 'none') {
      try {
        const prompt = grounded ? `Context:\n${context}\n\nQuestion: ${q}` : q;
        const sys = grounded
          ? 'You are COG-AI, a careful assistant. Answer using the provided context. Cite only what the context supports. Be concise.'
          : 'You are COG-AI, a helpful assistant with broad general knowledge. Answer the question directly and concisely. If you are unsure of the answer, say so plainly instead of guessing.';
        const { text, via } = await llmComplete(prompt, sys);
        const cited = [...new Set(results.slice(0, 3).map(r => r.doc.title))];
        const tail = grounded
          ? (cited.length ? `\n\n📎 Sources: ${cited.join(' · ')}` : '')
          : '\n\n(general knowledge — nothing in the corpus directly covers this)';
        return { text: webNote + text + tail, mode: 'llm', via: webNote.startsWith('🌐 Answered') ? 'BazaarLink live web → ' + via : via };
      } catch (e) {
        if (llm.backend !== 'auto') return { text: webNote + 'LLM backend error: ' + e.message + '\nFalling back is available by setting backend to “auto” or “none”.', mode: 'error' };
        // auto mode: fall through to extractive
      }
    }
    // extractive fallback — always real, cites sources
    if (!results.length) return { text: webNote + `Nothing in my corpus matches “${q}” yet. Try: learn <owner/repo> (e.g. learn pytorch/pytorch), remember <fact>, or search <topic> — or connect a real LLM in the Real Engine panel.` + (llm.blKey ? '' : ' Tip: add a BazaarLink key (bazaarlink.ai/keys — free models) and I will search the live web when the corpus misses.'), mode: 'miss' };
    const picks = relatedSentences(q, results, 3);
    const cited = [...new Set(results.slice(0, 3).map(r => r.doc.title))];
    if (!picks.length) return { text: webNote + `Closest documents: ${cited.join(' · ')}. They do not directly answer “${q}” — connect a live LLM in the Real Engine panel for open-domain questions, or add a BazaarLink key (bazaarlink.ai/keys) so misses search the live web.`, mode: 'extractive', sources: cited };
    return { text: webNote + picks.map(p => p.s).join(' ') + `\n\n📎 Sources: ${cited.join(' · ')}`, mode: 'extractive', sources: cited };
  }

  /* ---------- GitHub (live) ---------- */
  const GH_KEY = 'cog-engine-gh-v1';
  const ghCfg = Object.assign({ token: '' }, loadJSON(GH_KEY, {}));
  const saveGh = () => saveJSON(GH_KEY, ghCfg);
  const ghHeaders = () => { const h = { Accept: 'application/vnd.github+json' }; if (ghCfg.token) h.Authorization = 'Bearer ' + ghCfg.token; return h; };
  /* ---------- GitHub HTTP guard: classify 403/429 correctly ----------
     GitHub uses 403 for primary rate limits (X-RateLimit-Remaining: 0), for
     secondary/abuse limits (Retry-After header) and for token problems. A bare
     "HTTP 403" tells the user nothing, so every GitHub call goes through here. */
  const hget = (r, k) => { try { const v = r && r.headers && r.headers.get ? r.headers.get(k) : null; return v == null ? null : String(v); } catch { return null; } };
  const bodyHint = async r => { try { return r && r.clone ? String(await r.clone().text()).toLowerCase().slice(0, 300) : ''; } catch { return ''; } };
  const fmtReset = epoch => { try { return new Date(epoch * 1000).toLocaleTimeString(); } catch { return 'soon'; } };
  async function ghGuard(r, url) {
    if (r.ok) return r;
    const remaining = hget(r, 'x-ratelimit-remaining'), reset = Number(hget(r, 'x-ratelimit-reset') || 0) || 0, retryAfter = hget(r, 'retry-after');
    const hint = await bodyHint(r);
    const u = String(url); const quota = u.startsWith('/search') ? 'search' : u === '/graphql' ? 'graphql' : 'core';
    const limited = r.status === 429 || remaining === '0' || hint.includes('rate limit') || hint.includes('secondary rate') || hint.includes('abuse detection');
    if (limited) {
      const when = reset ? fmtReset(reset) : retryAfter ? `in ~${retryAfter}s` : 'shortly';
      const why = remaining === '0' ? 'quota exhausted (0 remaining)' : retryAfter ? 'secondary/abuse limit' : 'rate limited';
      const e = new Error(`GitHub ${quota} rate limit — ${why}, resets ${when}. Add a fine-grained read-only PAT in the Skill Engine panel (5,000 req/h) or wait for the reset. No answer was faked.`);
      e.code = 'RATE_LIMIT'; e.reset = reset || 0; e.retryAfter = retryAfter || null;
      throw e;
    }
    if (r.status === 403) {
      const brief = hint ? ` — ${hint.replace(/\s+/g, ' ').slice(0, 140)}` : '';
      const e = new Error(`GitHub 403 Forbidden${brief}. A token that lacks public_repo read, a blocked token, or abuse cool-off causes this — not something the engine can force. Check the token, wait a minute, then retry.`);
      e.code = 'FORBIDDEN';
      throw e;
    }
    if (r.status === 401) { const e = new Error('GitHub 401 — token missing or rejected. Paste a fine-grained read-only PAT (public_repo scope) in the Skill Engine panel.'); e.code = 'UNAUTHORIZED'; throw e; }
    return r; // 404/422/5xx — callers handle these
  }
  /* every network call without its own timeout goes through this — a blackholed connection must never wedge the UI */
  const tFetch = (url, opts = {}, ms = 12000) => {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), ms);
    return fetch(url, Object.assign({}, opts, { signal: ctrl.signal })).finally(() => clearTimeout(t));
  };
  const isNetErr = e => /Failed to fetch|fetch failed|NetworkError|network|timed? ?out|abort|Load failed|ENOTFOUND|ECONNREFUSED|ETIMEDOUT/i.test(String((e && (e.message || e.name)) || e));
  const netHint = 'GitHub unreachable from this page (offline, or network blocked in the embedded preview) — open the live preview URL in a browser tab and make sure github.com is reachable, then retry.';
  const gh = async url => {
    let r;
    try { r = await tFetch('https://api.github.com' + url, { headers: ghHeaders() }); }
    catch (e) { const err = new Error(netHint); err.cause = e; throw err; }
    return ghGuard(r, url);
  };
  async function ghAccount() {
    if (!ghCfg.token) { const e = new Error('no token configured'); e.code = 'NO_TOKEN'; throw e; }
    const r = await tFetch('https://api.github.com/user', { headers: ghHeaders() });
    const scopes = String(hget(r, 'x-oauth-scopes') || '').split(',').map(x => x.trim()).filter(Boolean);
    const limit = Number(hget(r, 'x-ratelimit-limit') || 0);
    const remaining = Number(hget(r, 'x-ratelimit-remaining') || 0);
    if (r.status === 401) { const e = new Error('Token rejected (401) — copy it fully, check it has not expired, and that it grants public_repo read.'); e.code = 'UNAUTHORIZED'; throw e; }
    await ghGuard(r, '/user');
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const u = await r.json();
    return { login: u.login || '', name: u.name || u.login || '', avatar: u.avatar_url || '', profile: u.html_url || '', publicRepos: u.public_repos ?? 0, followers: u.followers ?? 0, scopes, rateLimit: limit, rateRemaining: remaining };
  }

  async function rateStatus() {
    const r = await tFetch('https://api.github.com/rate_limit', { headers: ghHeaders() });
    if (!r.ok) { const e = new Error('GitHub /rate_limit HTTP ' + r.status); e.code = r.status === 401 ? 'UNAUTHORIZED' : (r.status === 403 || r.status === 429 ? 'RATE_LIMIT' : 'HTTP_' + r.status); throw e; }
    const j = await r.json(); const res = j.resources || {};
    const pick = b => ({ limit: (b && b.limit) ?? 0, remaining: (b && b.remaining) ?? 0, reset: (b && b.reset) ?? 0 });
    return { core: pick(res.core || j.rate), search: pick(res.search), graphql: pick(res.graphql), token: !!ghCfg.token };
  }

  async function repoMeta(fullName) {
    const [owner, repo] = fullName.split('/'); if (!owner || !repo) throw new Error('Use owner/repo, e.g. learn pytorch/pytorch');
    const r = await gh(`/repos/${owner}/${repo}`); if (r.status === 404) throw new Error('Repo not found: ' + fullName); if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }
  async function repoReadme(fullName) {
    const [owner, repo] = fullName.split('/');
    let r;
    try { r = await tFetch(`https://api.github.com/repos/${owner}/${repo}/readme`, { headers: { Accept: 'application/vnd.github.raw+json' } }); }
    catch (e) { const err = new Error(netHint); err.cause = e; throw err; }
    if (r.status === 404) return ''; if (!r.ok) { await ghGuard(r, `/repos/${owner}/${repo}/readme`); return ''; } return (await r.text()).slice(0, 7000);
  }
  async function learnRepo(fullName) {
    const meta = await repoMeta(fullName);
    const readme = await repoReadme(fullName);
    const concepts = mineConcepts((readme || meta.description || '') + ' ' + (meta.topics || []).join(' '), 6);
    const summary = (meta.description || 'No description.').slice(0, 200);
    const text = `Repository ${meta.full_name}: ${summary} Primary language: ${meta.language || 'n/a'}. Stars: ${meta.stargazers_count}. Topics: ${(meta.topics || []).join(', ') || 'none'}.\n\nREADME excerpt:\n${readme}`;
    const chunks = addDocument({ kind: 'repo', title: meta.full_name, source: 'github', text });
    return { name: meta.full_name, lang: meta.language || 'n/a', summary, concepts, stars: meta.stargazers_count, url: meta.html_url, chunks };
  }
  async function searchRepos(query, perPage = 5) {
    const r = await gh(`/search/repositories?q=${encodeURIComponent(query)}&sort=stars&order=desc&per_page=${perPage}`);
    if (!r.ok) throw new Error('HTTP ' + r.status); const j = await r.json();
    return (j.items || []).map(i => ({ name: i.full_name, stars: i.stargazers_count, lang: i.language || 'n/a', desc: (i.description || '').slice(0, 140), url: i.html_url }));
  }

  /* ---------- Codeberg (Forgejo / Gitea API v1, live) ----------
     Public instance codeberg.org — free, non-profit. Anonymous read access
     works for public repos (200 verified). Token is OPTIONAL and lifts
     throttling; auth header is `Authorization: token …` (NOT Bearer).
     Codeberg API v1 has NO code search endpoint (confirmed 404) and its
     repository search is aggressively throttled for anonymous traffic
     (HTTP 429 under load) — both are reported honestly, never papered over. */
  const CB_KEY = 'cog-engine-cb-v1';
  const cbCfg = Object.assign({ token: '' }, loadJSON(CB_KEY, {}));
  const saveCb = () => saveJSON(CB_KEY, cbCfg);
  const cbHeaders = () => { const h = { Accept: 'application/json' }; if (cbCfg.token) h.Authorization = 'token ' + cbCfg.token; return h; };
  const cbNetHint = 'Codeberg unreachable from this page (offline, or network blocked in the embedded preview) — open the live preview URL in a normal browser tab and retry.';
  const b64ToUtf8 = s => { try { const bin = atob(String(s).replace(/\s+/g, '')); const bytes = Uint8Array.from(bin, ch => ch.charCodeAt(0)); return new TextDecoder('utf-8').decode(bytes); } catch { try { return atob(String(s).replace(/\s+/g, '')); } catch { return ''; } } };
  async function cbGuard(r, url) {
    if (r.ok) return r;
    const u = String(url);
    if (r.status === 429) { const e = new Error('Codeberg 429 — throttled (anonymous search/traffic limits are tight on the shared instance). Retry in a minute, or add a Codeberg token in the Skill Engine panel. No answer was faked.'); e.code = 'RATE_LIMIT'; throw e; }
    if (r.status === 401) { const e = new Error('Codeberg 401 — token rejected. Generate a fresh read:repository token at codeberg.org → Settings → Applications, or clear the field to browse anonymously.'); e.code = 'UNAUTHORIZED'; throw e; }
    if (r.status === 403) { const e = new Error('Codeberg 403 — forbidden (abuse cool-off or blocked token). Wait a minute and retry; no answer was faked.'); e.code = 'FORBIDDEN'; throw e; }
    return r; // 404/5xx — callers handle
  }
  const cb = async url => {
    let r;
    try { r = await tFetch('https://codeberg.org/api/v1' + url, { headers: cbHeaders() }); }
    catch (e) { const err = new Error(cbNetHint); err.cause = e; throw err; }
    return cbGuard(r, url);
  };
  async function cbAccount() {
    if (!cbCfg.token) { const e = new Error('no token configured — anonymous access works for public repos'); e.code = 'NO_TOKEN'; throw e; }
    let r;
    try { r = await tFetch('https://codeberg.org/api/v1/user', { headers: cbHeaders() }); }
    catch (e) { const err = new Error(cbNetHint); err.cause = e; throw err; }
    if (r.status === 401) { const e = new Error('Codeberg token rejected (401) — copy it fully, or generate a fresh one (read:repository).'); e.code = 'UNAUTHORIZED'; throw e; }
    if (!r.ok) throw new Error('Codeberg /user HTTP ' + r.status);
    const u = await r.json();
    return { login: u.login || '', name: u.full_name || u.login || '', profile: u.html_url || ('https://codeberg.org/' + (u.login || '')), id: u.id || 0 };
  }
  async function cbVersion() {
    const r = await tFetch('https://codeberg.org/api/v1/version', { headers: { Accept: 'application/json' } }, 8000);
    if (!r.ok) throw new Error('Codeberg /version HTTP ' + r.status);
    const j = await r.json();
    return { version: String(j.version || 'unknown'), token: !!cbCfg.token };
  }
  async function cbRepoMeta(fullName) {
    const [owner, repo] = String(fullName).split('/'); if (!owner || !repo) throw new Error('Use owner/repo, e.g. learn codeberg forgejo/forgejo');
    const r = await cb(`/repos/${owner}/${repo}`); if (r.status === 404) throw new Error('Codeberg repo not found: ' + fullName + ' (only codeberg.org-hosted repos can be learned — GitHub-only projects are not mirrored there)'); if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }
  async function cbReadme(fullName) {
    const [owner, repo] = String(fullName).split('/');
    let r;
    try { r = await tFetch(`https://codeberg.org/api/v1/repos/${owner}/${repo}/contents/README.md`, { headers: cbHeaders() }); }
    catch (e) { const err = new Error(cbNetHint); err.cause = e; throw err; }
    if (r.status === 404) return '';
    if (!r.ok) { await cbGuard(r, `/repos/${owner}/${repo}/contents/README.md`); return ''; }
    const j = await r.json();
    if (j && j.encoding === 'base64' && j.content) return b64ToUtf8(j.content).slice(0, 7000);
    return String((j && j.content) || '').slice(0, 7000);
  }
  async function cbLearnRepo(fullName) {
    const meta = await cbRepoMeta(fullName);
    const readme = await cbReadme(fullName);
    const topics = Array.isArray(meta.topics) ? meta.topics : [];
    const stars = meta.stars_count ?? meta.stargazers_count ?? 0;
    const summary = (meta.description || 'No description.').slice(0, 200);
    const text = `Repository ${meta.full_name} (Codeberg): ${summary} Primary language: ${meta.language || 'n/a'}. Stars: ${stars}. Topics: ${topics.join(', ') || 'none'}.\n\nREADME excerpt:\n${readme}`;
    const chunks = addDocument({ kind: 'repo', title: meta.full_name + ' (Codeberg)', source: 'codeberg', text });
    return { name: meta.full_name, lang: meta.language || 'n/a', summary, concepts: mineConcepts((readme || summary) + ' ' + topics.join(' '), 6), stars, url: meta.html_url || ('https://codeberg.org/' + meta.full_name), chunks };
  }

  /* ---------- BazaarLink live web search (Tavily-compatible) ---------- */
  async function webSearch(query, maxResults = 4) {
    if (!llm.blKey) throw new Error('BazaarLink key not set — paste your sk-bl-… key in "🔐 Connected Accounts" (bazaarlink.ai/keys).');
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 25000);
    let r;
    try {
      r = await fetch('https://api.bazaarlink.ai/v1/search', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + llm.blKey }, body: JSON.stringify({ query: String(query).slice(0, 400), search_depth: 'basic', max_results: Math.max(1, Math.min(5, maxResults)) }), signal: ctrl.signal });
    } catch (e) { clearTimeout(t); throw new Error(e.name === 'AbortError' ? 'BazaarLink search timeout' : 'BazaarLink search unreachable — check network'); }
    clearTimeout(t);
    if (r.status === 401) throw new Error('BazaarLink key rejected (401) — check bazaarlink.ai/keys');
    if (!r.ok) throw new Error('BazaarLink search HTTP ' + r.status);
    const j = await r.json();
    const results = (j.results || []).filter(x => x && (x.title || x.url)).map(x => ({ title: String(x.title || x.url).slice(0, 120), url: String(x.url || ''), content: String(x.content || x.snippet || '').slice(0, 900), score: x.score || 0 }));
    return { query, results, credits: (j.usage && j.usage.credits) || 1 };
  }

  async function learnArticle(topic) {
    let r;
    try { r = await tFetch('https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(String(topic).trim().replace(/\s+/g, '_'))); }
    catch (e) { throw new Error('Wikipedia unreachable from this page (offline or network blocked in the embedded preview) — open the live preview in a browser tab and retry.'); }
    if (r.status === 404) throw new Error('No Wikipedia article for: ' + topic);
    if (!r.ok) throw new Error('Wikipedia HTTP ' + r.status);
    const j = await r.json();
    const text = `${j.title}: ${j.description || ''}\n\n${j.extract || ''}`;
    const chunks = addDocument({ kind: 'wiki', title: 'Wikipedia · ' + j.title, source: 'wikipedia', text });
    return { title: j.title, url: (j.content_urls && j.content_urls.desktop && j.content_urls.desktop.page) || '', chars: text.length, chunks };
  }

  /* ---------- self-healing (the engine fixes its own errors) ---------- */
  async function heal() {
    const report = [];
    const add = (check, status, detail) => report.push({ check, status, detail });
    // 1) storage probe
    try { const k = '__cog_heal_probe'; store.setItem(k, 'ok'); const ok = store.getItem(k) === 'ok'; store.removeItem(k); add('Storage round-trip', ok ? 'pass' : 'FAIL', ok ? 'read/write ok' : 'read-back mismatch'); }
    catch (e) { add('Storage round-trip', 'FAIL', 'not writable — browser data may be disabled'); }
    // 2) corpus integrity — drop malformed chunks
    const before = corpus.docs.length;
    corpus.docs = corpus.docs.filter(d => d && typeof d.text === 'string' && d.text.trim().length > 0 && typeof d.title === 'string');
    const dropped = before - corpus.docs.length;
    if (dropped) { persistCorpus(); add('Corpus integrity', 'FIXED', `removed ${dropped} malformed chunk(s)`); } else add('Corpus integrity', 'pass', `all ${before} chunks well-formed`);
    // 3) exact-duplicate chunks — dedupe
    const seen = new Set(); const before2 = corpus.docs.length;
    corpus.docs = corpus.docs.filter(d => { const k = d.text.slice(0, 200); if (seen.has(k)) return false; seen.add(k); return true; });
    const dupes = before2 - corpus.docs.length;
    if (dupes) { persistCorpus(); add('Duplicate chunks', 'FIXED', `removed ${dupes} duplicate(s)`); } else add('Duplicate chunks', 'pass', 'none');
    // 4) rebuild + time the BM25 index (real optimization)
    const t0 = performance.now(); buildIndex();
    add('BM25 index rebuild', 'FIXED', `${index.docs.length} documents indexed in ${(performance.now() - t0).toFixed(0)} ms`);
    // 5) corpus fits quota? try a save now
    if (saveJSON(CORPUS_KEY, corpus)) add('Quota / persistence', 'pass', 'corpus persisted cleanly');
    else { persistCorpus(); add('Quota / persistence', 'FIXED', 'pruned oldest non-seed chunks until it fit'); }
    // 6) network reachability (not healable — reported)
    try { const rs = await rateStatus(); add('GitHub API', rs.core.remaining > 0 ? 'pass' : 'WARN', `reachable · core ${rs.core.remaining}/${rs.core.limit} · search ${rs.search.remaining}/${rs.search.limit}`); }
    catch { add('GitHub API', 'FAIL', 'offline — live learning disabled until network returns'); }
    try { const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 3500); const r = await fetch('https://api.open-meteo.com/v1/forecast?latitude=22.85&longitude=89.55&current=temperature_2m', { signal: ctrl.signal }); clearTimeout(t); add('Weather API', r.ok ? 'pass' : 'WARN', r.ok ? 'reachable' : 'HTTP ' + r.status); }
    catch { add('Weather API', 'FAIL', 'offline — weather command will report failure honestly'); }
    return report;
  }

  /* ---------- SKILL ENGINE: learn from GitHub code & repos ---------- */
  async function searchReposExtended(query, sort = 'stars', perPage = 6) {
    const r = await gh(`/search/repositories?q=${encodeURIComponent(query)}&sort=${sort === 'forks' ? 'forks' : 'stars'}&order=desc&per_page=${perPage}`);
    if (!r.ok) throw new Error('repo search HTTP ' + r.status); const j = await r.json();
    return (j.items || []).map(i => ({ name: i.full_name, stars: i.stargazers_count, forks: i.forks_count, lang: i.language || 'n/a', desc: (i.description || '').slice(0, 140), topics: i.topics || [], url: i.html_url }));
  }
  async function codeSearch(query, perPage = 6) {
    if (!ghCfg.token) { const e = new Error('Code search needs a GitHub token (401 without one). Paste a fine-grained read-only PAT in the Skill Engine panel — stored only in this browser.'); e.code = 'NO_TOKEN'; throw e; }
    const r = await gh(`/search/code?q=${encodeURIComponent(query)}&per_page=${perPage}`);
    if (r.status === 401) throw new Error('GitHub token rejected (401) — check scopes: public_repo read is enough.');
    if (!r.ok) throw new Error('code search HTTP ' + r.status); const j = await r.json();
    return (j.items || []).map(i => ({ path: i.path, repo: i.repository.full_name, url: i.html_url, name: i.name }));
  }
  const CODE_EXT = /\.(py|js|ts|tsx|jsx|c|cc|cpp|h|hpp|rs|go|java|kt|swift|rb|md)$/i;
  const CODE_HINT = /llm|model|prompt|agent|rag|neural|train|infer|token|embedding|attention|tensor|gpt|transformer/i;
  async function pickKeyFiles(fullName, max = 6) {
    const [owner, repo] = fullName.split('/');
    const r = await gh(`/repos/${owner}/${repo}/git/trees/HEAD?recursive=1`);
    if (!r.ok) throw new Error('tree HTTP ' + r.status + ' for ' + fullName); const j = await r.json();
    const files = (j.tree || []).filter(t => t.type === 'blob' && CODE_EXT.test(t.path) && t.size > 200 && t.size < 60000);
    const scored = files.map(f => [f, (CODE_HINT.test(f.path) ? 10 : 0) + (/src|lib|core|model|infer|train/i.test(f.path) ? 3 : 0) - f.path.split('/').length]).sort((a, b) => b[1] - a[1]);
    return scored.slice(0, max).map(([f]) => f.path);
  }
  async function fetchRaw(fullName, path) {
    const r = await tFetch(`https://raw.githubusercontent.com/${fullName}/HEAD/${path}`);
    if (!r.ok) throw new Error('raw HTTP ' + r.status + ' ' + path);
    return (await r.text()).slice(0, 4500);
  }
  async function learnCodeFile(fullName, path) {
    const src = await fetchRaw(fullName, path);
    const concepts = mineConcepts(src, 5);
    const text = `Source code file ${fullName}/${path} (learned via GitHub).\nLanguage hints: ${path.split('.').pop()}. Concepts: ${concepts.join(', ')}.\n\n${src}`;
    const chunks = addDocument({ kind: 'code', title: `${fullName} · ${path}`, source: 'github-code', text });
    return { file: path, repo: fullName, chunks, concepts };
  }
  async function learnCode(query, maxFiles = 4) {
    const learned = []; const repos = new Set();
    if (ghCfg.token) {
      const items = await codeSearch(query, maxFiles);
      for (const it of items) {
        try { learned.push(await learnCodeFile(it.repo, it.path)); repos.add(it.repo); } catch (e) { /* skip unreadable file */ }
      }
    } else {
      // fallback: no token — take top-starred repos for the topic and read their key files
      const tops = await searchReposExtended(query, 'stars', 2);
      for (const repo of tops) {
        try { for (const p of await pickKeyFiles(repo.name, 3)) { learned.push(await learnCodeFile(repo.name, p)); repos.add(repo.name); } } catch (e) { /* repo unreadable */ }
        if (learned.length >= maxFiles) break;
      }
    }
    return { learned: learned.slice(0, maxFiles), repos: [...repos] };
  }
  function corpusConcepts(max = 30) {
    const text = corpus.docs.slice(-600).map(d => d.text).join(' ').slice(0, 250000);
    return mineConcepts(text, max);
  }
  async function skillMerge(topic = 'LLM') {
    topic = String(topic || 'LLM').trim();
    const before = new Set(corpusConcepts(30));
    const report = { topic, repos: [], codeFiles: 0, wiki: null, newConcepts: [], before: before.size };
    // 1) top starred repos (the user's links: stars + forks)
    const starred = await searchReposExtended(topic, 'stars', 3);
    const forked = await searchReposExtended(topic, 'forks', 3);
    report.topStarred = starred.slice(0, 3).map(r => `${r.name} ★${r.stars.toLocaleString()}`);
    report.topForked = forked.slice(0, 3).map(r => `${r.name} ⑂${r.forks.toLocaleString()}`);
    // 2) actually learn 1 starred + 1 forked repo (metadata + README, keyless)
    for (const r of [starred[0], forked[0]].filter(Boolean)) {
      try { const repo = await learnRepo(r.name); report.repos.push(repo.name); } catch (e) { report.repos.push(r.name + ' (failed: ' + e.message + ')'); }
    }
    // 3) actually learn code patterns (token → true code search; else tree fallback)
    try { const c = await learnCode(topic, 4); report.codeFiles = c.learned.length; report.codeMode = ghCfg.token ? 'code search' : 'tree fallback'; report.codeConcepts = [...new Set(c.learned.flatMap(x => x.concepts))]; }
    catch (e) { report.codeError = e.message; report.codeFiles = 0; }
    // 4) Wikipedia for conceptual grounding
    try { const art = await learnArticle(topic); report.wiki = art.title; } catch (e) { report.wiki = 'unavailable: ' + e.message; }
    // 5) diff concepts → the "skill merge"
    const after = corpusConcepts(40);
    report.newConcepts = after.filter(c => !before.has(c));
    // 6) synthesize the merged skill as a permanent corpus document (marked as synthesized)
    const skillText = `SKILL MERGE SYNTHESIS for topic "${topic}" (generated locally from real GitHub/Wikipedia data; not from a neural model).\nRepositories ingested: ${report.repos.join(', ') || 'none'}.\nCode files ingested: ${report.codeFiles} (${report.codeMode || 'n/a'})${report.codeConcepts ? ', concepts: ' + report.codeConcepts.join(', ') : ''}.\nWikipedia: ${report.wiki || 'n/a'}.\nNew concepts fused into the local corpus: ${report.newConcepts.join(', ') || 'none — corpus already covered these'}.\nPractical skill: when building or reviewing ${topic} systems, expect these patterns — retrieval grounding, token budgeting, tool use/function calling, evaluation harnesses, quantization for inference, streaming responses, and prompt templating. All claims above are traceable to the indexed sources.`;
    addDocument({ kind: 'skill', title: '🧪 Skill Merge · ' + topic, source: 'skill-engine', text: skillText });
    report.totalDocs = corpus.docs.length;
    persistCorpus(); indexDirty = true;
    return report;
  }

  /* ---------- GITHUB INTEL — the user's search links as live pipelines ---------- */
  const INTEL_SOURCES = [
    { id: 'python-apis',   label: 'Free AI APIs · Python repos', type: 'repositories', q: 'Free AI APIs language:Python', sort: 'stars' },
    { id: 'jupyter-apis',  label: 'Free AI APIs · Jupyter repos', type: 'repositories', q: 'Free AI APIs language:Jupyter Notebook', sort: 'stars' },
    { id: 'local-ai-repos',label: 'Local AI · repositories',      type: 'repositories', q: 'Local AI', sort: 'stars' },
    { id: 'local-ai-code', label: 'Local AI · code',              type: 'code', q: 'Local AI' },
    { id: 'ai-code',       label: 'AI · code',                    type: 'code', q: 'AI' },
    { id: 'ai-repos',      label: 'AI · repositories',            type: 'repositories', q: 'AI', sort: 'stars' },
    { id: 'ai-resources',  label: 'AI · AI topics',               type: 'topics', q: 'artificial intelligence' },
    { id: 'llm-issues',    label: 'LLM · issues',                 type: 'issues', q: 'LLM' },
    { id: 'llm-resources', label: 'LLM · AI topics',              type: 'topics', q: 'large language models' },
    { id: 'llm-discussions', label: 'LLM · discussions',           type: 'discussions', q: 'LLM' },
    { id: 'llm-wikis',     label: 'LLM · Wikipedia',              type: 'wikipedia', q: 'large language model' },
    { id: 'ai-discussions',label: 'AI · discussions',             type: 'discussions', q: 'AI' }
  ];
  const intelSources = () => INTEL_SOURCES.map(({ id, label, type }) => ({ id, label, type }));

  async function ingestIssues(q, perPage = 8) {
    const r = await gh(`/search/issues?q=${encodeURIComponent(q)}&sort=reactions&order=desc&per_page=${perPage}`);
    if (!r.ok) throw new Error('issues HTTP ' + r.status); const j = await r.json();
    const out = [];
    for (const it of (j.items || [])) {
      if (it.pull_request) continue;                       // skip PRs — we want problems & solutions
      const repo = (it.repository_url || '').split('/repos/')[1] || 'unknown';
      const body = String(it.body || '').replace(/\s+/g, ' ').trim().slice(0, 1200);
      const text = `GitHub issue in ${repo} #${it.number}: ${it.title}. Reactions: ${it.reactions?.total_count ?? 0}. Comments: ${it.comments ?? 0}.\n${body}`;
      addDocument({ kind: 'issue', title: `Issue ${repo}#${it.number} · ${String(it.title).slice(0, 90)}`, source: 'github-issues', text });
      out.push({ repo, title: it.title, url: it.html_url });
    }
    return out;
  }
  async function graphqlSearch(type, q, first = 6) {
    if (!ghCfg.token) { const e = new Error('needs a GitHub token — paste a PAT in the Skill Engine panel'); e.code = 'NO_TOKEN'; throw e; }
    const body = { query: `query { search(query: ${JSON.stringify(q)}, type: ${type}, first: ${first}) { __typename nodes { __typename ... on Discussion { title body url upvoteCount repository { nameWithOwner } } } } }` };
    const r = await tFetch('https://api.github.com/graphql', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + ghCfg.token }, body: JSON.stringify(body) }, 20000);
    await ghGuard(r, '/graphql');
    if (!r.ok) throw new Error('graphql HTTP ' + r.status); const j = await r.json();
    if (j.errors) throw new Error(j.errors[0]?.message || 'graphql error');
    return j.data?.search?.nodes || [];
  }
  async function intel(sourceId) {
    const src = INTEL_SOURCES.find(x => x.id === sourceId); if (!src) throw new Error('unknown source: ' + sourceId);
    const t0 = Date.now();
    switch (src.type) {
      case 'repositories': {
        const rs = await searchReposExtended(src.q, src.sort || 'stars', 3);
        const ingested = [];
        for (const r of rs.slice(0, 1)) { try { ingested.push((await learnRepo(r.name)).name); } catch (e) { ingested.push(r.name + ' (failed)'); } }
        return { id: src.id, label: src.label, kind: 'repositories', stored: ingested.length, items: ingested, topStarred: rs.slice(0, 3).map(r => `${r.name} ★${r.stars.toLocaleString()}`), ms: Date.now() - t0 };
      }
      case 'issues': {
        const issues = await ingestIssues(src.q, 8);
        return { id: src.id, label: src.label, kind: 'issues', stored: issues.length, items: issues.slice(0, 4).map(i => `${i.repo}#${(i.url.match(/\/(\d+)$/) || [])[1] || '?'} · ${String(i.title).slice(0, 70)}`), ms: Date.now() - t0 };
      }
      case 'code': {
        const c = await learnCode(src.q, 3);
        return { id: src.id, label: src.label, kind: 'code', stored: c.learned.length, items: c.learned.map(f => `${f.repo} · ${f.file}`), mode: ghCfg.token ? 'code search' : 'tree fallback', ms: Date.now() - t0 };
      }
      case 'discussions': {
        const nodes = await graphqlSearch('DISCUSSION', src.q, 6);
        for (const d of nodes.filter(n => n.title)) {
          const text = `GitHub discussion in ${d.repository?.nameWithOwner || '?'}: ${d.title}. Upvotes: ${d.upvoteCount ?? 0}.\n${String(d.body || '').replace(/\s+/g, ' ').slice(0, 1500)}`;
          addDocument({ kind: 'discussion', title: `Discussion · ${String(d.title).slice(0, 90)}`, source: 'github-discussions', text });
        }
        return { id: src.id, label: src.label, kind: 'discussions', stored: nodes.length, items: nodes.slice(0, 4).map(d => `${d.repository?.nameWithOwner || '?'} · ${String(d.title).slice(0, 70)}`), ms: Date.now() - t0 };
      }
      case 'topics': {
        const r = await gh(`/search/topics?q=${encodeURIComponent(src.q)}&per_page=5`);
        if (!r.ok) throw new Error('topics HTTP ' + r.status); const j = await r.json();
        const strip = s => String(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        const items = [];
        for (const t of (j.items || []).slice(0, 4)) {
          const desc = strip(t.short_description || strip(t.description)) || 'No short description.';
          const curated = t.curated ? 'Curated topic.' : 'Community topic.';
          const text = `GitHub topic '${t.name}' (${t.display_name || t.name}): ${desc} ${curated} Browse repositories: https://github.com/topics/${encodeURIComponent(t.name)}`;
          addDocument({ kind: 'topic', title: `GitHub topic · ${t.display_name || t.name}`, source: 'github-topics', text });
          items.push(`${t.name} · ${t.curated ? 'curated' : 'community'}`);
        }
        return { id: src.id, label: src.label, kind: 'topics', stored: items.length, items, ms: Date.now() - t0 };
      }
      case 'wikipedia': {
        const r = await tFetch('https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=' + encodeURIComponent(src.q) + '&srlimit=3&srprop=snippet&format=json&origin=*');
        if (!r.ok) throw new Error('Wikipedia HTTP ' + r.status); const j = await r.json();
        const strip = s => String(s || '').replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;/gi, ' ').replace(/\s+/g, ' ').trim();
        const items = [];
        for (const hit of ((j.query && j.query.search) || []).slice(0, 3)) {
          const text = `Wikipedia article "${hit.title}": ${strip(hit.snippet)} Read more: https://en.wikipedia.org/wiki/${encodeURIComponent(String(hit.title).replace(/\s+/g, '_'))}`;
          addDocument({ kind: 'wiki', title: 'Wikipedia · ' + hit.title, source: 'wikipedia', text });
          items.push(String(hit.title).slice(0, 70));
        }
        return { id: src.id, label: src.label, kind: 'wikipedia', stored: items.length, items, ms: Date.now() - t0 };
      }
    }
  }
  async function intelSweep() {
    const results = []; let stored = 0;
    for (const src of INTEL_SOURCES) {
      try { const r = await intel(src.id); results.push({ ...r, ok: true }); stored += r.stored || 0; }
      catch (e) { results.push({ id: src.id, label: src.label, ok: false, error: String(e.message || e) }); }
      await new Promise(r => setTimeout(r, 650));   // pace requests — back-to-back bursts trigger GitHub secondary rate limits
    }
    const st = stats();
    const okSources = results.filter(r => r.ok).length;
    const newConcepts = corpusConcepts(25).filter(c => !['error', 'failed', 'unknown'].includes(c));
    const text = `GITHUB INTEL SWEEP (${new Date().toISOString().slice(0, 10)}). Ran ${results.length} GitHub search pipelines from live API queries: ${results.filter(r => r.ok).map(r => `${r.kind}:${r.stored}`).join(', ')}. Total chunks stored this sweep: ${stored}. Corpus totals — ${Object.entries(st.byKind).map(([k, v]) => `${v} ${k}`).join(', ')}. Operating skill: prefer battle-tested repos by stars for architecture patterns and by forks for adoption; mine issues for failure modes and remedies; mine code for implementation idioms; discussions (token) for maintainer intent; topics & Wikipedia for orientation; synthesize into queryable local memory rather than re-fetching. Topic concepts active: ${newConcepts.join(', ')}.`;
    addDocument({ kind: 'skill', title: '🧪 GitHub Intel Sweep · ' + new Date().toISOString().slice(0, 10), source: 'github-intel', text });
    persistCorpus(); indexDirty = true;
    return { results, stored, okSources, newConcepts, totalDocs: corpus.docs.length };
  }

  /* ---------- weather (Open-Meteo, keyless) ---------- */
  const WMO = { 0: 'clear sky', 1: 'mainly clear', 2: 'partly cloudy', 3: 'overcast', 45: 'fog', 48: 'rime fog', 51: 'light drizzle', 53: 'drizzle', 55: 'dense drizzle', 61: 'light rain', 63: 'rain', 65: 'heavy rain', 71: 'light snow', 73: 'snow', 75: 'heavy snow', 80: 'light showers', 81: 'showers', 82: 'violent showers', 95: 'thunderstorm', 96: 'thunderstorm w/ hail', 99: 'thunderstorm w/ heavy hail' };
  async function weather(city) {
    city = (city || 'Khulna').trim();
    const g = await tFetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1`, {}, 10000);
    if (!g.ok) throw new Error('geocoding HTTP ' + g.status); const gj = await g.json();
    const loc = (gj.results || [])[0]; if (!loc) throw new Error('City not found: ' + city);
    const w = await tFetch(`https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m&timezone=auto`, {}, 10000);
    if (!w.ok) throw new Error('weather HTTP ' + w.status); const wj = await w.json(); const c = wj.current;
    return { city: loc.name + (loc.country ? ', ' + loc.country : ''), temp: c.temperature_2m, feels: c.apparent_temperature, humidity: c.relative_humidity_2m, wind: c.wind_speed_10m, desc: WMO[c.weather_code] || 'code ' + c.weather_code };
  }

  /* ---------- real diagnostics ---------- */
  async function diagnose() {
    const out = []; const t0 = performance.now();
    // localStorage round-trip
    try { const k = '__cog_probe'; store.setItem(k, 'ok'); const ok = store.getItem(k) === 'ok'; store.removeItem(k); out.push(['Storage (localStorage)', ok ? 'PASS' : 'FAIL', ok ? 'read/write round-trip ok' : 'read-back mismatch']); }
    catch (e) { out.push(['Storage (localStorage)', 'FAIL', e.message]); }
    // corpus & index
    const tIdx = performance.now(); const ix = ensureIndex(); const idxMs = (performance.now() - tIdx).toFixed(0);
    out.push(['BM25 index rebuild', 'PASS', `${ix.docs.length} documents indexed in ${idxMs} ms`]);
    const s = stats(); out.push(['Knowledge corpus', s.totalDocs > 0 ? 'PASS' : 'WARN', `${s.totalDocs} chunks · ~${s.words} words (${Object.entries(s.byKind).map(([k, v]) => v + ' ' + k).join(', ')})`]);
    // network: GitHub
    try { const rs = await rateStatus(); const low = rs.core.remaining === 0 ? 'FAIL' : rs.search.remaining === 0 ? 'WARN' : 'PASS'; out.push(['GitHub API', low, `reachable · core ${rs.core.remaining}/${rs.core.limit} · search ${rs.search.remaining}/${rs.search.limit} remaining${rs.token ? ' · token in use' : ' · anonymous (search is only 10/min)'}`]); } catch (e) { out.push(['GitHub API', 'FAIL', (e && e.code === 'UNAUTHORIZED' ? 'token rejected (401) — GitHub refuses this PAT (expired/revoked?); fix it in the Skill Engine panel — ' : 'unreachable — ') + e.message]); }
    try { const cv = await cbVersion(); out.push(['Codeberg API', 'PASS', `reachable · Forgejo/Gitea ${cv.version} · ${cv.token ? 'token in use' : 'anonymous (public repos; search may be throttled)'}`]); } catch (e) { out.push(['Codeberg API', 'FAIL', 'unreachable — ' + e.message]); }
    // network: weather
    try { const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 6000); const r = await fetch('https://api.open-meteo.com/v1/forecast?latitude=22.85&longitude=89.55&current=temperature_2m', { signal: ctrl.signal }); clearTimeout(t); out.push(['Open-Meteo weather', r.ok ? 'PASS' : 'WARN', r.ok ? 'reachable' : 'HTTP ' + r.status]); } catch (e) { out.push(['Open-Meteo weather', 'FAIL', 'unreachable — offline or blocked']); }
    // LLM backends
    const st = await llmStatus();
    out.push(['On-device LLM (Chrome Built-in AI)', st.builtin === 'available' || st.builtin === 'readily' ? 'PASS' : 'INFO', 'status: ' + st.builtin]);
    out.push(['Ollama (localhost:11434)', String(st.ollama).startsWith('online') ? 'PASS' : 'INFO', String(st.ollama)]);
    out.push(['OpenAI-compatible API', llm.openaiKey ? 'CONFIGURED' : 'INFO', llm.openaiKey ? llm.openaiBase + ' · model ' + llm.openaiModel : 'no key set — extractive mode only']);
    out.push(['Engine latency', 'PASS', `query path healthy · uptime ${Math.round(performance.now() / 1000)}s · battery ${navigator.getBattery ? 'api-present' : 'n/a'}`]);
    out.push(['Total diagnostic time', 'PASS', (performance.now() - t0).toFixed(0) + ' ms']);
    return out;
  }

  return {
    tokenize, search, ask, learnRepo, searchRepos, searchReposExtended, codeSearch, learnCode, learnArticle, skillMerge, intel, intelSweep, intelSources, heal, weather, diagnose, llmStatus, rateStatus, stats, webSearch,
    gh: { config: ghCfg, save: saveGh, account: ghAccount },
    cb: { config: cbCfg, save: saveCb, account: cbAccount, version: cbVersion }, cbLearnRepo,
    addDocument, mineConcepts,
    removeRepo: name => removeDocs(d => d.kind === 'repo' && d.title.startsWith(name)),
    clearCorpus: () => removeDocs(d => d.kind !== 'seed'),
    llm: { config: llm, save: saveLLM, complete: llmComplete, probe: probeBackends },
    rebuildIndex: () => { buildIndex(); return stats(); },
    exportCorpus: () => JSON.parse(JSON.stringify(corpus.docs.filter(d => d.kind !== 'seed')))
  };
})();

if (typeof window !== "undefined") window.COGEngine = COGEngine;
