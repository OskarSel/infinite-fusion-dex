/* ===== Mass Fuse – Fusion Optimizer =====
   Reuses app.js: fuse(), autoBuild(), bestMoveset(), rateBuild(), fusedAbilities(), typeMult(), defScore(), store, ...
   Pipeline: evaluate every pair in both orientations -> pair weights for the chosen goal ->
   max-weight matching (exact bitmask DP up to 20 free Pokemon, local-search heuristic above) ->
   team-synergy refinement -> best active six + reserves. */

const MFG = {
  balanced: ["Balanced Team", "zbalansowana drużyna"], maxbst: ["Maximum BST", "najwyższy BST"],
  offense: ["Offensive Power", "siła ofensywna"], defense: ["Defensive Power", "defensywa"],
  speed: ["Speed", "szybkość"], ability: ["Ability Synergy", "synergia zdolności"],
  pvp: ["Competitive PvP", "PvP"], story: ["Story Progression", "przejście fabuły"], coverage: ["Type Coverage", "pokrycie typów"] };
const MF = { list: [], excl: new Set(), locks: [], seq: 1, history: [], altN: 0, last: null, running: false };
const MFC = new Map(); // species-pair evaluation cache: "head-body" -> evaluation
const mfClamp = x => Math.max(0, Math.min(100, x));
const mfNorm = (x, lo, hi) => mfClamp((x - lo) / (hi - lo) * 100);
const mfSleep = () => new Promise(r => setTimeout(r, 0));
const mfMon = id => mons[id - 1];

/* ---------- Ocena pojedynczej fuzji (cache) ---------- */
const IMMUNE_AB = { levitate: "ground", waterabsorb: "water", voltabsorb: "electric", flashfire: "fire", lightningrod: "electric",
  stormdrain: "water", sapsipper: "grass", dryskin: "water", motordrive: "electric" };
function mfRole(f, picks) {
  const bulk = f.hp + f.def + f.spd, main = Math.max(f.atk, f.spa);
  const support = picks.filter(p => p.m && p.m.p === 0).length;
  if (main < 100 && bulk >= 270) return support >= 2 ? "Support" : "Tank";
  if (main >= 100 && f.spe >= 100) return "Szybki sweeper";
  if (main >= 125) return "Wallbreaker";
  if (bulk >= 300) return "Wytrzymały atakujący";
  return f.spe >= 95 ? "Revenge killer" : "Atakujący";
}
function mfItem(f, role) {
  const phys = f.atk >= f.spa;
  if (role === "Tank" || role === "Support" || role === "Wytrzymały atakujący") return "Leftovers";
  if (role === "Wallbreaker") return phys ? "Choice Band" : "Choice Specs";
  if (role === "Szybki sweeper") return "Life Orb";
  return "Sitrus Berry";
}
function mfEval(h, b) {
  const k = h + "-" + b; let e = MFC.get(k); if (e) return e;
  const f = fuse(mfMon(h), mfMon(b)), build = autoBuild(f), r = rateBuild(build), ms = build._ms;
  const picks = ms.picks.filter(p => p.m);
  const dmg = picks.filter(p => p.m.p > 0);
  const hit = new Set();
  dmg.forEach(p => TYPES.forEach(d => { if ((CHART[p.m.t]?.[d] ?? 1) > 1) hit.add(d); }));
  f.types.forEach(t => TYPES.forEach(d => { if ((CHART[t]?.[d] ?? 1) > 1) hit.add(d); }));
  const stabHit = new Set(); f.types.forEach(t => TYPES.forEach(d => { if ((CHART[t]?.[d] ?? 1) > 1) stabHit.add(d); }));
  const top = dmg.reduce((m, p) => Math.max(m, moveEff(p.m, f, null, build.ability)), 0);
  const early = fusedMoves(f).map(x => ({ x, m: MOVES[x.id] })).filter(({ x, m }) => m && m.p > 0 && f.types.includes(m.t) && (("l" in x.kinds && x.kinds.l <= 32) || x.kinds.t != null))
    .reduce((mx, { m }) => Math.max(mx, moveEff(m, f, null)), 0);
  const role = mfRole(f, picks);
  const abil = fusedAbilities(f).find(a => a.n === build.ability);
  const e0 = { f, build, picks, r, hit, stabHit, top, early, role, item: mfItem(f, role), abil,
    weakN: TYPES.filter(t => typeMult(t, f.types) > 1).length, defS: defScore(f.types), bulk: f.hp + f.def + f.spd, main: Math.max(f.atk, f.spa) };
  MFC.set(k, e0); return e0;
}
function mfGoalScore(e, goal) {
  const f = e.f;
  switch (goal) {
    case "maxbst": return mfNorm(f.bst, 300, 700);
    case "offense": return 0.5 * mfNorm(e.main, 60, 170) + 0.25 * mfNorm(f.spe, 40, 140) + 0.25 * mfNorm(e.top, 40, 150);
    case "defense": return 0.6 * mfNorm(e.bulk, 200, 430) + 0.4 * mfNorm(e.defS, -20, 15);
    case "speed": return 0.7 * mfNorm(f.spe, 40, 140) + 0.3 * mfNorm(e.main, 60, 170);
    case "ability": { const ab = e.build.ability, imm = IMMUNE_AB[ab], rk = bestAbilitySetup(f, "auto"), c = rk.find(x => x.n === ab) || rk[0];
      const syn = imm && typeMult(imm, f.types) > 1 ? 100 : 0;
      return mfClamp(0.8 * mfNorm(c.total, 30, 130) + 0.2 * syn); }
    case "pvp": return 0.3 * e.r.total + 0.2 * mfNorm(f.bst, 350, 700) + 0.2 * mfNorm(f.spe, 40, 140) + 0.15 * mfNorm(e.bulk, 200, 430) + 0.15 * mfNorm(e.defS, -20, 15);
    case "story": return 0.3 * mfNorm(f.bst, 300, 600) + 0.25 * mfNorm(e.bulk, 200, 430) + 0.25 * mfNorm(e.early, 30, 110) + 0.2 * mfNorm(e.hit.size, 2, 10);
    case "coverage": return 0.6 * mfNorm(e.hit.size, 2, 12) + 0.4 * mfNorm(e.stabHit.size, 0, 8);
    default: return e.r.total;
  }
}
const mfW = (e, goal) => goal === "balanced" ? 0.8 * e.r.total + 0.2 * mfNorm(e.f.bst, 300, 700) : 0.4 * e.r.total + 0.6 * mfGoalScore(e, goal);

