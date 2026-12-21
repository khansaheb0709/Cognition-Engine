/* COG-AI math engine — REAL computation, no canned answers.
   Standard + higher math: arithmetic parser (precedence, ^, !, %, implicit multiplication),
   symbolic differentiation (chain/power/product/quotient rules with simplification),
   numeric definite integration (Simpson), Taylor series via symbolic nth derivatives,
   equation solving (exact quadratic, numeric Newton elsewhere), 2–3 variable linear systems,
   matrix algebra (det/inverse/trace/transpose/multiply/rank), exact bigint number theory
   (gcd/lcm/factorize/modpow/modinv/nCr/nPr/factorial) and statistics.
   Angle unit: RADIANS. log = base 10, ln = natural log.
   Dual export: window.COG_MATH (browser) · module.exports (node, for tests). */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.COG_MATH = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  /* ---------- constants ---------- */
  const CONSTANTS = { pi: Math.PI, e: Math.E, tau: Math.PI * 2, phi: (1 + Math.sqrt(5)) / 2, inf: Infinity };

  /* ---------- tokenizer ---------- */
  function tokenize(src) {
    const tokens = []; let i = 0;
    const isDigit = ch => ch >= '0' && ch <= '9';
    while (i < src.length) {
      const ch = src[i];
      if (/\s/.test(ch)) { i++; continue; }
      if (isDigit(ch) || (ch === '.' && isDigit(src[i + 1]))) {
        let j = i, num = '';
        while (j < src.length && isDigit(src[j])) num += src[j++];
        if (src[j] === '.') { num += '.'; j++; while (j < src.length && isDigit(src[j])) num += src[j++]; }
        if (src[j] === 'e' || src[j] === 'E') {
          let k = j + 1; if (src[k] === '+' || src[k] === '-') k++;
          if (isDigit(src[k])) { num += src.slice(j, k); while (k < src.length && isDigit(src[k])) num += src[k++]; j = k; }
        }
        tokens.push({ t: 'num', v: parseFloat(num) }); i = j; continue;
      }
      if (/[A-Za-z_]/.test(ch)) {
        let j = i, id = ''; while (j < src.length && /[A-Za-z0-9_]/.test(src[j])) id += src[j++];
        tokens.push({ t: 'id', v: id }); i = j; continue;
      }
      if ('+-*/^%!,()='.includes(ch)) { tokens.push({ t: ch }); i++; continue; }
      throw new Error(`Unexpected character “${ch}”`);
    }
    // implicit multiplication: 2x · 2(x+1) · (x+1)(x+2) · )( · x sin(y) etc. (an id before “(” is a call, not a product)
    const out = [];
    for (const cur of tokens) {
      const prev = out[out.length - 1];
      if (prev) {
        const prevOk = prev.t === 'num' || prev.t === 'id' || prev.t === ')' || prev.t === '!';
        const curOk = cur.t === 'num' || cur.t === 'id' || cur.t === '(';
        if (prevOk && curOk && !(prev.t === 'id' && cur.t === '(')) out.push({ t: '*' });
      }
      out.push(cur);
    }
    return out;
  }

  /* ---------- parser (precedence climbing, right-assoc ^) ---------- */
  function parse(src) {
    const tokens = tokenize(src); let pos = 0;
    const peek = () => tokens[pos];
    const nextTok = () => tokens[pos++];
    const expect = t => { const tk = nextTok(); if (!tk || tk.t !== t) throw new Error(`Expected “${t}”`); return tk; };
    function parseExpr() { let node = parseTerm(); while (peek() && (peek().t === '+' || peek().t === '-')) { const op = nextTok().t; node = { t: 'bin', op, l: node, r: parseTerm() }; } return node; }
    function parseTerm() { let node = parseFactor(); while (peek() && ['*', '/', '%'].includes(peek().t)) { const op = nextTok().t; node = { t: 'bin', op, l: node, r: parseFactor() }; } return node; }
    function parseFactor() {
      if (peek() && (peek().t === '-' || peek().t === '+')) { const op = nextTok().t; const a = parseFactor(); return op === '-' ? { t: 'un', a } : a; }
      let node = parsePostfix();
      if (peek() && peek().t === '^') { nextTok(); node = { t: 'bin', op: '^', l: node, r: parseFactor() }; }
      return node;
    }
    function parsePostfix() { let node = parsePrimary(); while (peek() && peek().t === '!') { nextTok(); node = { t: 'call', name: 'fac', args: [node] }; } return node; }
    function parsePrimary() {
      const tk = nextTok();
      if (!tk) throw new Error('Unexpected end of input');
      if (tk.t === 'num') return { t: 'num', v: tk.v };
      if (tk.t === '(') { const node = parseExpr(); expect(')'); return node; }
      if (tk.t === 'id') {
        const name = tk.v;
        if (peek() && peek().t === '(') {
          nextTok(); const args = [];
          if (peek() && peek().t !== ')') { args.push(parseExpr()); while (peek() && peek().t === ',') { nextTok(); args.push(parseExpr()); } }
          expect(')');
          return { t: 'call', name: name.toLowerCase(), args };
        }
        const low = name.toLowerCase();
        if (CONSTANTS[low] !== undefined) return { t: 'const', name: low, v: CONSTANTS[low] };
        return { t: 'var', name };
      }
      throw new Error(`Unexpected “${tk.t}”`);
    }
    const ast = parseExpr();
    if (pos !== tokens.length) throw new Error('Unexpected trailing input');
    return ast;
  }

  /* ---------- functions ---------- */
  const factorialNumber = n => {
    if (!Number.isFinite(n)) throw new Error('fac needs a finite number');
    if (n < 0 || Math.floor(n) !== n) throw new Error('fac is only defined for non-negative integers');
    if (n > 170) return Infinity;
    let f = 1; for (let k = 2; k <= n; k++) f *= k; return f;
  };
  const gcdNum = (a, b) => { a = Math.abs(Math.trunc(a)); b = Math.abs(Math.trunc(b)); while (b) { const t = a % b; a = b; b = t; } return a; };
  const FUNCS = {
    sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
    sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh, asinh: Math.asinh, acosh: Math.acosh, atanh: Math.atanh,
    sec2: u => 1 / (Math.cos(u) * Math.cos(u)),
    sqrt: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs, exp: Math.exp,
    ln: Math.log, log: Math.log10, log2: Math.log2, log10: Math.log10,
    floor: Math.floor, ceil: Math.ceil, round: Math.round, sign: Math.sign,
    min: (...a) => Math.min(...a), max: (...a) => Math.max(...a),
    pow: (a, b) => Math.pow(a, b), mod: (a, b) => ((a % b) + b) % b, gcd: gcdNum,
    fac: factorialNumber
  };

  const evalAst = (ast, env) => {
    switch (ast.t) {
      case 'num': return ast.v;
      case 'const': return ast.v;
      case 'var': { const v = env[ast.name]; if (v === undefined) throw new Error(`Unknown variable “${ast.name}” — assign it first (e.g. ${ast.name} = 3)`); return v; }
      case 'un': return -evalAst(ast.a, env);
      case 'bin': {
        const l = evalAst(ast.l, env), r = evalAst(ast.r, env);
        switch (ast.op) {
          case '+': return l + r; case '-': return l - r; case '*': return l * r;
          case '/': if (r === 0) throw new Error('Division by zero'); return l / r;
          case '%': if (r === 0) throw new Error('Modulo by zero'); return ((l % r) + r) % r;
          case '^': { const v = Math.pow(l, r); if (Number.isNaN(v)) throw new Error('NaN from power (negative base with fractional exponent?)'); return v; }
        }
        throw new Error('Unknown operator ' + ast.op);
      }
      case 'call': {
        const fn = FUNCS[ast.name]; if (!fn) throw new Error(`Unknown function “${ast.name}”`);
        const args = ast.args.map(a => evalAst(a, env));
        if (args.some(Number.isNaN)) throw new Error('NaN in function argument');
        return fn(...args);
      }
    }
    throw new Error('Bad AST node');
  };

  /* ---------- simplifier ---------- */
  const isNum = (n, v) => n && (n.t === 'num' || n.t === 'const') && (v === undefined || n.v === v);
  const num = v => ({ t: 'num', v });
  function simp(n) {
    if (!n) return n;
    if (n.t === 'un') { const a = simp(n.a); if (a.t === 'un') return simp(a.a); if (isNum(a)) return num(-a.v); return { t: 'un', a }; }
    if (n.t === 'bin') {
      const l = simp(n.l), r = simp(n.r);
      if (isNum(l) && isNum(r)) {
        switch (n.op) { case '+': return num(l.v + r.v); case '-': return num(l.v - r.v); case '*': return num(l.v * r.v); case '/': if (r.v !== 0) return num(l.v / r.v); break; case '%': if (r.v !== 0) return num(((l.v % r.v) + r.v) % r.v); break; case '^': { const v = Math.pow(l.v, r.v); if (Number.isFinite(v)) return num(+v.toPrecision(15)); break; } }
      }
      if (n.op === '+') { if (isNum(l, 0)) return r; if (isNum(r, 0)) return l; }
      if (n.op === '-') { if (isNum(r, 0)) return l; if (isNum(l, 0)) return { t: 'un', a: r }; if (JSON.stringify(l) === JSON.stringify(r)) return num(0); }
      if (n.op === '*') { if (isNum(l, 0) || isNum(r, 0)) return num(0); if (isNum(l, 1)) return r; if (isNum(r, 1)) return l; }
      if (n.op === '/') { if (isNum(l, 0)) return num(0); if (isNum(r, 1)) return l; }
      if (n.op === '%') { if (isNum(l, 0)) return num(0); }
      if (n.op === '^') { if (isNum(r, 0)) return num(1); if (isNum(r, 1)) return l; if (isNum(l, 1)) return num(1); if (isNum(l, 0)) return num(0); }
      return { t: 'bin', op: n.op, l, r };
    }
    if (n.t === 'call') {
      const args = n.args.map(simp);
      if (args.every(a => isNum(a)) && FUNCS[n.name] && n.name !== 'sec2') {
        try { const v = FUNCS[n.name](...args.map(a => a.v)); if (Number.isFinite(v)) return num(v); } catch { /* keep symbolic */ }
      }
      return { t: 'call', name: n.name, args };
    }
    return n;
  }

  /* ---------- pretty printer ---------- */
  const PREC = { '+': 10, '-': 10, '*': 20, '/': 20, '%': 20, '^': 40 };
  function printAst(n, parentPrec = 0) {
    let out, prec = 100;
    if (n.t === 'const') { out = n.name; prec = 100; }
    else if (isNum(n)) { out = String(+n.v.toPrecision(12)); prec = 100; }
    else if (n.t === 'var') out = n.name;
    else if (n.t === 'un') { out = '-' + printAst(n.a, 30); prec = 30; }
    else if (n.t === 'bin') {
      prec = PREC[n.op] || 10;
      const rightPrec = n.op === '^' ? prec : prec + 0.1; // left-assoc: right child needs slightly higher prec
      const l = printAst(n.l, prec), r = printAst(n.r, rightPrec);
      if (n.op === '*') { const imp = /^(-)?[\w)\]]$/.test(l) && /^[A-Za-z0-9_(]/.test(r); const rr = n.r.t === 'un' ? '(' + r + ')' : r; out = l + (imp ? '' : '*') + rr; }
      else if (n.op === '^') out = l + '^' + r;
      else out = l + ' ' + n.op + ' ' + r;
    } else if (n.t === 'call') {
      if (n.name === 'sec2') { out = 'sec²(' + printAst(n.args[0]) + ')'; prec = 50; }
      else if (n.name === 'fac' && n.args.length === 1) { out = printAst(n.args[0], 50) + '!'; prec = 50; }
      else { out = n.name + '(' + n.args.map(a => printAst(a)).join(', ') + ')'; prec = 50; }
    } else out = '?';
    return prec < parentPrec ? '(' + out + ')' : out;
  }

  /* ---------- symbolic differentiation ---------- */
  const minus = n => simp({ t: 'un', a: n });
  const bin = (op, l, r) => simp({ t: 'bin', op, l, r });
  const call = (name, args) => simp({ t: 'call', name, args });
  function diff(n, v) {
    switch (n.t) {
      case 'num': case 'const': return num(0);
      case 'var': return num(n.name === v ? 1 : 0);
      case 'un': return minus(diff(n.a, v));
      case 'bin': {
        const l = n.l, r = n.r;
        if (n.op === '+') return bin('+', diff(l, v), diff(r, v));
        if (n.op === '-') return bin('-', diff(l, v), diff(r, v));
        if (n.op === '*') return bin('+', bin('*', diff(l, v), r), bin('*', l, diff(r, v)));
        if (n.op === '/') return { t: 'bin', op: '/', l: simp(bin('-', bin('*', diff(l, v), r), bin('*', l, diff(r, v)))), r: simp(bin('^', r, num(2))) };
        if (n.op === '%') throw new Error('Cannot differentiate modulo');
        if (n.op === '^') {
          if (r.t === 'num' || r.t === 'const') {
            // power rule: d(u^c) = c·u^(c-1)·u′
            return simp(bin('*', bin('*', simp({ ...r }), bin('^', l, simp(bin('-', simp({ ...r }), num(1))))), diff(l, v)));
          }
          if (l.t === 'num' || l.t === 'const') {
            // d(c^u) = c^u·ln(c)·u′
            return simp(bin('*', bin('*', simp({ ...n }), simp(call('ln', [simp({ ...l })]))), diff(r, v)));
          }
          // general: u^v · (v′·ln u + v·u′/u)
          const inner = bin('+', bin('*', diff(r, v), call('ln', [l])), bin('/', bin('*', r, diff(l, v)), l));
          return simp(bin('*', n, inner));
        }
        throw new Error('Cannot differentiate operator ' + n.op);
      }
      case 'call': {
        const u = n.args[0]; const du = u ? diff(u, v) : num(0);
        const chain = g => simp(bin('*', g, du));
        switch (n.name) {
          case 'sin': return chain(call('cos', [u]));
          case 'cos': return simp(minus(chain(call('sin', [u]))));
          case 'tan': return chain(call('sec2', [u]));
          case 'asin': return chain(bin('/', num(1), call('sqrt', [simp(bin('-', num(1), bin('^', u, num(2))))])));
          case 'acos': return simp(minus(chain(bin('/', num(1), call('sqrt', [simp(bin('-', num(1), bin('^', u, num(2))))])))));
          case 'atan': return chain(bin('/', num(1), bin('+', num(1), bin('^', u, num(2)))));
          case 'sinh': return chain(call('cosh', [u]));
          case 'cosh': return chain(call('sinh', [u]));
          case 'tanh': return chain(simp(bin('-', num(1), bin('^', call('tanh', [u]), num(2)))));
          case 'exp': return chain(call('exp', [u]));
          case 'ln': return chain(bin('/', num(1), u));
          case 'log': return chain(bin('/', num(1), bin('*', call('ln', [num(10)]), u)));
          case 'log2': return chain(bin('/', num(1), bin('*', call('ln', [num(2)]), u)));
          case 'log10': return chain(bin('/', num(1), bin('*', call('ln', [num(10)]), u)));
          case 'sqrt': return chain(bin('/', num(1), bin('*', num(2), call('sqrt', [u]))));
          case 'cbrt': return chain(bin('/', num(1), bin('*', num(3), bin('^', call('cbrt', [u]), num(2)))));
          case 'abs': return chain(bin('/', u, call('abs', [u])));
          case 'fac': throw new Error('Cannot differentiate factorial');
          case 'sec2': return chain(simp(bin('*', num(2), bin('*', call('sec2', [u]), call('tan', [u])))));
          default: throw new Error(`No derivative rule for “${n.name}”`);
        }
      }
    }
    throw new Error('Cannot differentiate node');
  }

  /* shared: evaluate expression with variables, with assignment support (x = …) */
  function evaluate(input, env = {}) {
    const src = String(input || '').trim();
    if (!src) throw new Error('Empty expression');
    const assign = src.match(/^([A-Za-z_]\w*)\s*=(?!=)\s*(.+)$/);
    if (assign) {
      const name = assign[1], expr = assign[2];
      const value = evalAst(parse(expr), env);
      env[name] = value;
      return { assigned: name, value, env };
    }
    if (src.includes('=')) throw new Error('Equations are solved with: solve x^2-5x+6 = 0 (or solve x for plain LHS−RHS)');
    const value = evalAst(parse(src), env);
    env.ans = value;
    return { value, env };
  }

  function differentiate(exprSrc, variable = 'x') {
    const ast = parse(String(exprSrc));
    const d = simp(diff(ast, variable));
    return { ast: d, infix: printAst(d) };
  }

  function derivativeAt(exprSrc, variable, x0) {
    const ast = simp(diff(parse(String(exprSrc)), variable));
    const value = evalAst(ast, { [variable]: x0, ans: 0 });
    return { infix: printAst(ast), value };
  }

  function definiteIntegral(exprSrc, variable, a, b, slices = 1000) {
    const f = x => evalAst(parse(String(exprSrc)), { [variable]: x });
    const n = Math.max(4, Math.floor(slices / 2) * 2); // Simpson needs even
    const h = (b - a) / n;
    let sum = f(a) + f(b);
    for (let i = 1; i < n; i++) sum += (i % 2 === 0 ? 2 : 4) * f(a + i * h);
    const value = (h / 3) * sum;
    return { value, slices: n, exact: false, method: 'Simpson’s rule (n=' + n + ')' };
  }

  function taylor(exprSrc, variable, a, terms) {
    const n = Math.min(12, Math.max(0, Math.floor(terms)));
    let ast = parse(String(exprSrc));
    const coeffs = [];
    let factorial = 1;
    for (let k = 0; k <= n; k++) {
      if (k > 0) factorial *= k;
      const value = evalAst(ast, { [variable]: a });
      coeffs.push(value / factorial);
      if (k < n) ast = simp(diff(ast, variable));
    }
    const infix = coeffs.map((c, k) => {
      const coef = +c.toPrecision(12);
      if (k === 0) return String(coef);
      const pow = k === 1 ? `(${variable}${a >= 0 ? '−' : '+'}${Math.abs(a)})` : `(${variable}${a >= 0 ? '−' : '+'}${Math.abs(a)})^${k}`;
      return (k === 0 ? '' : (coef < 0 ? ' − ' : ' + ')) + Math.abs(coef) + '·' + pow;
    }).join('');
    return { a, terms: coeffs, infix, method: 'symbolic nth derivatives, series in (' + variable + '−' + a + ')' };
  }

  /* ---------- equation solving ---------- */
  function mkFn(exprSrc) {
    // supports "lhs = rhs" or a bare expression (= 0)
    const src = String(exprSrc);
    const eq = src.split('=');
    if (eq.length === 2) return x => evalAst(parse(eq[0]), { x }) - evalAst(parse(eq[1]), { x });
    if (eq.length === 1) return x => evalAst(parse(eq[0]), { x });
    throw new Error('Use a single “=” (e.g. x^2-5x+6 = 0)');
  }

  function solveEquation(exprSrc) {
    const src = String(exprSrc);
    const f = mkFn(src);
    const y = [f(0), f(1), f(2), f(3)];
    const d1 = [y[1] - y[0], y[2] - y[1], y[3] - y[2]];
    const d2 = [d1[1] - d1[0], d1[2] - d1[1]];
    const d3 = d2[1] - d2[0];
    const isQuadratic = Math.abs(d3) < 1e-7 && Math.abs(d2[0] - d2[1]) < 1e-7;
    if (isQuadratic) {
      const a = d2[0] / 2, b = d1[0] - a, c = y[0];
      if (Math.abs(a) < 1e-12) {
        if (Math.abs(b) < 1e-12) return { kind: 'identity-or-none', roots: [], note: Math.abs(c) < 1e-12 ? 'every x is a solution' : 'no solution' };
        return { kind: 'linear', roots: [-c / b] };
      }
      const disc = b * b - 4 * a * c;
      if (disc < -1e-12) { const p = -b / (2 * a), q = Math.sqrt(-disc) / (2 * a); return { kind: 'quadratic', roots: [], complex: [{ re: p, im: q }, { re: p, im: -q }], note: 'no real roots — complex pair' }; }
      const r1 = (-b + Math.sqrt(Math.max(0, disc))) / (2 * a), r2 = (-b - Math.sqrt(Math.max(0, disc))) / (2 * a);
      const roots = [r1]; if (Math.abs(r1 - r2) > 1e-9) roots.push(r2); else return { kind: 'quadratic', roots, note: 'double root' };
      roots.sort((p, q) => p - q);
      return { kind: 'quadratic', roots };
    }
    // numeric: sweep integers for exact hits & sign changes, refine with Newton
    const candidates = [];
    let prevX = -128, prevY = f(prevX);
    for (let x = -127; x <= 128; x++) {
      const fx = f(x);
      if (Math.abs(fx) < 1e-9) candidates.push(x);
      else if (prevY * fx < 0) {
        // Newton refine from midpoint
        let r = (x + prevX) / 2;
        for (let iter = 0; iter < 200; iter++) {
          const h = 1e-7; const df = (f(r + h) - f(r - h)) / (2 * h);
          if (Math.abs(df) < 1e-14) break;
          const next = r - f(r) / df; r = next;
          if (!isFinite(r)) break;
        }
        if (isFinite(r) && Math.abs(f(r)) < 1e-6) candidates.push(r);
      }
      prevX = x; prevY = fx;
    }
    // even-multiplicity roots never change sign — sweep a fine grid for |f| near zero
    for (let gx = -128; gx <= 128; gx += 0.25) {
      let fx; try { fx = f(gx); } catch { continue; }
      if (Math.abs(fx) < 1e-7) candidates.push(gx);
    }
    candidates.sort((a, b) => a - b);
    const roots = [];
    for (const c of candidates) { if (!roots.some(r => Math.abs(r - c) < 1e-6)) roots.push(c); }
    if (!roots.length) return { kind: 'numeric', roots: [], note: 'no real roots in [-128, 128] (non-polynomial, or roots outside this range)' };
    if (roots.length > 12) return { kind: 'numeric', roots: roots.slice(0, 6), more: roots.length, note: `transcendental equation — ${roots.length} real roots in [-128, 128]; showing the 6 smallest (e.g. sin(x) = 0 has a root at every multiple of π)` };
    return { kind: 'numeric', roots };
  }

  /* ---------- linear systems (2×2, 3×3) ---------- */
  function gaussSolve(A, b) {
    const n = A.length, M = A.map((row, i) => [...row, b[i]]);
    for (let col = 0; col < n; col++) {
      let piv = col;
      for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
      if (Math.abs(M[piv][col]) < 1e-12) throw new Error('No unique solution — the linearized system is singular (the system may be non-linear; only linear systems are supported)');
      [M[col], M[piv]] = [M[piv], M[col]];
      for (let r = 0; r < n; r++) { if (r === col) continue; const fct = M[r][col] / M[col][col]; for (let c = col; c <= n; c++) M[r][c] -= fct * M[col][c]; }
    }
    return M.map((row, i) => row[n] / row[i]);
  }

  function solveSystem(text) {
    const eqs = String(text).split(';').map(s => s.trim()).filter(Boolean);
    if (eqs.length < 2) throw new Error('Provide equations separated by “;” — e.g. 2x+3y=7; x-y=1');
    const names = [...new Set(eqs.join(' ').match(/[A-Za-z]\w*/g) || [])].filter(n => !(n in CONSTANTS)).sort();
    if (names.length < 2 || names.length > 3) throw new Error(`Only 2–3 variables supported (found: ${names.join(', ') || 'none'})`);
    if (eqs.length !== names.length) throw new Error(`Need exactly ${names.length} equations for ${names.length} variables`);
    const zero = {}; names.forEach(n => zero[n] = 0);
    const unit = (name, value = 1) => Object.assign({}, zero, { [name]: value });
    const sides = eqs.map(eq => { const parts = eq.split('='); if (parts.length !== 2) throw new Error(`Bad equation “${eq}” — use exactly one “=”`); return [parse(parts[0]), parse(parts[1])]; });
    const f = parts => x => evalAst(parts[0], x) - evalAst(parts[1], x);
    const funcs = sides.map(f);
    const A = [], b = [];
    for (const fi of funcs) {
      const base = fi(zero);
      const row = names.map(nm => fi(unit(nm, 1)) - base); // exact for affine systems
      A.push(row); b.push(-base);
    }
    const sol = gaussSolve(A, b);
    const env = {}; names.forEach((n, i) => env[n] = sol[i]);
    const residual = funcs.map(fi => Math.abs(fi(env)));
    const maxRes = Math.max(...residual);
    if (maxRes > 1e-6) throw new Error(`System is not linear (residual ${maxRes.toExponential(2)}) — nonlinear solving is not supported`);
    return { vars: names, values: env, residual: maxRes };
  }

  /* ---------- matrices (JSON input: [[1,2],[3,4]]) ---------- */
  function parseMatrix(src) {
    let m; try { m = JSON.parse(String(src).trim()); } catch { throw new Error('Matrix must be valid JSON, e.g. [[1,2],[3,4]]'); }
    if (!Array.isArray(m) || !m.length || !m.every(row => Array.isArray(row) && row.length && row.every(v => typeof v === 'number' && Number.isFinite(v)))) throw new Error('Matrix must be a non-empty array of number arrays');
    const cols = m[0].length;
    if (!m.every(row => row.length === cols)) throw new Error('Ragged matrix — all rows must have the same length');
    return m;
  }
  const clone = m => m.map(r => [...r]);
  function det(m) {
    const n = m.length; if (!m.every(row => row.length === n)) throw new Error('Determinant needs a square matrix');
    const M = clone(m); let d = 1, sign = 1;
    for (let col = 0; col < n; col++) {
      let piv = col; for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
      if (Math.abs(M[piv][col]) < 1e-12) return 0;
      if (piv !== col) { [M[col], M[piv]] = [M[piv], M[col]]; sign *= -1; }
      d *= M[col][col];
      for (let r = col + 1; r < n; r++) { const fct = M[r][col] / M[col][col]; for (let c = col; c < n; c++) M[r][c] -= fct * M[col][c]; }
    }
    return d * sign;
  }
  function inverse(m) {
    const n = m.length; if (!m.every(row => row.length === n)) throw new Error('Inverse needs a square matrix');
    const M = m.map((row, i) => [...row, ...row.map((_, j) => (i === j ? 1 : 0))]);
    for (let col = 0; col < n; col++) {
      let piv = col; for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
      if (Math.abs(M[piv][col]) < 1e-12) throw new Error('Singular matrix — inverse does not exist');
      [M[col], M[piv]] = [M[piv], M[col]];
      const pivv = M[col][col]; for (let c = 0; c < 2 * n; c++) M[col][c] /= pivv;
      for (let r = 0; r < n; r++) { if (r === col) continue; const fct = M[r][col]; for (let c = 0; c < 2 * n; c++) M[r][c] -= fct * M[col][c]; }
    }
    return M.map(row => row.slice(n));
  }
  const trace = m => { if (!m.every((row, i) => row.length === m.length)) throw new Error('Trace needs a square matrix'); return m.reduce((s, row, i) => s + row[i], 0); };
  const transpose = m => m[0].map((_, j) => m.map(row => row[j]));
  function multiply(a, b) {
    if (a[0].length !== b.length) throw new Error(`Cannot multiply ${a.length}×${a[0].length} by ${b.length}×${b[0].length}`);
    return a.map(row => b[0].map((_, j) => row.reduce((s, _, k) => s + row[k] * b[k][j], 0)));
  }
  function rank(m) {
    const M = clone(m); const rows = M.length, cols = M[0].length; let r = 0;
    for (let col = 0; col < cols && r < rows; col++) {
      let piv = r; for (let i = r + 1; i < rows; i++) if (Math.abs(M[i][col]) > Math.abs(M[piv][col])) piv = i;
      if (Math.abs(M[piv][col]) < 1e-12) continue;
      [M[r], M[piv]] = [M[piv], M[r]];
      for (let i = r + 1; i < rows; i++) { const fct = M[i][col] / M[r][col]; for (let j = col; j < cols; j++) M[i][j] -= fct * M[r][j]; }
      r++;
    }
    return r;
  }

  /* ---------- exact bigint number theory ---------- */
  const toBig = n => {
    if (typeof n === 'bigint') return n;
    const s = String(n).trim();
    if (!/^-?\d+$/.test(s)) throw new Error('Expected an integer');
    return BigInt(s);
  };
  const absBig = a => (a < 0n ? -a : a);
  function gcdBig(a, b) { a = absBig(a); b = absBig(b); while (b) { const t = a % b; a = b; b = t; } return a; }
  const lcmBig = (a, b) => (a === 0n || b === 0n ? 0n : absBig(a / gcdBig(a, b) * b));
  function modPow(base, exp, mod) {
    if (mod === 0n) throw new Error('mod must be non-zero');
    base = ((base % mod) + mod) % mod; let e = exp, result = 1n; const m = absBig(mod); base %= m;
    while (e > 0n) { if (e & 1n) result = (result * base) % m; base = (base * base) % m; e >>= 1n; }
    return result;
  }
  function modInv(a, m) {
    const M = absBig(toBig(m)); if (M === 0n) throw new Error('Modulus must be non-zero');
    let [r0, r1] = [((toBig(a) % M) + M) % M, M];
    let [s0, s1] = [1n, 0n];
    while (r1 !== 0n) { const q = r0 / r1; [r0, r1] = [r1, r0 - q * r1]; [s0, s1] = [s1, s0 - q * s1]; }
    if (r0 !== 1n) throw new Error('No modular inverse — a and m are not coprime');
    return ((s0 % M) + M) % M;
  }
  const MILLER_BASES = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n];
  function isPrime(n) {
    let N = toBig(n); if (N < 0n) N = -N;
    if (N < 2n) return false;
    for (const p of [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n]) { if (N === p) return true; if (N % p === 0n) return false; }
    let d = N - 1n, s = 0n; while (d % 2n === 0n) { d /= 2n; s++; }
    for (const a of MILLER_BASES) {
      if (a >= N) continue;
      let x = modPow(a, d, N);
      if (x === 1n || x === N - 1n) continue;
      let witness = true;
      for (let r = 1n; r < s; r++) { x = (x * x) % N; if (x === N - 1n) { witness = false; break; } }
      if (witness) return false;
    }
    return true;
  }
  function factorize(n) {
    let N = absBig(toBig(n));
    if (N < 2n) return N === 0n ? { zero: true } : { one: true };
    const factors = [];
    const take = p => { let count = 0n; while (N % p === 0n) { N /= p; count++; } if (count) factors.push({ factor: p, exp: Number(count) }); };
    take(2n); take(3n); take(5n);
    let f = 7n;
    while (f * f <= N && f < 10000000n) { take(f); take(f + 4n); f += 6n; }
    let unfactored = null;
    if (N > 1n) {
      if (isPrime(N)) factors.push({ factor: N, exp: 1 });
      else unfactored = N.toString(); // composite remainder beyond trial division — reported, not faked
    }
    return { factors: factors.map(({ factor, exp }) => ({ factor: factor.toString(), exp })), unfactored, fullyFactored: unfactored === null };
  }
  const binomial = (n, k) => {
    n = Math.floor(Number(n)); k = Math.floor(Number(k));
    if (!Number.isFinite(n) || n < 0 || n > 10000) throw new Error('n out of range (0–10000)');
    if (k < 0 || k > n) return 0n; k = Math.min(k, n - k);
    let result = 1n; for (let i = 0; i < k; i++) result = (result * BigInt(n - i)) / BigInt(i + 1);
    return result;
  };

  /* ---------- statistics ---------- */
  function stats(list) {
    const xs = (Array.isArray(list) ? list : String(list).split(/[,\s]+/)).map(s => typeof s === 'number' ? s : parseFloat(s)).filter(v => Number.isFinite(v));
    if (xs.length < 2) throw new Error('Provide at least 2 numbers (comma separated)');
    const n = xs.length, sorted = [...xs].sort((a, b) => a - b);
    const sum = xs.reduce((s, v) => s + v, 0);
    const mean = sum / n;
    const median = n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
    const modes = []; const freq = new Map();
    for (const v of xs) freq.set(v, (freq.get(v) || 0) + 1);
    const maxFreq = Math.max(...freq.values());
    if (maxFreq > 1) for (const [v, c] of freq) if (c === maxFreq) modes.push(v);
    const variance = (pop = true) => { const d = xs.reduce((s, v) => s + (v - mean) ** 2, 0); return d / (pop ? n : n - 1); };
    const q = p => { const pos = (sorted.length - 1) * p, base = Math.floor(pos), rest = pos - base; return sorted[base + 1] !== undefined ? sorted[base] + rest * (sorted[base + 1] - sorted[base]) : sorted[base]; };
    return {
      n, sum, mean, median, modes, min: sorted[0], max: sorted[sorted.length - 1], range: sorted[sorted.length - 1] - sorted[0],
      varPop: variance(true), stdPop: Math.sqrt(variance(true)), varSample: variance(false), stdSample: Math.sqrt(variance(false)),
      q1: q(0.25), q3: q(0.75), iqr: q(0.75) - q(0.25)
    };
  }

  return {
    tokenize, parse, evaluate, simp, printAst,
    differentiate, derivativeAt, definiteIntegral, taylor,
    solveEquation, solveSystem,
    parseMatrix, det, inverse, trace, transpose, multiply, rank,
    gcdBig, lcmBig, modPow, modInv, isPrime, factorize, binomial,
    stats,
    factorial: factorialNumber
  };
});