/* ---------- Synergia drużyny ---------- */
function mfSynergy(evs) {
  const k = evs.length; if (!k) return 0;
  const hit = new Set(); evs.forEach(e => e.hit.forEach(t => hit.add(t)));
  const cov = hit.size / TYPES.length * 100;
  let pen = 0;
  TYPES.forEach(t => { let w = 0, r = 0; evs.forEach(e => { const m = typeMult(t, e.f.types); if (m > 1) w++; else if (m < 1) r++; });
    pen += Math.max(0, w - 1 - r) * (w >= 3 ? 2 : 1); });
  const weak = mfClamp(100 - pen * 14);
  const ph = evs.filter(e => e.f.atk >= e.f.spa).length, sp = k - ph;
  const bal = k < 2 ? 70 : mfClamp(100 - Math.abs(ph - sp) / k * 80);
  const roles = new Set(evs.map(e => e.role));
  const roleS = Math.min(1, roles.size / Math.min(k, 4)) * 100;
  const spd = (evs.some(e => e.f.spe >= 100) ? 50 : 20) + (evs.some(e => e.bulk >= 300) ? 50 : 20);
  return 0.3 * cov + 0.3 * weak + 0.15 * bal + 0.15 * roleS + 0.1 * spd;
}

/* ---------- Dopasowanie o maksymalnej wadze ---------- */
// Exact: bitmask DP over <= 20 nodes. W is a flat m*m matrix. Adds OFFSET per edge so that maximum cardinality is preferred
// (even m -> perfect matching, odd m -> exactly one node left out).
const MF_OFFSET = 1000;
function mfDP(m, W) {
  const N = 1 << m, f = new Float64Array(N).fill(-Infinity), prev = new Int32Array(N), pj = new Int8Array(N);
  f[0] = 0;
  for (let mask = 0; mask < N - 1; mask++) {
    const v = f[mask]; if (v === -Infinity) continue;
    let i = 0; while (mask & (1 << i)) i++;
    if (i >= m) continue;
    const base = mask | (1 << i);
    if (v > f[base]) { f[base] = v; prev[base] = mask; pj[base] = -1; }      // node i stays unmatched
    for (let j = i + 1; j < m; j++) { if (mask & (1 << j)) continue;
      const w = W[i * m + j]; if (w === -Infinity) continue;
      const nm = base | (1 << j), nv = v + w + MF_OFFSET;
      if (nv > f[nm]) { f[nm] = nv; prev[nm] = mask; pj[nm] = j; } }
  }
  const pairs = [], left = [];
  let mask = N - 1;
  while (mask) { const pm = prev[mask], j = pj[mask], added = mask ^ pm;
    if (j < 0) left.push(31 - Math.clz32(added));
    else pairs.push([31 - Math.clz32(added & ~(1 << j)), j]);
    mask = pm; }
  const total = f[N - 1] - pairs.length * MF_OFFSET;
  return { pairs, left, total };
}
function mfRng(seed) { let s = seed >>> 0 || 1; return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296; }
// Heuristic for larger lists: randomized greedy + 2-exchange / leftover-swap local search, many restarts.
function mfHeuristic(m, W, restarts = 120, seed = 7) {
  const rnd = mfRng(seed), w = (i, j) => W[i * m + j];
  const edges = []; for (let i = 0; i < m; i++) for (let j = i + 1; j < m; j++) if (w(i, j) > -Infinity) edges.push([i, j]);
  let best = null;
  for (let r = 0; r < restarts; r++) {
    const noise = r === 0 ? 0 : 6;
    const sorted = edges.map(e => [e, w(e[0], e[1]) + (noise ? (rnd() - 0.5) * noise * (1 + r % 5) : 0)]).sort((a, b) => b[1] - a[1]);
    const used = new Array(m).fill(false), pairs = [];
    for (const [[i, j]] of sorted) if (!used[i] && !used[j]) { used[i] = used[j] = true; pairs.push([i, j]); }
    let left = []; for (let i = 0; i < m; i++) if (!used[i]) left.push(i);
    let improved = true, guard = 0;
    while (improved && guard++ < 200) { improved = false;
      for (let p = 0; p < pairs.length; p++) for (let q = p + 1; q < pairs.length; q++) {
        const [a, b] = pairs[p], [c, d] = pairs[q], cur = w(a, b) + w(c, d);
        const x1 = w(a, c) + w(b, d), x2 = w(a, d) + w(b, c);
        if (x1 > cur + 1e-9 && x1 >= x2) { pairs[p] = [a, c]; pairs[q] = [b, d]; improved = true; }
        else if (x2 > cur + 1e-9) { pairs[p] = [a, d]; pairs[q] = [b, c]; improved = true; } }
      for (let li = 0; li < left.length; li++) for (let p = 0; p < pairs.length; p++) {
        const u = left[li], [a, b] = pairs[p], cur = w(a, b);
        if (w(u, a) > cur + 1e-9 && w(u, a) >= w(u, b)) { pairs[p] = [u, a]; left[li] = b; improved = true; }
        else if (w(u, b) > cur + 1e-9) { pairs[p] = [u, b]; left[li] = a; improved = true; } }
    }
    const total = pairs.reduce((s, [i, j]) => s + w(i, j), 0) + pairs.length * MF_OFFSET;
    if (!best || total > best.t) best = { t: total, pairs: pairs.map(p => [...p]), left: [...left] };
  }
  return { pairs: best.pairs, left: best.left, total: best.t - best.pairs.length * MF_OFFSET };
}
function mfMatch(m, W) { return m === 0 ? { pairs: [], left: [], total: 0, exact: true } : m <= 20 ? { ...mfDP(m, W), exact: true } : { ...mfHeuristic(m, W), exact: false }; }

/* ---------- Pary i orientacje ---------- */
function mfPair(A, B, goal, ori = "auto") {
  const e1 = mfEval(A.id, B.id), e2 = mfEval(B.id, A.id), w1 = mfW(e1, goal), w2 = mfW(e2, goal);
  const first = ori === "a" ? true : ori === "b" ? false : w1 >= w2;
  return first ? { head: A, body: B, ev: e1, evR: e2, w: w1, wR: w2 } : { head: B, body: A, ev: e2, evR: e1, w: w2, wR: w1 };
}
const mfKey = (x, y) => x.u < y.u ? `${x.u}|${y.u}` : `${y.u}|${x.u}`;

/* ---------- Główny proces ---------- */
function mfLambda(goal) { return goal === "balanced" || goal === "coverage" ? 0.6 : goal === "pvp" ? 0.5 : 0.25; }
function mfActive(pairs, goal) { // best six (exact for <=12 pairs) maximizing sum W + lambda * synergy
  const lam = mfLambda(goal) * 6;
  if (pairs.length <= 6) return pairs.map((_, i) => i);
  const sc = ids => ids.reduce((s, i) => s + pairs[i].w, 0) + lam * mfSynergy(ids.map(i => pairs[i].ev));
  if (pairs.length <= 12) { let best = null, bs = -1;
    const rec = (start, cur) => { if (cur.length === 6) { const s = sc(cur); if (s > bs) { bs = s; best = [...cur]; } return; }
      for (let i = start; i < pairs.length; i++) { cur.push(i); rec(i + 1, cur); cur.pop(); } };
    rec(0, []); return best; }
  let cur = pairs.map((p, i) => [p.w, i]).sort((a, b) => b[0] - a[0]).slice(0, 6).map(x => x[1]), bs = sc(cur), imp = true;
  while (imp) { imp = false;
    for (let x = 0; x < 6; x++) for (let i = 0; i < pairs.length; i++) { if (cur.includes(i)) continue;
      const t = [...cur]; t[x] = i; const s = sc(t); if (s > bs + 1e-9) { cur = t; bs = s; imp = true; } } }
  return cur;
}
function mfObjective(pairs, goal) {
  const top = [...pairs].sort((a, b) => b.w - a.w).slice(0, 6);
  return pairs.reduce((s, p) => s + p.w - (p.pen || 0), 0) + mfLambda(goal) * Math.min(6, pairs.length) * mfSynergy(top.map(p => p.ev));
}
// Local search on full objective (pair weights + team synergy): partner swaps, leftover swaps.
function mfRefine(free, fixed, left, goal, getPair) {
  let cur = free.map(p => p), lf = [...left];
  const obj = ps => mfObjective([...fixed, ...ps], goal);
  let best = obj(cur), improved = true, guard = 0;
  while (improved && guard++ < 60) { improved = false;
    for (let p = 0; p < cur.length; p++) for (let q = p + 1; q < cur.length; q++) {
      const [a, b, c, d] = [cur[p].head, cur[p].body, cur[q].head, cur[q].body];
      for (const [x1, y1, x2, y2] of [[a, c, b, d], [a, d, b, c]]) {
        const np = getPair(x1, y1), nq = getPair(x2, y2), t = [...cur]; t[p] = np; t[q] = nq;
        const s = obj(t); if (s > best + 1e-9) { cur = t; best = s; improved = true; break; } } }
    for (let li = 0; li < lf.length; li++) for (let p = 0; p < cur.length; p++) {
      const u = lf[li];
      for (const [keep, drop] of [[cur[p].head, cur[p].body], [cur[p].body, cur[p].head]]) {
        const np = getPair(u, keep), t = [...cur]; t[p] = np; const s = obj(t);
        if (s > best + 1e-9) { cur = t; lf[li] = drop; best = s; improved = true; break; } } }
  }
  return { pairs: cur, left: lf };
}

async function mfRun(alt = false) {
  if (MF.running) return; MF.running = true;
  const goal = $("mfgoal").value, mode = $("mfmode").value, ds = $("mfds").checked;
  const prog = (p, t) => { $("mfprog").hidden = false; $("mfbar").style.width = Math.round(p * 100) + "%"; $("mfptxt").textContent = t; };
  try {
    let items = MF.list.filter(x => !MF.excl.has(x.u));
    if (ds) items = items.filter(x => x.shiny);
    if (items.length < 2) { $("mfsummary").innerHTML = `<div class="card"><p class="hint">Potrzebuję co najmniej 2 dostępnych Pokémonów${ds ? " (shiny)" : ""} — dodaj je do listy.</p></div>`; return; }
    const byU = new Map(items.map(x => [x.u, x]));
    const forced = [], usedLock = new Set();
    const skippedLocks = [];
    MF.locks.forEach(l => { const A = byU.get(l.a), B = byU.get(l.b); if (A && B && !usedLock.has(l.a) && !usedLock.has(l.b)) { forced.push({ A, B, ori: l.ori }); usedLock.add(l.a); usedLock.add(l.b); } else skippedLocks.push(l); });
    const free = items.filter(x => !usedLock.has(x.u)), m = free.length;
    if (!alt) { MF.altN = 0; MF.history = []; }
    else MF.altN++;
    // penalties for pairs used in previous solutions (alternative generation)
    const pen = new Map(); MF.history.forEach(sig => sig.forEach(k => pen.set(k, (pen.get(k) || 0) + 14)));
    const rnd = mfRng(1000 + MF.altN * 77);
    const jitter = alt ? () => (rnd() - 0.5) * 4 : () => 0;

    // 1) evaluate all pairs (both orientations), chunked with progress
    const total = m * (m - 1) / 2; let done = 0, last = performance.now();
    const P = Array.from({ length: m }, () => new Array(m));
    const t0 = performance.now();
    for (let i = 0; i < m; i++) for (let j = i + 1; j < m; j++) {
      const p = mfPair(free[i], free[j], goal); p.pen = pen.get(mfKey(free[i], free[j])) || 0; P[i][j] = P[j][i] = p; done++;
      if (performance.now() - last > 40) { prog(done / Math.max(1, total) * 0.8, `Analiza par: ${done}/${total} (obie orientacje)`); last = performance.now(); await mfSleep(); } }
    const forcedPairs = forced.map(f => { const p = mfPair(f.A, f.B, goal, f.ori); p.locked = true; return p; });
    const wt = (i, j) => P[i][j].w - (pen.get(mfKey(free[i], free[j])) || 0) + jitter();

    if (mode === "best") { // ranking of single fusions
      const all = []; const seen = new Set();
      for (let i = 0; i < m; i++) for (let j = i + 1; j < m; j++) { const p = P[i][j], k = `${p.head.id}-${p.body.id}`; if (seen.has(k)) continue; seen.add(k); all.push(p); }
      forcedPairs.forEach(p => all.push(p));
      all.sort((a, b) => b.w - a.w);
      const off = MF.altN * 10;
      MF.last = { mode, goal, pairs: all.slice(off, off + 10), left: [], exact: true, total: 0, forced: forcedPairs.length, count: items.length, evals: MFC.size, ms: Math.round(performance.now() - t0), offset: off, all: all.length };
      prog(1, "Gotowe"); mfRender(); return;
    }
    // 2) matching
    prog(0.82, "Dopasowanie o maksymalnej wadze…"); await mfSleep();
    const W = new Float64Array(m * m).fill(-Infinity);
    for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) if (i !== j) W[i * m + j] = wt(i, j);
    let res = mfMatch(m, W);
    let pairs = res.pairs.map(([i, j]) => P[i][j]), left = res.left.map(i => free[i]);
    // 3) team-synergy refinement
    prog(0.92, "Optymalizacja synergii drużyny…"); await mfSleep();
    const getPair = (x, y) => { const p = mfPair(x, y, goal); p.pen = pen.get(mfKey(x, y)) || 0; return p; };
    const ref = mfRefine(pairs, forcedPairs, left, goal, getPair);
    pairs = ref.pairs; left = ref.left;
    let allPairs = [...forcedPairs, ...pairs];
    // alternative must differ from earlier solutions
    const sig = allPairs.map(p => mfKey(p.head, p.body)).sort();
    if (alt && MF.history.some(h => h.length === sig.length && h.every((k, i) => k === sig[i]))) MF.altDup = true; else MF.altDup = false;
    MF.history.push(sig);
    // 4) active six
    const act = mfActive(allPairs, goal), actSet = new Set(act);
    const syn = mfSynergy(act.map(i => allPairs[i].ev)), synAll = mfSynergy(allPairs.map(p => p.ev));
    // leftover explanation
    let leftInfo = null;
    if (left.length) {
      const u = left[0], idx = free.indexOf(u);
      const pot = free.map((x, i) => { const ws = []; for (let j = 0; j < m; j++) if (j !== i) ws.push(P[i][j].w); ws.sort((a, b) => b - a); return { i, best: ws[0], avg3: ws.slice(0, 3).reduce((s, v) => s + v, 0) / Math.min(3, ws.length) }; });
      const rank = [...pot].sort((a, b) => a.avg3 - b.avg3).findIndex(x => x.i === idx) + 1;
      leftInfo = { item: u, best: pot[idx].best, avg3: pot[idx].avg3, rank, of: m };
      if (res.exact && m <= 20) { // what if another Pokémon stayed out?
        const cand = [...pot].filter(x => x.i !== idx).sort((a, b) => a.avg3 - b.avg3).slice(0, 3), alts = [];
        for (const c of cand) { const sub = free.map((_, i) => i).filter(i => i !== c.i), mm = sub.length, W2 = new Float64Array(mm * mm).fill(-Infinity);
          for (let a = 0; a < mm; a++) for (let b = 0; b < mm; b++) if (a !== b) W2[a * mm + b] = W[sub[a] * m + sub[b]];
          const r2 = mfDP(mm, W2); alts.push({ item: free[c.i], total: r2.total }); }
        leftInfo.alts = alts.map(a => ({ item: a.item, delta: res.total - a.total }));
      }
    }
    MF.last = { mode, goal, pairs: allPairs, active: actSet, left, leftInfo, exact: res.exact, total: allPairs.reduce((s, p) => s + p.w, 0), syn, synAll,
      forced: forcedPairs.length, skippedLocks: skippedLocks.length, count: items.length, free: m, evals: MFC.size, ms: Math.round(performance.now() - t0), matchTotal: res.total };
    prog(1, `Gotowe w ${(MF.last.ms / 1000).toFixed(1)} s`); mfRender();
  } finally { MF.running = false; setTimeout(() => { if (!MF.running) $("mfprog").hidden = true; }, 1500); }
}

/* ---------- Render wyników ---------- */
const mfName = it => `${cap(mfMon(it.id).name)}${it.shiny ? " ✨" : ""}`;
const mfImg = id => `<img src="${SPRITE(id)}" alt="" onerror="this.style.display='none'">`;
function mfPros(ev) {
  const f = ev.f, pros = [], cons = [];
  if (f.bst >= 550) pros.push(`wysoki BST (${f.bst})`); else if (f.bst < 450) cons.push(`niski BST (${f.bst})`);
  if (f.spe >= 100) pros.push(`bardzo szybka (Spe ${f.spe})`); else if (f.spe < 60) cons.push(`wolna (Spe ${f.spe})`);
  if (ev.main >= 120) pros.push(`mocny atak (${f.atk >= f.spa ? "Atk " + f.atk : "SpA " + f.spa})`); else if (ev.main < 80) cons.push("słaby atak");
  if (ev.bulk >= 300) pros.push(`wytrzymała (HP/Def/SpD = ${ev.bulk})`); else if (ev.bulk < 230) cons.push("krucha");
  if (ev.weakN <= 3) pros.push(`tylko ${ev.weakN} słabości typów`); else if (ev.weakN >= 6) cons.push(`${ev.weakN} słabości typów`);
  if (ev.hit.size >= 10) pros.push(`dobre pokrycie (${ev.hit.size} typów super-skutecznie)`); else if (ev.hit.size < 6) cons.push(`wąskie pokrycie (${ev.hit.size} typów)`);
  if (abilityValue(f, ev.build.ability) >= 6) pros.push(`silna zdolność ${abName(ev.build.ability)}`);
  ev.r.tips.filter(t => !t.startsWith("Świetny")).slice(0, 2).forEach(t => cons.push(t));
  return { pros: pros.slice(0, 4), cons: [...new Set(cons)].slice(0, 4) };
}
function mfWhy(p, goal) {
  const f = p.ev.f, h = f.h, b = f.b, out = [];
  const wk = x => TYPES.filter(t => typeMult(t, x.types) > 1).length;
  const avgParent = (wk(h) + wk(b)) / 2;
  out.push(`${cap(h.name)} jako głowa daje HP ${f.hp}, Sp. Atak ${f.spa}, Sp. Obronę ${f.spd}; ${cap(b.name)} jako ciało daje Atak ${f.atk}, Obronę ${f.def}, Szybkość ${f.spe}.`);
  if (f.types.length === 2) out.push(`Typowanie ${f.types.join("/")} daje ${p.ev.weakN} słabości (średnio u składników: ${avgParent.toFixed(1)}).`);
  out.push(`Wynik dla celu „${MFG[goal][0]}”: ${p.w.toFixed(1)} — najlepszy spośród dostępnych partnerów w tej konfiguracji zestawu.`);
  return out;
}
function mfCard(p, rank, goal, extra = "") {
  const ev = p.ev, f = ev.f, bd = ev.build, r = ev.r, rv = p.evR, ro = ev.role;
  const { pros, cons } = mfPros(ev);
  const dB = rv.f.bst - f.bst, dW = p.wR - p.w;
  const rvTxt = p.head.id === p.body.id ? "Obie części to ten sam gatunek — orientacja nie ma znaczenia."
    : `Odwrotnie (${cap(mfMon(p.body.id).name)} głowa / ${cap(mfMon(p.head.id).name)} ciało): typy ${rv.f.types.join("/")}, BST ${rv.f.bst} (${dB >= 0 ? "+" : ""}${dB}), ocena buildu ${rv.r.total} vs ${r.total}, wynik celu ${p.wR.toFixed(1)} vs ${p.w.toFixed(1)} (${dW >= 0 ? "+" : ""}${dW.toFixed(1)}). ${dW <= 0 ? "Wybrana orientacja jest lepsza." : "Odwrotna jest minimalnie lepsza w celu, ale wybrano ją ze względu na synergię zestawu / blokadę."} Różnice statystyk: ${rv.f.stats.map((v, i) => `${["HP", "Atk", "Def", "SpA", "SpD", "Spe"][i]} ${v - f.stats[i] >= 0 ? "+" : ""}${v - f.stats[i]}`).join(", ")}.`;
  const nat = bd.nature, evs = SN.map((n, i) => bd.evs[i] ? `${bd.evs[i]} ${["HP", "Atk", "Def", "SpA", "SpD", "Spe"][i]}` : null).filter(Boolean).join(" / ");
  const ab = ev.abil;
  const key = `${p.head.id}-${p.body.id}`;
  return `<div class="card fcard" data-hk="${key}">
    <div class="fhead"><div class="rank">${rank}</div>${mfImg(mfMon(p.head.id).id)}<span>+</span>${mfImg(mfMon(p.body.id).id)}
      <div><b>${cap(f.h.name)} / ${cap(f.b.name)}</b> ${f.types.map(badge).join(" ")}
        <div class="mini">Orientacja: <b>głowa ${mfName(p.head)}</b> · <b>ciało ${mfName(p.body)}</b>${p.locked ? " · 🔒 zablokowana" : ""}${extra}</div>
        <div class="mini">Rola: <b>${ro}</b> · wynik dla celu: <b>${p.w.toFixed(1)}</b></div></div>
      <div class="grade g${r.grade}" style="margin-left:auto">${r.grade}</div><div><b>${r.total}</b>/100<div class="mini">ocena buildu</div></div></div>
    <div class="mini">${f.stats.map((v, i) => `${["HP", "Atk", "Def", "SpA", "SpD", "Spe"][i]} <b>${v}</b>`).join(" · ")} · BST <b>${f.bst}</b></div>
    <div class="cols2"><div>
      <div><b>Zdolność:</b> ${abName(bd.ability)} ${ab ? `<span class="mini">(${ab.tag === "reg" ? "zwykła" : ab.tag === "alt" ? "druga" : "ukryta"} · ✓ potwierdzona w danych gry)</span>` : `<span class="mini">(niepotwierdzona)</span>`}
        <div class="mini">${abDesc(bd.ability)}</div></div>
      <div><b>Moveset</b> <span class="mini">(✓ legalny wg list ruchów z gry; TM w randomizerze mogą być inne — niepotwierdzone)</span>
        ${ev.picks.map(({ m, e, why }) => `<div class="mini">• <b>${cap(m.n)}</b> ${badge(m.t)} ${m.p ? m.p : "status"} — ${why} <span class="mini">(${"l" in e.kinds ? "Lv " + e.kinds.l : e.kinds.t != null ? "TM/Tutor" : "egg"})</span></div>`).join("")}</div>
      <div class="mini"><b>Charakter:</b> ${nat} · <b>EV:</b> ${evs} · <b>Przedmiot:</b> ${ev.item} <i>(sugestia — dostępność w Twojej grze niepotwierdzona)</i></div>
    </div><div>
      <div><b>Dlaczego ten partner?</b>${mfWhy(p, goal).map(t => `<div class="mini">• ${t}</div>`).join("")}</div>
      <div class="pro">${pros.map(t => `<div class="mini">＋ ${t}</div>`).join("")}</div>
      <div class="con">${cons.map(t => `<div class="mini">－ ${t}</div>`).join("") || `<div class="mini">－ brak istotnych wad</div>`}</div>
    </div></div>
    <div class="mini"><b>Porównanie z odwrotną orientacją:</b> ${rvTxt}</div>
    <div class="actions"><button data-mf="team" data-hk="${key}">+ Do drużyny</button><button data-mf="open" data-hk="${key}">Otwórz w kalkulatorze</button><button data-mf="custom" data-hk="${key}">Personalizuj</button></div></div>`;
}
function mfTeamAnalysis(evs, title) {
  const k = evs.length; if (!k) return "";
  const rows = TYPES.map(t => { let w = 0, r = 0; evs.forEach(e => { const m = typeMult(t, e.f.types); if (m > 1) w++; else if (m < 1) r++; }); return { t, w, r }; });
  const hit = new Set(); evs.forEach(e => e.hit.forEach(t => hit.add(t)));
  const unc = TYPES.filter(t => !hit.has(t)), ph = evs.filter(e => e.f.atk >= e.f.spa).length;
  const shared = rows.filter(x => x.w >= 2 && x.w > x.r);
  const roles = {}; evs.forEach(e => roles[e.role] = (roles[e.role] || 0) + 1);
  const syn = mfSynergy(evs);
  return `<div class="card"><h2>${title} <small>synergia ${syn.toFixed(0)}/100</small></h2><div class="analysis">
    <div><b>Wspólne słabości:</b> ${shared.map(x => `${badge(x.t)} (${x.w} słabych / ${x.r} odpornych)`).join(" ") || "brak poważnych"}</div>
    <div><b>Typy bez super-skutecznego trafienia:</b> ${unc.map(badge).join(" ") || "pełne pokrycie ofensywne"} <span class="mini">(pokryto ${hit.size}/${TYPES.length})</span></div>
    <div><b>Balans atakujących:</b> fizyczni ${ph} / specjalni ${k - ph}</div>
    <div><b>Role:</b> ${Object.entries(roles).map(([r, n]) => `${r} ×${n}`).join(" · ")}</div>
    <div class="mini">Szybkość: ${evs.map(e => e.f.spe).join(", ")} · średni BST ${Math.round(evs.reduce((s, e) => s + e.f.bst, 0) / k)}</div>
    <div class="tgrid">${rows.map(x => `<span class="tcell ${x.w > x.r ? "bad" : x.r > x.w ? "good" : ""}">${badge(x.t)}<i>${x.w}↓ ${x.r}↑</i></span>`).join("")}</div></div></div>`;
}
function mfRender() {
  const L = MF.last; if (!L) return;
  const g = MFG[L.goal];
  let head = `<div class="card"><h2>Wyniki — ${g[0]} <small>(${g[1]})</small></h2>`;
  if (L.mode === "best") {
    head += `<p class="hint">Ranking pojedynczych fuzji z ${L.all} unikalnych kombinacji (obie orientacje ocenione, wybrana lepsza). Pozycje ${L.offset + 1}–${L.offset + L.pairs.length}. Czas: ${(L.ms / 1000).toFixed(1)} s.</p></div>`;
    $("mfsummary").innerHTML = head;
    $("mfcards").innerHTML = L.pairs.map((p, i) => mfCard(p, L.offset + i + 1, L.goal)).join("");
    $("mfteam").innerHTML = ""; mfActions(); return;
  }
  head += `<p class="hint">Algorytm: ${L.exact ? "<b>dokładny</b> (programowanie dynamiczne po podzbiorach — optimum maksymalnej wagi)" : "<b>heurystyka</b> (zachłanne losowe starty + wymiana par, 120 restartów; &gt;20 wolnych Pokémonów)"} + rafinacja synergii drużyny. Przeanalizowano ${L.evals} unikalnych orientacji fuzji w ${(L.ms / 1000).toFixed(1)} s.</p>
    <div class="mini">Pokémonów: ${L.count} · par: ${L.pairs.length}${L.forced ? ` (w tym ${L.forced} zablokowane)` : ""}${L.skippedLocks ? ` · ⚠ pominięto ${L.skippedLocks} blokad(ę) (Pokémon bez fuzji lub niespełniający Double Shiny)` : ""} · łączny wynik par: <b>${L.total.toFixed(1)}</b> · synergia aktywnej szóstki: <b>${L.syn.toFixed(0)}</b>${MF.altDup ? " · ⚠ nie znaleziono nowej konfiguracji, wynik powtarza się" : ""}${MF.altN ? ` · alternatywa #${MF.altN}` : ""}</div>`;
  if (L.left.length) {
    const li = L.leftInfo;
    head += `<div class="card" style="margin:10px 0 0"><b>Bez fuzji:</b> ${mfImg(mfMon(li.item.id).id)} ${mfName(li.item)} — nieparzysta liczba Pokémonów.
      <div class="mini">Dlaczego on: najlepsza para dałaby tylko ${li.best.toFixed(1)} (średnia z 3 najlepszych: ${li.avg3.toFixed(1)}), to ${li.rank}. najmniejszy potencjał z ${li.of}.
      ${li.alts ? "Gdyby zamiast niego bez pary został: " + li.alts.map(a => `${mfName(a.item)} (suma niższa o ${a.delta.toFixed(1)})`).join(", ") + "." : "Przy tak długiej liście nie liczę wszystkich wariantów — wybór wynika z dopasowania i synergii."}</div></div>`;
  }
  head += `</div>`;
  $("mfsummary").innerHTML = head;
  const order = L.pairs.map((p, i) => ({ p, i, a: L.active.has(i) })).sort((x, y) => (y.a - x.a) || (y.p.w - x.p.w));
  $("mfcards").innerHTML = (L.pairs.length > 6 ? `<h3>Aktywna szóstka</h3>` : "") + order.map(({ p, a }, n) =>
    (L.pairs.length > 6 && n === 6 ? `<h3>Rezerwa</h3>` : "") + mfCard(p, n + 1, L.goal, L.pairs.length > 6 ? (a ? " · ⭐ aktywna" : " · rezerwa") : "")).join("");
  const actEv = [...L.active].map(i => L.pairs[i].ev), allEv = L.pairs.map(p => p.ev);
  $("mfteam").innerHTML = mfTeamAnalysis(actEv, L.pairs.length > 6 ? "Analiza aktywnej szóstki" : "Analiza całego zestawu") + (L.pairs.length > 6 ? mfTeamAnalysis(allEv, "Analiza wszystkich fuzji") : "");
  mfActions();
}
function mfBuildList() { // pairs to act on: the active six in mass mode, otherwise the displayed ranking
  const L = MF.last; if (!L) return [];
  return L.mode === "best" ? L.pairs : [...L.active].map(i => L.pairs[i]);
}
function mfExportText(pairs) {
  return pairs.map(p => { const ev = p.ev, bd = ev.build, f = ev.f;
    const evs = ["HP", "Atk", "Def", "SpA", "SpD", "Spe"].map((n, i) => bd.evs[i] ? `${bd.evs[i]} ${n}` : null).filter(Boolean).join(" / ");
    return `${cap(f.h.name)} / ${cap(f.b.name)} @ ${ev.item}\nAbility: ${abName(bd.ability)}\nLevel: ${bd.lvl}\nEVs: ${evs}\n${bd.nature} Nature\n${ev.picks.map(x => "- " + cap(x.m.n)).join("\n")}\n# Głowa: ${cap(f.h.name)}${p.head.shiny ? " (shiny)" : ""}, Ciało: ${cap(f.b.name)}${p.body.shiny ? " (shiny)" : ""} · ocena ${ev.r.total} (${ev.r.grade}) · rola: ${ev.role}`; }).join("\n\n");
}
function mfActions() {
  const L = MF.last; if (!L) { $("mfactions").innerHTML = ""; return; }
  $("mfactions").innerHTML = `<div class="card"><div class="actions">
    <button data-mf="saveset">💾 Zapisz zestaw</button>
    <button data-mf="exportset">📤 Eksport buildów</button>
    <button data-mf="teamall">➕ Dodaj ${L.mode === "best" ? "wyświetlone (max 6)" : "aktywną szóstkę"} do Team Buildera</button></div>
    <textarea id="mfexport" rows="8" hidden readonly></textarea><div id="mfexmsg" class="hint"></div></div>`;
}
function mfSavedRender() {
  const sets = store.get("mfsets", []);
  $("mfsetcount").textContent = `(${sets.length})`;
  $("mfsets").innerHTML = sets.length ? sets.map((s, i) => `<div class="row"><span><b>${s.name}</b> <span class="mini">${s.pairs.map(p => `${cap(mfMon(p.build.h).name)}/${cap(mfMon(p.build.b).name)} (${p.grade})`).join(", ")}</span></span>
    <span><button data-mfs="team" data-i="${i}">+ Drużyna</button> <button data-mfs="export" data-i="${i}">Eksport</button> <button data-mfs="rm" data-i="${i}">✕</button></span></div>`).join("")
    : `<p class="hint">Brak zapisanych zestawów.</p>`;
}

/* ---------- Lista Pokémonów ---------- */
function mfSave() { store.set("mf", { list: MF.list, excl: [...MF.excl], locks: MF.locks, seq: MF.seq, goal: $("mfgoal").value, mode: $("mfmode").value, ds: $("mfds").checked }); }
function mfFind(name) {
  const v = name.trim().toLowerCase().replace(/['.]/g, "").replace(/[\s_]+/g, "-").replace(/^#/, "");
  if (!v) return null;
  if (byName[v]) return byName[v];
  if (/^\d+$/.test(v)) return mons[+v - 1] || null;
  const c = mons.filter(m => m.name.startsWith(v)); return c.length === 1 ? c[0] : null;
}
function mfAdd(id, qty, shiny) { for (let i = 0; i < qty; i++) MF.list.push({ u: MF.seq++, id, shiny: !!shiny }); }
function mfRenderList() {
  $("mfcount").textContent = MF.list.length;
  $("mflist").innerHTML = MF.list.map(x => `<div class="mon ${MF.excl.has(x.u) ? "ex" : ""}">${mfImg(mfMon(x.id).id)}<span>${cap(mfMon(x.id).name)}</span>
    <span class="sh" data-act="shiny" data-u="${x.u}" title="shiny">${x.shiny ? "✨" : "☆"}</span>
    <label class="inline mini"><input type="checkbox" data-act="excl" data-u="${x.u}" ${MF.excl.has(x.u) ? "checked" : ""}>bez fuzji</label>
    <button data-act="rm" data-u="${x.u}">✕</button></div>`).join("") || `<span class="hint">Lista jest pusta.</span>`;
  const opts = MF.list.map(x => `<option value="${x.u}">#${x.u} ${cap(mfMon(x.id).name)}${x.shiny ? " ✨" : ""}</option>`).join("");
  $("mfla").innerHTML = $("mflb").innerHTML = opts;
  [["smfa", "mfla"], ["smfb", "mflb"]].forEach(([i, s]) => { $(i).oninput = () => { const v = $(i).value.trim().toLowerCase(); if (!v) return;
    const o = [...$(s).options].find(x => x.text.toLowerCase().replace(/^#\d+ /, "").startsWith(v)) || [...$(s).options].find(x => x.text.toLowerCase().includes(v)); if (o) $(s).value = o.value; }; });
  $("mflocks").innerHTML = MF.locks.map((l, i) => { const a = MF.list.find(x => x.u === l.a), b = MF.list.find(x => x.u === l.b); if (!a || !b) return "";
    return `<div class="lockrow">🔒 <b>${cap(mfMon(a.id).name)}</b> #${a.u} + <b>${cap(mfMon(b.id).name)}</b> #${b.u} <span class="mini">(${l.ori === "auto" ? "najlepsza orientacja" : l.ori === "a" ? "A = głowa" : "B = głowa"})</span> <button data-act="unlock" data-i="${i}">✕</button></div>`; }).join("");
  mfSave();
}
function mfPaste() {
  const txt = $("mfpaste").value, bad = []; let n = 0;
  txt.split(/[,\n;]+/).forEach(tok => { tok = tok.trim(); if (!tok) return;
    let shiny = /shiny|✨|\*/i.test(tok); tok = tok.replace(/shiny|✨|\*/ig, "").trim();
    let qty = 1; const q = tok.match(/(?:^|\s)[x×]\s*(\d+)\s*$/i) || tok.match(/^(\d+)\s*[x×]\s*/i);
    if (q) { qty = Math.min(30, +q[1]); tok = tok.replace(q[0], " ").trim(); }
    const m = mfFind(tok); if (m) { mfAdd(m.id, qty, shiny); n += qty; } else bad.push(tok); });
  $("mfpastemsg").textContent = `Dodano ${n}.` + (bad.length ? ` Nie rozpoznano: ${bad.join(", ")}` : "");
  mfRenderList();
}

/* ---------- Autotest ---------- */
function mfSelfTest() {
  const out = [], ok = (n, c, d = "") => out.push(`${c ? "✅" : "❌"} ${n}${d ? " — " + d : ""}`);
  const rnd = mfRng(42);
  const mat = m => { const W = new Float64Array(m * m).fill(-Infinity); for (let i = 0; i < m; i++) for (let j = i + 1; j < m; j++) W[i * m + j] = W[j * m + i] = Math.round(rnd() * 1000) / 10; return W; };
  const brute = (m, W) => { let best = -1; const used = new Array(m).fill(false);
    const rec = (i, sum, cnt) => { while (i < m && used[i]) i++; if (i >= m) { const s = sum + cnt * MF_OFFSET; if (s > best) best = s; return; }
      used[i] = true; rec(i + 1, sum, cnt); // i left out
      for (let j = i + 1; j < m; j++) if (!used[j]) { used[j] = true; rec(i + 1, sum + W[i * m + j], cnt + 1); used[j] = false; }
      used[i] = false; };
    rec(0, 0, 0); return best; };
  // 1) DP == brute force
  let okAll = true, cnt = 0;
  for (let m = 2; m <= 9; m++) for (let t = 0; t < 30; t++) { const W = mat(m), r = mfDP(m, W), b = brute(m, W) - Math.floor(m / 2) * MF_OFFSET;
    cnt++; if (Math.abs(r.total - b) > 1e-6) okAll = false;
    const used = new Set(); r.pairs.forEach(([i, j]) => { if (used.has(i) || used.has(j)) okAll = false; used.add(i); used.add(j); }); r.left.forEach(i => { if (used.has(i)) okAll = false; used.add(i); });
    if (used.size !== m || r.left.length !== m % 2) okAll = false; }
  ok(`DP = brute force (m=2..9, ${cnt} losowych instancji), każdy węzeł użyty raz, liczba pominiętych = m mod 2`, okAll);
  // 2) heuristic vs exact at m=20 and 17 (odd)
  for (const m of [16, 17, 20]) { let worst = 0, sum = 0; const T = 12;
    for (let t = 0; t < T; t++) { const W = mat(m), ex = mfDP(m, W), he = mfHeuristic(m, W, 120, t + 1); const gap = (ex.total - he.total) / ex.total * 100; worst = Math.max(worst, gap); sum += gap; }
    ok(`Heurystyka vs optimum, m=${m}`, worst < 2, `średnia luka ${(sum / T).toFixed(3)}%, maks ${worst.toFixed(3)}%`); }
  // 3) end-to-end uniqueness with real data & duplicates
  const sample = ["pikachu", "pikachu", "pikachu", "gengar", "lugia", "regigigas", "gyarados", "charizard", "dragonite", "alakazam", "blissey"].map(n => byName[n]).filter(Boolean);
  const items = sample.map((m, i) => ({ u: 9000 + i, id: m.id, shiny: i % 2 === 0 }));
  const evalSet = (its, goal) => { const m = its.length, P = its.map((a, i) => its.map((b, j) => i === j ? null : mfPair(a, b, goal)));
    const W = new Float64Array(m * m).fill(-Infinity); for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) if (i !== j) W[i * m + j] = P[i][j].w;
    const r = mfMatch(m, W); return { r, P }; };
  const chk = (its, r) => { const used = new Map(); r.pairs.forEach(([i, j]) => { used.set(i, (used.get(i) || 0) + 1); used.set(j, (used.get(j) || 0) + 1); }); r.left.forEach(i => used.set(i, (used.get(i) || 0) + 1));
    return [...used.values()].every(v => v === 1) && used.size === its.length; };
  const t1 = performance.now(); const odd = evalSet(items, "balanced");
  ok(`11 Pokémonów (3× Pikachu) — nieparzysta lista`, chk(items, odd.r) && odd.r.pairs.length === 5 && odd.r.left.length === 1, `5 par + 1 bez fuzji, ${(performance.now() - t1).toFixed(0)} ms`);
  const even = evalSet(items.slice(0, 10), "pvp");
  ok(`10 Pokémonów — parzysta lista`, chk(items.slice(0, 10), even.r) && even.r.pairs.length === 5 && even.r.left.length === 0);
  // 4) optimality vs greedy on real weights
  const greedy = (() => { const m = 10, es = []; for (let i = 0; i < m; i++) for (let j = i + 1; j < m; j++) es.push([i, j, even.P[i][j].w]); es.sort((a, b) => b[2] - a[2]); const u = new Set(); let s = 0; es.forEach(([i, j, w]) => { if (!u.has(i) && !u.has(j)) { u.add(i); u.add(j); s += w; } }); return s; })();
  ok(`Matching ≥ greedy (realne wagi, cel PvP)`, even.r.total + 1e-9 >= greedy, `matching ${even.r.total.toFixed(1)} vs greedy ${greedy.toFixed(1)}`);
  // 5) large list through the heuristic path (22 items)
  const big = []; for (let i = 0; i < 22; i++) big.push({ u: 7000 + i, id: ((i * 23) % 250) + 1, shiny: true });
  const t2 = performance.now(); const bg = evalSet(big, "balanced");
  ok(`22 Pokémonów (ścieżka heurystyczna)`, chk(big, bg.r) && bg.r.pairs.length === 11 && !bg.r.exact, `${(performance.now() - t2).toFixed(0)} ms`);
  return out;
}

/* ---------- Init ---------- */
function initMassFuse() {
  const saved = store.get("mf", null);
  $("mfgoal").innerHTML = Object.entries(MFG).map(([k, v]) => `<option value="${k}">${v[0]} — ${v[1]}</option>`).join("");
  if (saved) { MF.list = saved.list || []; MF.excl = new Set(saved.excl || []); MF.locks = saved.locks || []; MF.seq = saved.seq || 1;
    $("mfgoal").value = saved.goal || "balanced"; $("mfmode").value = saved.mode || "mass"; $("mfds").checked = !!saved.ds; }
  mfRenderList(); mfSavedRender();
  const add = () => { const m = mfFind($("mfname").value); if (!m) { $("mfname").style.borderColor = "#e07a7a"; return; }
    $("mfname").style.borderColor = ""; mfAdd(m.id, Math.max(1, Math.min(30, +$("mfqty").value || 1)), $("mfshiny").checked); $("mfname").value = ""; mfRenderList(); };
  $("mfadd").onclick = add; $("mfname").addEventListener("keydown", e => { if (e.key === "Enter") add(); });
  $("mfname").addEventListener("input", () => { const v = $("mfname").value.trim().toLowerCase(); if (byName[v]) $("mfname").style.borderColor = ""; });
  $("mfpastebtn").onclick = mfPaste;
  $("mfclear").onclick = () => { MF.list = []; MF.excl.clear(); MF.locks = []; mfRenderList(); };
  $("mflist").onclick = e => { const d = e.target.dataset, u = +d.u;
    if (d.act === "rm") { MF.list = MF.list.filter(x => x.u !== u); MF.excl.delete(u); MF.locks = MF.locks.filter(l => l.a !== u && l.b !== u); mfRenderList(); }
    if (d.act === "shiny") { const x = MF.list.find(x => x.u === u); x.shiny = !x.shiny; mfRenderList(); } };
  $("mflist").onchange = e => { if (e.target.dataset.act === "excl") { const u = +e.target.dataset.u; e.target.checked ? MF.excl.add(u) : MF.excl.delete(u); mfRenderList(); } };
  $("mflock").onclick = () => { const a = +$("mfla").value, b = +$("mflb").value; if (!a || !b || a === b) return;
    if (MF.locks.some(l => [l.a, l.b].includes(a) || [l.a, l.b].includes(b))) return; MF.locks.push({ a, b, ori: $("mflo").value }); mfRenderList(); };
  $("mflocks").onclick = e => { if (e.target.dataset.act === "unlock") { MF.locks.splice(+e.target.dataset.i, 1); mfRenderList(); } };
  ["mfgoal", "mfmode", "mfds"].forEach(id => $(id).onchange = mfSave);
  $("mfrun").onclick = () => mfRun(false);
  $("mfalt").onclick = () => mfRun(true);
  $("mftest").onclick = () => { $("mftestout").textContent = "Testuję…"; setTimeout(() => { $("mftestout").textContent = mfSelfTest().join("\n"); }, 20); };
  const find = k => MF.last?.pairs.find(p => `${p.head.id}-${p.body.id}` === k);
  const pushTeam = build => { if (TEAM.length >= 6) return false; TEAM.push(JSON.parse(JSON.stringify(build))); store.set("team", TEAM); renderTeam(); return true; };
  $("tab-mf").addEventListener("click", e => { const d = e.target.dataset; if (d.mf) { const p = d.hk && find(d.hk);
    if (d.mf === "team" && p) { e.target.textContent = pushTeam(p.ev.build) ? "✓ Dodano" : "Drużyna pełna (6)"; }
    if (d.mf === "open" && p) { $("head").value = p.head.id; $("body").value = p.body.id; showTab("calc"); renderResult(); scrollTo(0, 0); }
    if (d.mf === "custom" && p) loadBuild(p.ev.build, -1);
    if (d.mf === "teamall") { let n = 0; for (const p of mfBuildList()) { if (!pushTeam(p.ev.build)) break; n++; } $("mfexmsg").textContent = `Dodano ${n} fuzji do Team Buildera (limit 6 slotów).`; }
    if (d.mf === "exportset") { const t = mfExportText(mfBuildList()); const ta = $("mfexport"); ta.value = t; ta.hidden = false; ta.select();
      try { navigator.clipboard.writeText(t).then(() => $("mfexmsg").textContent = "Skopiowano do schowka.", () => $("mfexmsg").textContent = "Zaznacz i skopiuj tekst ręcznie."); } catch { $("mfexmsg").textContent = "Zaznacz i skopiuj tekst ręcznie."; }
      try { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([t], { type: "text/plain" })); a.download = "mass-fuse-builds.txt"; a.click(); } catch {} }
    if (d.mf === "saveset") { const sets = store.get("mfsets", []), L = MF.last; const ps = mfBuildList();
      sets.push({ name: `Zestaw ${sets.length + 1} · ${MFG[L.goal][0]} · ${new Date().toLocaleDateString("pl-PL")}`, pairs: ps.map(p => ({ build: p.ev.build, grade: p.ev.r.grade })) });
      store.set("mfsets", sets); mfSavedRender(); $("mfexmsg").textContent = "Zestaw zapisany."; } }
    if (d.mfs) { const sets = store.get("mfsets", []), s = sets[+d.i]; if (!s) return;
      if (d.mfs === "rm") { sets.splice(+d.i, 1); store.set("mfsets", sets); mfSavedRender(); }
      if (d.mfs === "team") { let n = 0; for (const p of s.pairs) { if (!pushTeam(p.build)) break; n++; } $("mftestout").textContent = `Dodano ${n} fuzji do drużyny.`; }
      if (d.mfs === "export") { const ps = s.pairs.map(p => { const ev = mfEval(p.build.h, p.build.b); return { head: { id: p.build.h }, body: { id: p.build.b }, ev: { ...ev, build: p.build } }; });
        $("mftestout").textContent = mfExportText(ps); } } });
}
