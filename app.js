const STAT_KEYS = ["hp","atk","def","spa","spd","spe"];
const STAT_NAMES = ["HP","Atak","Obrona","Sp. Atak","Sp. Obrona","Szybkość"];
const SPRITE = id => `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${mons[id - 1].nat}.png`; // IF ids differ from national dex above #251
const $ = id => document.getElementById(id);
const cap = s => s.split("-").map(w => w[0].toUpperCase() + w.slice(1)).join(" ");
const badge = t => `<span class="type ${t}">${t}</span>`;
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem("ifd-" + k)) ?? d; } catch { return d; } },
  set: (k, v) => localStorage.setItem("ifd-" + k, JSON.stringify(v)) };
let FAVS = [], TEAM = [], BUILDS = [], ABDESC = {};
const key = (h, b) => `${h}-${b}`;
let mons = [], byName = {}, rows = [], shown = 50, MOVES = {}, LEARN = {}, CHART = {}, TYPES = [];

// Head gives HP/SpA/SpD, body gives Atk/Def/Spe (2/3 dominant + 1/3 other, floored).
function fuse(h, b) {
  const hs = h.stats, bs = b.stats, dom = [0, 3, 4];
  // Game code (FusedSpecies.rb): floor(2*dominant/3) + floor(other/3)
  const calc = (d, o) => Math.floor(2 * d / 3) + Math.floor(o / 3);
  const stats = hs.map((_, i) => dom.includes(i) ? calc(hs[i], bs[i]) : calc(bs[i], hs[i]));
  // type1 = head type1 (Normal/Flying head gives Flying); type2 = body type2, or body type1 if type2 == type1
  const t1 = h.types[0] === "normal" && h.types[1] === "flying" ? "flying" : h.types[0];
  let t2 = b.types[1]; if (t2 === t1) t2 = b.types[0];
  const types = t2 !== t1 ? [t1, t2] : [t1];
  const o = { h, b, stats, types, bst: stats.reduce((a, c) => a + c, 0) };
  STAT_KEYS.forEach((k, i) => o[k] = stats[i]);
  return o;
}
const cur = () => fuse(mons[$("head").value - 1], mons[$("body").value - 1]);

/* ---------- Kalkulator ---------- */
/* ---------- Ewolucje ---------- */
let KIDS = {};
function family(id) {
  let root = mons[id - 1]; while (root.from && mons[root.from - 1]) root = mons[root.from - 1];
  const out = [], walk = (m, d) => { out.push({ m, d }); (KIDS[m.id] || []).forEach(k => walk(k, d + 1)); };
  walk(root, 0); return out;
}
function renderEvo(side) {
  const sel = $(side), id = +sel.value, fam = family(id), box = $("evo-" + side);
  const nexts = KIDS[id] || [], prev = mons[id - 1].from && mons[mons[id - 1].from - 1];
  if (fam.length < 2) { box.innerHTML = `<span class="mini">brak ewolucji</span>`; return; }
  box.innerHTML = (prev ? `<button class="evb" data-side="${side}" data-to="${prev.id}">▼ Cofnij do ${cap(prev.name)}</button>` : "") +
    nexts.map(n => `<button class="evb up" data-side="${side}" data-to="${n.id}">▲ Ewoluuj w ${cap(n.name)}</button>`).join("") +
    `<div class="chain">${fam.map(({ m, d }) => `<button class="chip2 ${m.id === id ? "on" : ""}" data-side="${side}" data-to="${m.id}" style="margin-left:${d * 8}px">${cap(m.name)}</button>`).join("")}</div>`;
}
function syncSearch() {
  [["sh", "head"], ["sb", "body"]].forEach(([i, s]) => { if (document.activeElement !== $(i)) $(i).value = ""; });
}
function bindSearch(pairs = [["sh", "head"], ["sb", "body"]], after = renderResult) {
  pairs.forEach(([i, s]) => {
    const pick = () => { const v = $(i).value.trim().toLowerCase().replace(/^#/, "");
      const m = byName[v] || (/^\d+$/.test(v) ? mons[+v - 1] : null) ||
        (v.length >= 3 ? mons.find(x => x.name.startsWith(v)) : null);
      if (m) { $(s).value = m.id; after(); } };
    $(i).addEventListener("input", () => { const v = $(i).value.trim().toLowerCase(); if (byName[v]) pick(); });
    $(i).addEventListener("change", () => { pick(); $(i).value = ""; });
    $(i).addEventListener("keydown", e => { if (e.key === "Enter") { pick(); $(i).value = ""; $(i).blur(); } });
  });
}
function renderResult() {
  renderEvo("head"); renderEvo("body");
  const f = cur(), {h, b} = f;
  $("result").innerHTML = `
    <div class="sprites"><img src="${SPRITE(h.id)}" alt=""><span>+</span><img src="${SPRITE(b.id)}" alt=""></div>
    <h2>${cap(h.name)} / ${cap(b.name)}</h2>
    <div>${f.types.map(badge).join(" ")}</div>
    ${f.stats.map((v, i) => `<div class="stat"><span>${STAT_NAMES[i]}</span><div class="bar"><i style="width:${Math.min(100, v / 2)}%"></i></div><b>${v}</b></div>`).join("")}
    <div class="bst">BST: <b>${f.bst}</b></div>${defenseHtml(f.types)}
    ${abilitiesHtml(f)}${reverseHtml(f)}
    <div class="actions">
      <button data-act="fav">${FAVS.includes(key(h.id, b.id)) ? "★ Zapisana" : "☆ Zapisz"}</button>
      <button data-act="team">+ Do drużyny</button>
      <button data-act="customize">🛠 Personalizuj</button>
      <button data-act="link">🔗 Kopiuj link</button></div>`;
  location.hash = `h=${h.id}&b=${b.id}`;
  renderBest();
  renderMoves();
}
const abName = n => ABDESC[n]?.n || cap(n), abDesc = n => ABDESC[n]?.d || "";
// Game code: regular = [body ab0, head ab0]; extra slots = ab1 of each and hidden ability of each
function fusedAbilities(f) {
  const out = new Map(), rank = { reg: 0, alt: 1, hid: 2 };
  const add = (n, tag, side) => { if (!n) return; const e = out.get(n) || { n, tag, from: [] };
    if (!e.from.includes(side)) e.from.push(side); if (rank[tag] < rank[e.tag]) e.tag = tag; out.set(n, e); };
  add(f.b.ab[0], "reg", "ciało"); add(f.h.ab[0], "reg", "głowa");
  add(f.b.ab[1], "alt", "ciało"); add(f.h.ab[1], "alt", "głowa");
  add(f.b.ha[0], "hid", "ciało"); add(f.h.ha[0], "hid", "głowa");
  return [...out.values()];
}
function abilitiesHtml(f) {
  const TAG = { reg: "", alt: " (druga)", hid: " (ukryta)" };
  return `<div class="abil"><b>Zdolności</b> <span class="hint">(z kodu gry: zdolności obu składników)</span>` +
    fusedAbilities(f).map(e => `<div><span class="ab">${abName(e.n)}${TAG[e.tag]}</span> <span class="mini">${e.from.join("+")}</span> — ${abDesc(e.n)}</div>`).join("") + `</div>`;
}
function reverseHtml(f) {
  if (f.h === f.b) return "";
  const r = fuse(f.b, f.h);
  const diff = f.stats.map((v, i) => { const d = r.stats[i] - v;
    return `<span class="${d > 0 ? "up" : d < 0 ? "down" : ""}">${["HP","Atk","Def","SpA","SpD","Spe"][i]} ${r.stats[i]}${d ? ` (${d > 0 ? "+" : ""}${d})` : ""}</span>`; }).join(" · ");
  return `<div class="rev"><b>Odwrócona fuzja</b> (${cap(f.b.name)} / ${cap(f.h.name)}) ${r.types.map(badge).join(" ")} — BST ${r.bst} (${r.bst - f.bst >= 0 ? "+" : ""}${r.bst - f.bst})
    <div class="mini">${diff}</div></div>`;
}
function typeMult(att, types) { return types.reduce((m, d) => m * (CHART[att]?.[d] ?? 1), 1); }
function defenseHtml(types) {
  const w = [], r = [];
  TYPES.forEach(a => { const m = typeMult(a, types);
    if (m > 1) w.push(`${badge(a)}×${m}`); else if (m < 1) r.push(`${badge(a)}×${m}`); });
  return `<div class="def"><div><b>Słabości:</b> ${w.join(" ") || "—"}</div><div><b>Odporności:</b> ${r.join(" ") || "—"}</div></div>`;
}

let mtab = "l";
function fusedMoves(f) {
  const map = new Map();
  [["h", f.h], ["b", f.b]].forEach(([side, p]) => {
    const l = LEARN[p.id]; if (!l) return;
    const add = (id, kind, lvl) => {
      let e = map.get(id); if (!e) map.set(id, e = { id, kinds: {}, from: new Set() });
      e.kinds[kind] = Math.min(e.kinds[kind] ?? 999, lvl ?? 0); e.from.add(side);
    };
    l.l.forEach(([id, lv]) => add(id, "l", lv));
    ["t", "u", "e"].forEach(k => l[k].forEach(id => add(id, k, 0)));
  });
  return [...map.values()];
}
function renderMoves() {
  const f = cur(), q = $("mq").value.toLowerCase().trim();
  let list = fusedMoves(f).map(e => ({...e, m: MOVES[e.id]})).filter(e => e.m);
  if (mtab !== "all") list = list.filter(e => mtab in e.kinds);
  if (q) list = list.filter(e => (e.m.n + " " + e.m.t).includes(q.replace(/ /g, "-")) || (e.m.n.replace(/-/g, " ") + " " + e.m.t).includes(q));
  if ($("mdmg").checked) list = list.filter(e => e.m.p > 0);
  if ($("mstab").checked) list = list.filter(e => f.types.includes(e.m.t) && e.m.p > 0);
  list.sort((a, b) => mtab === "l" ? a.kinds.l - b.kinds.l : (b.m.p - a.m.p) || a.m.n.localeCompare(b.m.n));
  $("mcount").textContent = `(${list.length})`;
  $("mtbl").querySelector("tbody").innerHTML = list.map(e => {
    const stab = f.types.includes(e.m.t) && e.m.p > 0 ? " ★" : "";
    const lv = "l" in e.kinds ? e.kinds.l : "—";
    const src = [...e.from].map(s => s === "h" ? "głowa" : "ciało").join("+");
    return `<tr><td>${lv}</td><td>${cap(e.m.n)}${stab}</td><td>${badge(e.m.t)}</td><td>${e.m.c}</td><td>${e.m.p || "—"}</td><td>${e.m.a || "—"}</td><td>${e.m.pp}</td><td>${src}</td></tr>`;
  }).join("");
}

/* ---------- Asystent ---------- */
const ROLE = {
  balanced: f => f.bst,
  phys: f => f.atk * 1.6 + f.spe * 1.0 + f.hp * 0.5 + f.def * 0.3 + f.spd * 0.3,
  spec: f => f.spa * 1.6 + f.spe * 1.0 + f.hp * 0.5 + f.def * 0.3 + f.spd * 0.3,
  tank: f => f.hp * 1.4 + f.def * 1.2 + f.spd * 1.2 + f.atk * 0.2 + f.spa * 0.2,
  fast: f => f.spe * 2.2 + Math.max(f.atk, f.spa) * 1.2 + f.hp * 0.4,
};
function defScore(types) {
  let s = 0;
  TYPES.forEach(a => { const m = typeMult(a, types);
    s += m === 0 ? 3 : m <= 0.25 ? 3 : m < 1 ? 1.5 : m >= 4 ? -4 : m > 1 ? -2 : 0; });
  return s;
}
function moveScore(f, role) {
  const best = {};
  fusedMoves(f).forEach(e => { const m = MOVES[e.id]; if (!m || m.p <= 0 || !m.a) return;
    const stab = f.types.includes(m.t) ? 1.5 : 1;
    const eff = m.p * stab * Math.min(m.a, 100) / 100;
    const cls = m.c; if (!best[cls] || eff > best[cls]) best[cls] = eff; });
  const mainClass = role === "spec" ? "special" : role === "phys" ? "physical" : null;
  const top = mainClass ? best[mainClass] || 0 : Math.max(best.physical || 0, best.special || 0);
  const types = new Set(fusedMoves(f).map(e => MOVES[e.id]).filter(m => m && m.p >= 60).map(m => m.t));
  return { top, coverage: types.size, score: top * 0.6 + types.size * 3 };
}
function reasons(f, ms) {
  const out = [`BST ${f.bst}`];
  if (f.spe >= 100) out.push("bardzo szybki");
  if (f.atk >= 120 || f.spa >= 120) out.push("potężny atak");
  if (f.hp + f.def + f.spd >= 290) out.push("wytrzymały");
  const d = TYPES.filter(a => typeMult(a, f.types) > 1).length;
  out.push(d <= 3 ? `tylko ${d} słabości` : `${d} słabości`);
  if (ms.coverage >= 8) out.push(`pokrycie ${ms.coverage} typów ruchami`);
  if (ms.top >= 110) out.push("mocny ruch STAB");
  return out;
}
function suggest() {
  const wantTypes = [...document.querySelectorAll("#atypes .chip.on")].map(c => c.dataset.t);
  const all = $("tmode").value === "all", role = $("role").value, minb = +$("abst").value || 0;
  const favs = ["fav1", "fav2", "fav3"].map(i => byName[$(i).value.trim().toLowerCase()]).filter(Boolean);
  const fm = $("favmode").value, noLeg = $("nolegend").checked;
  let list = rows.filter(f => {
    if (f.bst < minb) return false;
    if (noLeg && (f.h.legendary || f.b.legendary)) return false;
    if (wantTypes.length) {
      const ok = all ? wantTypes.every(t => f.types.includes(t)) : wantTypes.some(t => f.types.includes(t));
      if (!ok) return false;
    }
    if (favs.length) {
      const ids = new Set(favs.map(p => p.id));
      const ok = fm === "head" ? ids.has(f.h.id) : fm === "body" ? ids.has(f.b.id) : ids.has(f.h.id) || ids.has(f.b.id);
      if (!ok) return false;
    }
    return true;
  });
  list.forEach(f => f.pre = ROLE[role](f) + defScore(f.types) * 3);
  list.sort((a, b) => b.pre - a.pre);
  const top = list.slice(0, 300).map(f => { const ms = moveScore(f, role); return { f, ms, total: f.pre + ms.score }; });
  top.sort((a, b) => b.total - a.total);
  const res = top.slice(0, 10);
  $("suggestions").innerHTML = res.length
    ? `<h2>Propozycje <small>(${list.length} pasujących fuzji)</small></h2>` + res.map(({f, ms}, i) => `
      <div class="card sug" data-h="${f.h.id}" data-b="${f.b.id}">
        <div class="rank">${i + 1}</div>
        <div><b>${cap(f.h.name)} / ${cap(f.b.name)}</b> ${f.types.map(badge).join(" ")}
          <div class="mini">${f.stats.map((v, k) => `${["HP","Atk","Def","SpA","SpD","Spe"][k]} ${v}`).join(" · ")}</div>
          <div class="why">${reasons(f, ms).join(" • ")}</div></div>
        <button class="open">Pokaż ruchy</button></div>`).join("")
    : `<p class="card">Brak fuzji spełniających warunki — poluzuj filtry (np. obniż min BST).</p>`;
}

/* ---------- Drużyna i zapisane ---------- */
const entryKey = e => typeof e === "string" ? e : `${e.h}-${e.b}`;
const fromKey = k => { const [h, b] = entryKey(k).split("-").map(Number); return fuse(mons[h - 1], mons[b - 1]); };
const fname = f => `${cap(f.h.name)} / ${cap(f.b.name)}`;
function renderFavs() {
  $("favcount").textContent = `(${FAVS.length})`;
  $("favs").innerHTML = FAVS.length ? FAVS.map(k => { const f = fromKey(k);
    return `<div class="row"><span><b>${fname(f)}</b> ${f.types.map(badge).join(" ")} <span class="mini">BST ${f.bst}</span></span>
      <span><button data-act="open" data-k="${k}">Otwórz</button> <button data-act="tofavteam" data-k="${k}">+ Drużyna</button> <button data-act="rmfav" data-k="${k}">✕</button></span></div>`; }).join("")
    : `<p class="hint">Brak zapisanych fuzji — użyj „☆ Zapisz” w kalkulatorze.</p>`;
}
function renderTeam() {
  $("tsize").textContent = `(${TEAM.length}/6)`;
  const fs = TEAM.map(fromKey);
  $("team").innerHTML = fs.map((f, i) => { const e = TEAM[i], custom = typeof e !== "string";
    return `<div class="slot"><b>${fname(f)}</b><div>${f.types.map(badge).join(" ")}</div>
    <div class="mini">BST ${f.bst}${custom ? ` · Lv ${e.lvl} · ${e.nature}` : ""}</div>
    ${custom ? `<div class="mini">${e.moves.filter(Boolean).map(id => cap(MOVES[id]?.n || "?")).join(", ") || "brak ruchów"}</div><div class="mini">Ocena: <b>${rateBuild(e).grade}</b> (${rateBuild(e).total})</div>` : ""}
    <div><button data-act="editteam" data-i="${i}">${custom ? "Edytuj" : "Personalizuj"}</button> <button data-act="openteam" data-i="${i}">Otwórz</button> <button data-act="rmteam" data-i="${i}">✕</button></div></div>`; }).join("")
    || `<p class="hint">Drużyna jest pusta.</p>`;
  if (!fs.length) { $("tanalysis").innerHTML = ""; return; }
  const rowsT = TYPES.map(a => { let w = 0, r = 0; fs.forEach(f => { const m = typeMult(a, f.types); if (m > 1) w++; else if (m < 1) r++; });
    return { a, w, r }; });
  const bad = rowsT.filter(x => x.w > x.r && x.w >= 2);
  const hitTypes = new Set(fs.flatMap(f => f.types));
  const uncovered = TYPES.filter(d => ![...hitTypes].some(t => (CHART[t]?.[d] ?? 1) > 1));
  const avg = Math.round(fs.reduce((s, f) => s + f.bst, 0) / fs.length);
  $("tanalysis").innerHTML = `<div class="analysis">
    <div><b>Średni BST:</b> ${avg} · <b>Średnia szybkość:</b> ${Math.round(fs.reduce((s, f) => s + f.spe, 0) / fs.length)}</div>
    <div><b>Wspólne słabości:</b> ${bad.map(x => `${badge(x.a)} (${x.w} słabych / ${x.r} odpornych)`).join(" ") || "brak poważnych"}</div>
    <div><b>Typy bez super-skutecznego STAB:</b> ${uncovered.map(badge).join(" ") || "pełne pokrycie"}</div>
    <div class="tgrid">${rowsT.map(x => `<span class="tcell ${x.w > x.r ? "bad" : x.r > x.w ? "good" : ""}">${badge(x.a)}<i>${x.w}↓ ${x.r}↑</i></span>`).join("")}</div></div>`;
}
function suggestTeam() {
  if (TEAM.length >= 6) { $("tsug").innerHTML = `<p class="hint">Drużyna jest pełna.</p>`; return; }
  const fs = TEAM.map(fromKey);
  const weak = TYPES.map(a => ({ a, n: fs.filter(f => typeMult(a, f.types) > 1).length })).filter(x => x.n);
  const have = new Set(fs.flatMap(f => f.types));
  const unc = TYPES.filter(d => !fs.length || ![...have].some(t => (CHART[t]?.[d] ?? 1) > 1));
  const used = new Set(TEAM.flatMap(k => entryKey(k).split("-")));
  const scored = rows.filter(f => f.bst >= 480 && !f.h.legendary && !f.b.legendary).map(f => {
    let s = f.bst / 40;
    weak.forEach(({ a, n }) => { const m = typeMult(a, f.types); s += (m === 0 ? 3 : m < 1 ? 2 : m > 1 ? -2 : 0) * n; });
    unc.forEach(d => { if (f.types.some(t => (CHART[t]?.[d] ?? 1) > 1)) s += 2; });
    s += defScore(f.types) * 0.5;
    if (used.has(String(f.h.id)) || used.has(String(f.b.id))) s -= 3;
    return { f, s }; }).sort((a, b) => b.s - a.s).slice(0, 5);
  $("tsug").innerHTML = `<h3>Propozycje do uzupełnienia</h3>` + scored.map(({ f }) =>
    `<div class="row"><span><b>${fname(f)}</b> ${f.types.map(badge).join(" ")} <span class="mini">BST ${f.bst}</span></span>
     <button data-act="addsug" data-k="${key(f.h.id, f.b.id)}">+ Dodaj</button></div>`).join("");
}

/* ---------- Tabela ---------- */
function buildTable() {
  const q = $("q").value.toLowerCase().trim(), minb = +$("minbst").value || 0, key = $("sort").value;
  const list = rows.filter(r => r.bst >= minb && (!q || (r.h.name + " " + r.b.name + " " + r.types.join(" ")).includes(q)));
  list.sort((a, b) => key === "id" ? a.h.id - b.h.id || a.b.id - b.b.id : b[key] - a[key]);
  $("count").textContent = `(${list.length})`;
  $("tbl").querySelector("tbody").innerHTML = list.slice(0, shown).map(r =>
    `<tr><td>${cap(r.h.name)}</td><td>${cap(r.b.name)}</td><td>${r.types.map(badge).join(" ")}</td>` +
    r.stats.map(v => `<td>${v}</td>`).join("") + `<td><b>${r.bst}</b></td></tr>`).join("");
  $("more").hidden = list.length <= shown;
}

/* ---------- Start ---------- */
function showTab(t) {
  document.querySelectorAll(".tab").forEach(e => e.hidden = e.id !== "tab-" + t);
  document.querySelectorAll("#tabs button").forEach(b => b.classList.toggle("on", b.dataset.tab === t));
}
Promise.all(["pokemon", "moves", "typechart", "abilities"].map(n => fetch(`data/${n}.json`).then(r => r.json())))
.then(([data, mv, chart, abd]) => {
  mons = data; ABDESC = abd; FAVS = store.get('favs', []); TEAM = store.get('team', []); BUILDS = store.get('builds', []); MOVES = mv.moves; LEARN = mv.learn; CHART = chart; TYPES = Object.keys(chart);
  migrateStorage();
  mons.forEach(m => { byName[m.name] = m; if (m.from) (KIDS[m.from] ||= []).push(m); });
  const opts = mons.map(m => `<option value="${m.id}">#${m.id} ${cap(m.name)}</option>`).join("");
  $("head").innerHTML = $("body").innerHTML = opts;
  $("monlist").innerHTML = mons.map(m => `<option value="${m.name}">`).join("");
  $("atypes").innerHTML = TYPES.map(t => `<button class="chip type ${t}" data-t="${t}">${t}</button>`).join("");
  const m = location.hash.match(/h=(\d+)&b=(\d+)/);
  $("head").value = m && +m[1] <= mons.length ? m[1] : 25; $("body").value = m && +m[2] <= mons.length ? m[2] : 6;
  for (const h of mons) for (const b of mons) if (h !== b) rows.push(fuse(h, b));
  bindSearch(); renderResult(); buildTable(); renderTeam(); renderFavs(); renderBuilds(); initExtras(); initBuilder(); if (typeof initMassFuse === "function") initMassFuse();
  $("head").onchange = $("body").onchange = renderResult;
  document.querySelector(".picker").addEventListener("click", e => { const t = e.target.closest("[data-to]");
    if (t) { $(t.dataset.side).value = t.dataset.to; renderResult(); } });
  $("swap").onclick = () => { [$("head").value, $("body").value] = [$("body").value, $("head").value]; renderResult(); };
  $("rand").onclick = () => { $("head").value = 1 + Math.floor(Math.random() * mons.length);
    $("body").value = 1 + Math.floor(Math.random() * mons.length); renderResult(); };
  ["q", "minbst", "sort"].forEach(id => $(id).oninput = () => { shown = 50; buildTable(); });
  $("more").onclick = () => { shown += 100; buildTable(); };
  document.querySelectorAll("#tabs button").forEach(b => b.onclick = () => showTab(b.dataset.tab));
  document.querySelectorAll("#mtabs button").forEach(b => b.onclick = () => {
    mtab = b.dataset.m; document.querySelectorAll("#mtabs button").forEach(x => x.classList.toggle("on", x === b)); renderMoves(); });
  ["mq", "mdmg", "mstab"].forEach(id => $(id).oninput = renderMoves);
  $("atypes").onclick = e => { if (e.target.dataset.t) e.target.classList.toggle("on"); };
  $("suggest").onclick = suggest;
  $("result").onclick = e => { const act = e.target.dataset.act; if (!act) return;
    const k = key($("head").value, $("body").value);
    if (act === "fav") { FAVS = FAVS.includes(k) ? FAVS.filter(x => x !== k) : [...FAVS, k]; store.set("favs", FAVS); renderFavs(); renderResult(); }
    if (act === "team") { if (TEAM.length >= 6) return alert("Drużyna ma już 6 fuzji."); TEAM.push(k); store.set("team", TEAM); renderTeam(); e.target.textContent = "✓ Dodano"; }
    if (act === "customize") { loadBuild(autoBuild(cur()), -1); return; }
    if (act === "link") { navigator.clipboard?.writeText(location.href); e.target.textContent = "✓ Skopiowano"; } };
  $("tab-team").onclick = e => { const d = e.target.dataset, k = d.k;
    if (d.act === "rmteam") { TEAM.splice(+d.i, 1); store.set("team", TEAM); renderTeam(); }
    if (d.act === "rmfav") { FAVS = FAVS.filter(x => x !== k); store.set("favs", FAVS); renderFavs(); renderResult(); }
    if (d.act === "tofavteam") { if (TEAM.length >= 6) return alert("Drużyna ma już 6 fuzji."); TEAM.push(k); store.set("team", TEAM); renderTeam(); }
    if (d.act === "open" || d.act === "openteam") { const [h, b] = (d.act === "openteam" ? entryKey(TEAM[+d.i]) : k).split("-"); $("head").value = h; $("body").value = b; showTab("calc"); renderResult(); scrollTo(0, 0); }
    if (d.act === "editteam") loadBuild(TEAM[+d.i], +d.i);
    if (d.act === "openbuild") loadBuild(BUILDS[+d.i], -1);
    if (d.act === "buildteam") { if (TEAM.length >= 6) return alert("Drużyna ma już 6 fuzji."); TEAM.push(JSON.parse(JSON.stringify(BUILDS[+d.i]))); store.set("team", TEAM); renderTeam(); }
    if (d.act === "rmbuild") { BUILDS.splice(+d.i, 1); store.set("builds", BUILDS); renderBuilds(); }
    if (d.act === "addsug") { TEAM.push(k); store.set("team", TEAM); renderTeam(); } };
  $("tsuggest").onclick = suggestTeam;
  $("suggestions").onclick = e => { const c = e.target.closest(".sug");
    if (c && e.target.classList.contains("open")) { $("head").value = c.dataset.h; $("body").value = c.dataset.b; showTab("calc"); renderResult(); scrollTo(0, 0); } };
});


/* ---------- Najlepszy moveset ---------- */
const NO_MOVE = new Set(["explosion","self-destruct","dream-eater","focus-punch","last-resort","fake-out","first-impression","future-sight","doom-desire","false-swipe","hidden-power","struggle","snore","belch","uproar"]);
const PEN = {};
["overheat","draco-meteor","leaf-storm","psycho-boost","close-combat","superpower","hammer-arm","v-create"].forEach(m => PEN[m] = 0.8);
["hyper-beam","giga-impact","blast-burn","frenzy-plant","hydro-cannon","rock-wrecker","roar-of-time"].forEach(m => PEN[m] = 0.55);
["solar-beam","sky-attack","skull-bash","razor-wind","fly","dig","bounce","dive","shadow-force","sky-drop","freeze-shock","ice-burn"].forEach(m => PEN[m] = 0.6);
["outrage","petal-dance","thrash"].forEach(m => PEN[m] = 0.7);
const SETUP = { physical: ["swords-dance","dragon-dance","bulk-up","hone-claws","shift-gear","agility","rock-polish"],
  special: ["nasty-plot","calm-mind","quiver-dance","tail-glow","agility","rock-polish"] };
const RECOVER = ["recover","roost","softboiled","slack-off","milk-drink","synthesis","moonlight","morning-sun","wish","rest"];
const SUPPORT = ["substitute","protect","toxic","will-o-wisp","thunder-wave","stealth-rock","reflect","light-screen"];
const AB_PREF_RAW = { "huge-power": 10, "pure-power": 10, "speed-boost": 8, "adaptability": 7, "technician": 6, "sheer-force": 6, "guts": 6,
  "multiscale": 7, "intimidate": 5, "levitate": 5, "magic-guard": 5, "iron-fist": 4, "sniper": 4, "tinted-lens": 5, "thick-fat": 4, "flash-fire": 3,
  "water-absorb": 3, "volt-absorb": 3, "sap-sipper": 3, "poison-heal": 6, "regenerator": 6, "natural-cure": 3, "mold-breaker": 4, "solid-rock": 5, "filter": 5, "sturdy": 4, "unaware": 4, "magic-bounce": 6, "contrary": 4, "defiant": 3, "competitive": 3, "rough-skin": 3, "iron-barbs": 3, "static": 2,
  "flame-body": 2, "effect-spore": 2, "poison-point": 2, "sand-stream": 4, "drought": 4, "drizzle": 4, "snow-warning": 4, "trace": 3, "blaze": 2, "overgrow": 2, "torrent": 2, "swarm": 2,
  "sand-veil": 0.5, "snow-cloak": 0.5, "cute-charm": 0.5, "limber": 0.5, "run-away": 0, "pickup": 0, "illuminate": 0, "keen-eye": 0.5, "stench": 0.5, "slow-start": -3, "truant": -6, "defeatist": -3, "klutz": -2, "stall": -1, "normalize": -1, "moxie": 6,
  "analytic": 3, "hustle": 1, "compound-eyes": 3, "swift-swim": 3, "chlorophyll": 3, "sand-rush": 3, "unburden": 3, "download": 4, "prankster": 5, "serene-grace": 4,
  "marvel-scale": 3, "toxic-boost": 3, "flare-boost": 3, "reckless": 4, "rock-head": 3, "no-guard": 4, "skill-link": 5, "mummy": 2, "storm-drain": 3, "lightning-rod": 3 };
const AB_PREF = Object.fromEntries(Object.entries(AB_PREF_RAW).map(([k, v]) => [k.replace(/-/g, ""), v]));
// Context-aware ability value: generic preference adjusted by the fusion's typing and attacking class.
function abilityValue(f, n) {
  let s = AB_PREF[n] ?? 1;
  if (MOVE_ABS.has(n)) s = Math.min(s, 1.5);               // their value comes from the moveset they boost (see bestAbilitySetup)
  const imm = IMMUNE_AB[n];
  if (imm) { const m = typeMult(imm, f.types);
    s = m === 0 ? 0.3 : m > 1 ? s + 6 : m < 1 ? s * 0.5 : s; }   // already immune/resistant -> nearly useless; weak -> very useful
  if (n === "hugepower" || n === "purepower") s = f.atk >= f.spa ? s : 2;
  if (n === "guts" || n === "hustle" || n === "ironfist" || n === "reckless") s = f.atk >= f.spa ? s : Math.min(s, 1);
  if (n === "reckless" || n === "rockhead") { const recoil = new Set(["double-edge", "take-down", "brave-bird", "flare-blitz", "wood-hammer", "head-smash", "wild-charge", "volt-tackle", "submission", "head-charge"]);
    if (!fusedMoves(f).some(e => recoil.has(MOVES[e.id]?.n))) s = 0.5; }
  if (n === "adaptability") s = f.types.length === 1 ? s + 1 : s - 1;
  return s;
}
// Ability effects on moves, mirrored from the game's BattleHandlers (003_BattleHandlers_Abilities.rb)
const SELFDROP = new Set(["overheat", "draco-meteor", "leaf-storm", "psycho-boost", "close-combat", "superpower", "hammer-arm", "v-create"]);
const MOVE_ABS = new Set(["technician", "ironfist", "sheerforce", "reckless", "toughclaws", "strongjaw", "megalauncher", "hugepower", "purepower", "hustle",
  "steelworker", "waterbubble", "adaptability", "skilllink", "compoundeyes", "noguard", "contrary", "aerilate", "pixilate", "refrigerate", "galvanize", "normalize"]);
const ABTYPE = { aerilate: "flying", pixilate: "fairy", refrigerate: "ice", galvanize: "electric" };
function abMove(ab, m) { // -> { t: effective type, pow: base-power mult, atk: attack mult, acc: accuracy mult }
  const x = { t: m.t, pow: 1, atk: 1, acc: 1 }, fl = m.f || "";
  if (!ab) return x;
  if (ABTYPE[ab] && m.t === "normal") { x.t = ABTYPE[ab]; x.pow *= 1.2; }
  if (ab === "normalize") { x.t = "normal"; x.pow *= 1.2; }
  if (ab === "technician" && m.p * x.pow <= 60) x.pow *= 1.5;
  if (ab === "ironfist" && fl.includes("j")) x.pow *= 1.2;
  if (ab === "megalauncher" && fl.includes("m")) x.pow *= 1.5;
  if (ab === "reckless" && m.r) x.pow *= 1.2;
  if (ab === "sheerforce" && m.e > 0) x.pow *= 1.3;
  if (ab === "strongjaw" && fl.includes("i")) x.pow *= 1.5;
  if (ab === "toughclaws" && fl.includes("a")) x.pow *= 4 / 3;
  if ((ab === "hugepower" || ab === "purepower") && m.c === "physical") x.atk *= 2;
  if (ab === "hustle" && m.c === "physical") { x.atk *= 1.5; x.acc *= 0.8; }
  if (ab === "steelworker" && x.t === "steel") x.atk *= 1.5;
  if (ab === "waterbubble" && x.t === "water") x.atk *= 2;
  if (ab === "compoundeyes") x.acc *= 1.3;
  return x;
}
const DRAIN = new Set(["absorb","mega-drain","giga-drain","drain-punch","leech-life","horn-leech","draining-kiss"]);
function moveEff(m, f, cls, ab) {
  if (!m || m.p <= 0 || NO_MOVE.has(m.n) || (cls && m.c !== cls)) return 0;
  const x = abMove(ab, m), base = m.a || 100;           // accuracy 0 in the data = never misses
  const acc = ab === "noguard" ? 1 : Math.min(100, base * x.acc) / 100;
  const hits = ab === "skilllink" && m.k ? 5 : (m.k || 1);
  const stab = f.types.includes(x.t) ? (ab === "adaptability" ? 2 : 1.5) : 1;
  const pen = (ab === "contrary" && SELFDROP.has(m.n) ? 1.2 : (PEN[m.n] ?? 1)) * (DRAIN.has(m.n) ? 1.6 : 1); // drain heals 50% of damage
  return m.p * x.pow * x.atk * hits * acc * stab * pen;
}
function bestMoveset(f, pref, ab = null) {
  const all = fusedMoves(f).map(e => ({ e, m: MOVES[e.id] })).filter(x => x.m);
  const cls = pref === "auto" ? (f.atk >= f.spa ? "physical" : "special") : pref;
  const stat = cls === "physical" ? f.atk : f.spa;
  const cand = all.map(x => ({ ...x, t: abMove(ab, x.m).t, s: moveEff(x.m, f, cls, ab) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s);
  const picks = [], used = new Set(), covered = new Set();
  const add = (x, why) => {
    if (ab && x.s) { const r = x.s / (moveEff(x.m, f, cls, null) || x.s), xm = abMove(ab, x.m);
      if (r > 1.12) why += ` · ${abName(ab)} ×${r.toFixed(2)} (${x.m.p} → ${Math.round(x.m.p * xm.pow * xm.atk)})`;
      else if (r < 0.88) why += ` · ${abName(ab)} osłabia ×${r.toFixed(2)}`; }
    picks.push({ ...x, why, effP: x.s ? Math.round(x.m.p * abMove(ab, x.m).pow * abMove(ab, x.m).atk) : 0 });
    used.add(x.m.n); if (x.s) TYPES.forEach(d => { if ((CHART[x.t]?.[d] ?? 1) > 1) covered.add(d); }); };
  f.types.forEach(t => { const x = cand.find(c => c.t === t && !used.has(c.m.n)); if (x && picks.length < 2) add(x, `STAB ${t}`); });
  if (!picks.length && cand.length) add(cand[0], "najmocniejszy atak");
  if (picks.length < 2) { const x = cand.find(c => !used.has(c.m.n)); if (x) add(x, "dodatkowy atak"); }
  const cov = () => { let best = null, bs = 0;
    cand.forEach(c => { if (used.has(c.m.n) || c.s < 45) return;
      const nw = TYPES.filter(d => !covered.has(d) && (CHART[c.t]?.[d] ?? 1) > 1);
      const sc = nw.length * 12 + c.s * 0.4; if (nw.length && sc > bs) { bs = sc; best = { c, nw }; } });
    return best; };
  const c1 = cov(); if (c1) add(c1.c, `pokrycie: ${c1.nw.join(", ")}`);
  const have = n => all.find(x => x.m.n === n);
  const bulky = f.hp + f.def + f.spd;
  let util = null;
  const setup = SETUP[cls].map(have).find(Boolean), rec = RECOVER.map(have).find(Boolean), sup = SUPPORT.map(have).find(Boolean);
  if (stat < 100 && bulky >= 260 && rec) util = [rec, "regeneracja"];
  else if (setup && stat >= 85 && !used.has(setup.m.n)) util = [setup, "podbicie statystyk"];
  else if (rec && bulky >= 250) util = [rec, "regeneracja"];
  else if (sup) util = [sup, "wsparcie"];
  if (util && picks.length < 4) add({ ...util[0], s: 0 }, util[1]);
  while (picks.length < 4) { const c = cov(); if (c) { add(c.c, `pokrycie: ${c.nw.join(", ")}`); continue; }
    const x = cand.find(c => !used.has(c.m.n)); if (!x) break; add(x, "dodatkowy atak"); }
  if (picks.length === 4 && util && picks[3].why !== util[1] && false) {}
  const dmgPicks = picks.filter(p => p.s > 0), dmgAvg = dmgPicks.length ? dmgPicks.reduce((s, p) => s + p.s, 0) / dmgPicks.length : 0;
  const speedy = f.spe >= 90;
  const nature = cls === "physical" ? (speedy ? "Jolly (+Spe −SpA)" : "Adamant (+Atk −SpA)") : (speedy ? "Timid (+Spe −Atk)" : "Modest (+SpA −Atk)");
  const evs = stat < 100 && bulky >= 260 ? `252 HP / 252 ${cls === "physical" ? "Def" : "SpD"} / 4 ${cls === "physical" ? "Atk" : "SpA"}` : `252 ${cls === "physical" ? "Atk" : "SpA"} / 252 ${speedy ? "Spe" : "HP"} / 4 HP`;
  return { picks, cls, ab: ab ? [ab] : [], abilityUsed: ab, dmgAvg, nature, evs };
}
const ABSETUP = new Map();
// Ranks every ability of the fusion by (damage of the moveset it enables) + (its own value); returns [{ n, total, dmgAvg, ms, ...tag }]
function bestAbilitySetup(f, pref = "auto") {
  const key = `${f.h.id}-${f.b.id}-${pref}`; let r = ABSETUP.get(key); if (r) return r;
  const neutral = bestMoveset(f, pref, null);
  r = fusedAbilities(f).map(x => { const ms = MOVE_ABS.has(x.n) ? bestMoveset(f, pref, x.n) : neutral;
    const v = abilityValue(f, x.n);
    return { ...x, ms, v, dmgAvg: ms.dmgAvg, total: ms.dmgAvg * 1.2 + v * 7 }; }).sort((p, q) => q.total - p.total);
  ABSETUP.set(key, r); return r;
}
function abilityPick(f) { return bestAbilitySetup(f, "auto").slice(0, 2).map(x => x.n); }
function renderBest() {
  const f = cur(), pref = $("brole").value, rank = bestAbilitySetup(f, pref), sel = $("bab"), prev = sel.value;
  sel.innerHTML = `<option value="auto">Auto (najlepsza)</option>` + rank.map(x => `<option value="${x.n}">${abName(x.n)}</option>`).join("");
  sel.value = [...sel.options].some(o => o.value === prev) ? prev : "auto";
  const bd = autoBuild(f, pref, sel.value === "auto" ? null : sel.value), r = bd._ms;
  if (!r.picks.length) { $("best").innerHTML = `<p class="hint">Ta fuzja nie ma sensownych ruchów atakujących.</p>`; return; }
  $("best").innerHTML = `<div class="moveset">` + r.picks.map(({ m, e, why, effP }) => `<div class="mv"><div><b>${cap(m.n)}</b> ${badge(m.t)}</div>
    <div class="mini">${m.p ? `${m.c} · moc ${m.p}${effP && effP !== m.p ? ` → <b>${effP}</b>` : ""} · cel. ${m.a || "—"}` : "status"} · ${"l" in e.kinds ? `Lv ${e.kinds.l}` : e.kinds.t != null ? "TM/Tutor" : e.kinds.u != null ? "tutor" : "egg"}</div>
    <div class="why">${why}</div></div>`).join("") + `</div>
    <div class="hint">Styl: ${r.cls === "physical" ? "fizyczny" : "specjalny"} · moveset dobrany pod zdolność <b>${abName(bd.ability)}</b> (efekty zdolności liczone jak w grze)</div>` + bestSetupHtml(f, r, bd, rank);
}
function bestSetupHtml(f, r, bd, rank) {
  const fin = finalStats(bd), [u, d] = NATURES[bd.nature];
  const phys = r.cls === "physical", tank = (phys ? f.atk : f.spa) < 100 && f.hp + f.def + f.spd >= 260, fast = f.spe >= 90;
  const altNat = tank ? (phys ? "Impish" : "Careful") : fast ? (phys ? "Adamant" : "Modest") : (phys ? "Jolly" : "Timid");
  const natWhy = tank ? `Wytrzymała fuzja — podbija ${SN[u]}, obniża nieużywany atak (${SN[d]}).`
    : `${u === 5 ? "Szybkość" : SN[u]} jest kluczowa (${fast ? "fuzja jest szybka — nie warto jej tracić" : "maksymalna moc ataku"}); obniżony ${SN[d]} nie jest używany przez moveset.`;
  const TAG = { reg: "zwykła", alt: "druga", hid: "ukryta" };
  const cur0 = rank.find(x => x.n === bd.ability) || rank[0], top = rank[0];
  const imm = cur0 && IMMUNE_AB[cur0.n];
  const abWhy = cur0 ? `${abDesc(cur0.n)}${imm && typeMult(imm, f.types) > 1 ? ` Daje też odporność na typ ${imm}, na który fuzja jest słaba.` : ""}` : "";
  const abNames = x => x.ms.picks.filter(p => p.s > 0).map(p => cap(p.m.n)).join(", ");
  return `<div class="cols2" style="margin-top:10px">
    <div class="mv"><div class="mini">Najlepszy charakter</div><div><b>${natLabel(bd.nature)}</b></div><div class="mini">${natWhy}</div>
      <div class="mini">Alternatywa: ${natLabel(altNat)} · staty Lv ${bd.lvl}: ${fin.map((v, i) => `${["HP", "Atk", "Def", "SpA", "SpD", "Spe"][i]} ${v}`).join(" · ")}</div>
      <div class="mini">EV: <b>${r.evs}</b></div></div>
    <div class="mv"><div class="mini">${$("bab").value === "auto" ? "Najlepsza zdolność" : "Wybrana zdolność"}</div><div><b>${cur0 ? abName(cur0.n) : "—"}</b> <span class="mini">${cur0 ? `(${TAG[cur0.tag]} · ${cur0.from.join("+")})` : ""}</span></div>
      <div class="mini">${abWhy}</div>
      ${rank.length > 1 ? `<div class="mini" style="margin-top:4px">Porównanie zdolności (średnia siła ataków · ruchy):</div>` + rank.map(x => `<div class="mini">${x.n === cur0.n ? "▶" : "•"} <b>${abName(x.n)}</b> (${TAG[x.tag]}) — ${Math.round(x.dmgAvg)}${x.n === top.n ? " ★" : ""}${MOVE_ABS.has(x.n) ? ` · ${abNames(x)}` : ""}</div>`).join("") : ""}</div></div>`;
}

/* ---------- Partner ---------- */
function renderSugList(list, role, el, title) {
  const top = list.slice(0, 80).map(f => { const ms = moveScore(f, role); return { f, ms, total: f.pre + ms.score }; }).sort((a, b) => b.total - a.total).slice(0, 10);
  $(el).innerHTML = top.length ? `<h3>${title}</h3>` + top.map(({ f, ms }, i) => `
    <div class="card sug" data-h="${f.h.id}" data-b="${f.b.id}"><div class="rank">${i + 1}</div>
    <div><b>${cap(f.h.name)} / ${cap(f.b.name)}</b> ${f.types.map(badge).join(" ")}
    <div class="mini">${f.stats.map((v, k) => `${["HP","Atk","Def","SpA","SpD","Spe"][k]} ${v}`).join(" · ")}</div>
    <div class="why">${reasons(f, ms).join(" • ")}</div></div><button class="open">Pokaż ruchy</button></div>`).join("")
    : `<p class="hint">Brak wyników.</p>`;
}
function findPartners() {
  const p = byName[$("pfav").value.trim().toLowerCase()];
  if (!p) { $("partners").innerHTML = `<p class="hint">Nie znam takiego Pokémona — wybierz z listy podpowiedzi.</p>`; return; }
  const role = $("role").value, minb = +$("abst").value || 0, noLeg = $("nolegend").checked, pos = $("ppos").value;
  const list = rows.filter(f => (pos === "head" ? f.h.id === p.id : f.b.id === p.id) && f.bst >= minb &&
    !(noLeg && (f.h.legendary || f.b.legendary)));
  list.forEach(f => f.pre = ROLE[role](f) + defScore(f.types) * 3);
  list.sort((a, b) => b.pre - a.pre);
  renderSugList(list, role, "partners", `Najlepsi partnerzy dla ${cap(p.name)} (${pos === "head" ? "jako głowa" : "jako ciało"})`);
}

/* ---------- Pojedynek ---------- */
const lvlStat = (b, L, hp) => Math.floor((2 * b + 31) * L / 100) + (hp ? L + 10 : 5);
function duelSide(p) {
  const f = fuse(mons[$(p + "h").value - 1], mons[$(p + "b").value - 1]), L = Math.max(1, Math.min(100, +$(p + "l").value || 50));
  return { f, L, st: f.stats.map((b, i) => lvlStat(b, L, i === 0)) }; // hp atk def spa spd spe
}
function dmg(att, def) {
  const out = [];
  fusedMoves(att.f).forEach(e => { const m = MOVES[e.id]; if (!m || m.p <= 0 || NO_MOVE.has(m.n)) return;
    const A = m.c === "physical" ? att.st[1] : att.st[3], D = m.c === "physical" ? def.st[2] : def.st[4];
    const eff = typeMult(m.t, def.f.types); if (!eff) return;
    const base = Math.floor(Math.floor(Math.floor(2 * att.L / 5 + 2) * m.p * A / D) / 50) + 2;
    const mod = (att.f.types.includes(m.t) ? 1.5 : 1) * eff * Math.min(m.a, 100) / 100 * (PEN[m.n] ?? 1);
    const mx = Math.floor(base * (att.f.types.includes(m.t) ? 1.5 : 1) * eff), mn = Math.floor(mx * 0.85);
    out.push({ m, eff, min: mn / def.st[0] * 100, max: mx / def.st[0] * 100, score: base * mod });
  });
  return out.sort((a, b) => b.score - a.score).slice(0, 4);
}
const koText = d => { if (!d.length) return "brak obrażeń"; const x = d[0], n = Math.ceil(100 / x.max), nmin = Math.ceil(100 / x.min);
  return n === 1 ? "OHKO" : n === nmin ? `${n}HKO` : `${n}–${nmin}HKO`; };
function renderDuel() {
  const A = duelSide("a"), B = duelSide("b");
  const dA = dmg(A, B), dB = dmg(B, A);
  const row = (n, i) => `<tr><td>${n}</td><td class="${A.st[i] > B.st[i] ? "win" : ""}">${A.st[i]}</td><td class="${B.st[i] > A.st[i] ? "win" : ""}">${B.st[i]}</td></tr>`;
  const side = (X, d, Y) => `<div><h3>${cap(X.f.h.name)} / ${cap(X.f.b.name)} → ${cap(Y.f.h.name)} / ${cap(Y.f.b.name)}</h3>` + (d.length ? d.map(x =>
    `<div class="mv"><b>${cap(x.m.n)}</b> ${badge(x.m.t)} <span class="mini">×${x.eff}</span><div class="mini">${x.min.toFixed(0)}–${x.max.toFixed(0)}% HP</div></div>`).join("") + `<div class="why">Najlepszy ruch: ${koText(d)}</div>` : `<p class="hint">Brak ruchów zadających obrażenia.</p>`) + `</div>`;
  const nA = dA.length ? Math.ceil(100 / dA[0].max) : 99, nB = dB.length ? Math.ceil(100 / dB[0].max) : 99;
  const aFirst = A.st[5] > B.st[5] ? 1 : A.st[5] < B.st[5] ? -1 : 0;
  let verdict;
  if (nA === 99 && nB === 99) verdict = "Żadna ze stron nie zadaje obrażeń.";
  else if (nA < nB || (nA === nB && aFirst > 0)) verdict = `Przewaga: <b>A</b> — ${nA}-turowy KO${aFirst > 0 ? " i jest szybsza" : ""} (B potrzebuje ${nB} tur).`;
  else if (nB < nA || (nA === nB && aFirst < 0)) verdict = `Przewaga: <b>B</b> — ${nB}-turowy KO${aFirst < 0 ? " i jest szybsza" : ""} (A potrzebuje ${nA} tur).`;
  else verdict = `Remis — obie strony potrzebują ${nA} tur i mają tę samą szybkość.`;
  $("duelout").innerHTML = `<h2>Porównanie</h2>
    <table class="cmp"><thead><tr><th></th><th>A: ${cap(A.f.h.name)} / ${cap(A.f.b.name)}</th><th>B: ${cap(B.f.h.name)} / ${cap(B.f.b.name)}</th></tr></thead><tbody>
    <tr><td>Typy</td><td>${A.f.types.map(badge).join(" ")}</td><td>${B.f.types.map(badge).join(" ")}</td></tr>
    ${STAT_NAMES.map((n, i) => row(n, i)).join("")}
    <tr><td>BST</td><td class="${A.f.bst > B.f.bst ? "win" : ""}">${A.f.bst}</td><td class="${B.f.bst > A.f.bst ? "win" : ""}">${B.f.bst}</td></tr>
    <tr><td>Słabości</td><td>${TYPES.filter(t => typeMult(t, A.f.types) > 1).length}</td><td>${TYPES.filter(t => typeMult(t, B.f.types) > 1).length}</td></tr>
    </tbody></table>
    <div class="duelmoves">${side(A, dA, B)}${side(B, dB, A)}</div><p class="verdict">${verdict}</p>`;
}
function findCounters() {
  const B = duelSide("b"), minb = +$("cbst").value || 0, noLeg = $("cleg").checked, E = B.f;
  const top = rows.filter(c => c.bst >= minb && !(noLeg && (c.h.legendary || c.b.legendary))).map(c => {
    let s = c.bst / 40;
    const inc = Math.max(...E.types.map(t => typeMult(t, c.types)));
    s += inc === 0 ? 7 : inc < 1 ? 4 : inc > 1 ? -6 : 0;
    const off = Math.max(...c.types.map(t => typeMult(t, E.types)));
    s += off >= 2 ? 6 : off > 1 ? 3 : off < 1 ? -4 : 0;
    if (c.spe > E.spe + 2) s += 3;
    s += (c.hp + c.def + c.spd) / 60;
    return { c, s, inc, off }; }).sort((a, b) => b.s - a.s).slice(0, 8);
  $("counters").innerHTML = top.map(({ c, inc, off }, i) => `<div class="row"><span><b>${i + 1}. ${cap(c.h.name)} / ${cap(c.b.name)}</b> ${c.types.map(badge).join(" ")}
    <span class="mini">BST ${c.bst} · Spe ${c.spe} · przyjmuje ×${inc} · zadaje ×${off}</span></span>
    <button data-seta="${c.h.id}-${c.b.id}">Ustaw jako A</button></div>`).join("");
}
function initExtras() {
  const opts = $("head").innerHTML;
  ["ah", "ab", "bh", "bb"].forEach(id => $(id).innerHTML = opts);
  $("ah").value = byName["garchomp"].id; $("ab").value = byName["metagross"].id; $("bh").value = byName["charizard"].id; $("bb").value = byName["gyarados"].id;
  const fromCalc = p => { $(p + "h").value = $("head").value; $(p + "b").value = $("body").value; renderDuel(); };
  $("afromcalc").onclick = () => fromCalc("a"); $("bfromcalc").onclick = () => fromCalc("b");
  ["ah", "ab", "bh", "bb", "al", "bl"].forEach(id => $(id).oninput = renderDuel);
  bindSearch([["sah", "ah"], ["sab", "ab"], ["sbh", "bh"], ["sbb", "bb"]], renderDuel);
  $("cfind").onclick = findCounters;
  $("counters").onclick = e => { const k = e.target.dataset.seta; if (k) { const [h, b] = k.split("-"); $("ah").value = h; $("ab").value = b; renderDuel(); scrollTo(0, 0); } };
  $("brole").onchange = renderBest; $("bab").onchange = renderBest;
  $("pfind").onclick = findPartners;
  $("partners").onclick = e => { const c = e.target.closest(".sug");
    if (c && e.target.classList.contains("open")) { $("head").value = c.dataset.h; $("body").value = c.dataset.b; showTab("calc"); renderResult(); scrollTo(0, 0); } };
  renderDuel();
}


/* ---------- Personalizacja fuzji ---------- */
const NATURES = { Hardy: [0, 0], Lonely: [1, 2], Brave: [1, 5], Adamant: [1, 3], Naughty: [1, 4], Bold: [2, 1], Docile: [0, 0], Relaxed: [2, 5], Impish: [2, 3], Lax: [2, 4],
  Timid: [5, 1], Hasty: [5, 2], Serious: [0, 0], Jolly: [5, 3], Naive: [5, 4], Modest: [3, 1], Mild: [3, 2], Quiet: [3, 5], Bashful: [0, 0], Rash: [3, 4],
  Calm: [4, 1], Gentle: [4, 2], Sassy: [4, 5], Careful: [4, 3], Quirky: [0, 0] };
const SN = ["HP", "Atak", "Obrona", "Sp. Atak", "Sp. Obrona", "Szybkość"];
const natLabel = n => { const [u, d] = NATURES[n]; return u ? `${n} (+${SN[u]} −${SN[d]})` : `${n} (neutralny)`; };
let BD = null, bdEdit = -1;
const finalStats = bd => { const f = fuse(mons[bd.h - 1], mons[bd.b - 1]), [u, d] = NATURES[bd.nature];
  return f.stats.map((B, i) => { const core = Math.floor((2 * B + bd.ivs[i] + Math.floor(bd.evs[i] / 4)) * bd.lvl / 100);
    return i === 0 ? core + bd.lvl + 10 : Math.floor((core + 5) * (i === u ? 1.1 : i === d ? 0.9 : 1)); }); };
function autoBuild(f, pref = "auto", forceAb = null) {
  const rank = bestAbilitySetup(f, pref), pick = forceAb ? (rank.find(x => x.n === forceAb) || rank[0]) : rank[0];
  const r = pick ? { ...pick.ms, ab: [pick.n] } : bestMoveset(f, pref), phys = r.cls === "physical", fast = f.spe >= 90;
  const bulky = f.hp + f.def + f.spd, mainBase = phys ? f.atk : f.spa, tank = mainBase < 100 && bulky >= 260;
  const mi = phys ? 1 : 3, evs = [0, 0, 0, 0, 0, 0];
  let nature;
  if (tank) { evs[0] = 252; evs[phys ? 2 : 4] = 252; evs[mi] = 4; nature = phys ? "Bold" : "Calm"; }
  else { evs[mi] = 252; if (fast) { evs[5] = 252; evs[0] = 4; } else { evs[0] = 252; evs[2] = 4; }
    nature = phys ? (fast ? "Jolly" : "Adamant") : (fast ? "Timid" : "Modest"); }
  const out = { h: f.h.id, b: f.b.id, lvl: 50, nature, ability: pick?.n || r.ab[0] || fusedAbilities(f)[0]?.n || "", ivs: [31, 31, 31, 31, 31, 31], evs,
    moves: [...r.picks.map(p => p.m && p.e.id), 0, 0, 0, 0].slice(0, 4) };
  Object.defineProperty(out, "_ms", { value: r }); // detailed picks (with reasons) for other modules
  return out;
}
function loadBuild(bd, idx) {
  BD = JSON.parse(JSON.stringify(bd)); bdEdit = idx;
  if (typeof bd === "string") { const [h, b] = bd.split("-").map(Number); BD = autoBuild(fuse(mons[h - 1], mons[b - 1])); }
  $("bdh").value = BD.h; $("bdb").value = BD.b; $("bdl").value = BD.lvl;
  refreshBuilder(true); showTab("build"); scrollTo(0, 0);
}
function bdFusion() { return fuse(mons[BD.h - 1], mons[BD.b - 1]); }
function refreshBuilder(full) {
  const f = bdFusion();
  $("bdtitle").textContent = `— ${fname(f)}`;
  $("bdupdate").hidden = bdEdit < 0;
  if (full) {
    const fm = fusedMoves(f).map(e => ({ ...e, m: MOVES[e.id] })).filter(e => e.m).sort((a, b) => a.m.n.localeCompare(b.m.n));
    const allMoves = $("bdall").checked;
    $("mvlist").innerHTML = (allMoves ? Object.values(MOVES).sort((x, y) => x.n.localeCompare(y.n)).map(m => ({ m })) : fm).map(e => `<option value="${cap(e.m.n)}">`).join("");
    const abs = fusedAbilities(f).map(x => x.n);
    if (!abs.includes(BD.ability)) BD.ability = abs[0] || "";
    $("bdab").innerHTML = abs.map(n => `<option value="${n}">${abName(n)}</option>`).join("");
    $("bdab").value = BD.ability;
    $("bdnat").value = BD.nature;
    const valid = allMoves ? new Set(Object.keys(MOVES).map(Number)) : new Set(fm.map(e => e.id));
    BD.moves = BD.moves.map(id => valid.has(id) ? id : 0);
    $("bdmoves").innerHTML = [0, 1, 2, 3].map(i => `<div class="mslot"><div class="filters"><input class="mvin" data-i="${i}" list="mvlist" placeholder="Ruch ${i + 1} — szukaj…" value="${BD.moves[i] ? cap(MOVES[BD.moves[i]].n) : ""}" autocomplete="off"><button data-clr="${i}">✕</button></div><div class="mcard" id="mcard${i}"></div></div>`).join("");
    $("bdstats").querySelector("tbody").innerHTML = SN.map((n, i) => `<tr><td>${n}</td><td id="bb${i}"></td>
      <td><input class="num iv" data-i="${i}" type="number" min="0" max="31" value="${BD.ivs[i]}"></td>
      <td><input class="num ev" data-i="${i}" type="number" min="0" max="252" step="4" value="${BD.evs[i]}"></td><td><b id="bf${i}"></b></td></tr>`).join("");
  }
  const fin = finalStats(BD);
  f.stats.forEach((v, i) => { $("bb" + i).textContent = v; $("bf" + i).textContent = fin[i]; });
  const tot = BD.evs.reduce((s, v) => s + v, 0);
  $("evtotal").textContent = tot; $("evtotal").className = tot > 510 ? "down" : "";
  $("bdab-desc").textContent = BD.ability ? `${abName(BD.ability)}: ${abDesc(BD.ability)}` : "";
  for (let i = 0; i < 4; i++) {
    const id = BD.moves[i], m = MOVES[id], e = fusedMoves(f).find(x => x.id === id);
    $("mcard" + i).innerHTML = m ? `${badge(m.t)} <span class="mini">${m.c} · moc ${m.p || "—"} · cel. ${m.a || "—"} · PP ${m.pp}${f.types.includes(m.t) && m.p ? " · ★ STAB" : ""} · ${!e ? "spoza listy fuzji (np. TM z randomizera)" : "l" in e.kinds ? "Lv " + e.kinds.l : e.kinds.t != null ? "TM/Tutor" : "egg"}</span>` : `<span class="mini">pusty slot</span>`;
  }
  renderRating();
}
/* Oceniacz */
function rateBuild(bd) {
  const f = fuse(mons[bd.h - 1], mons[bd.b - 1]), fin = finalStats(bd), tips = [], cat = {};
  const phys = f.atk >= f.spa, mi = phys ? 1 : 3, bulky = f.hp + f.def + f.spd, tank = Math.max(f.atk, f.spa) < 100 && bulky >= 260;
  // 1 bazowe staty (25)
  cat["Statystyki bazowe"] = [Math.max(0, Math.min(1, (f.bst - 300) / 380)) * 25, 25];
  if (f.bst < 480) tips.push("BST poniżej 480 — rozważ mocniejszych składników lub ewolucje.");
  // 2 typ i obrona (15)
  const ds = defScore(f.types), weak = TYPES.filter(t => typeMult(t, f.types) > 1).length;
  cat["Typ i obrona"] = [Math.max(0, Math.min(1, (ds + 20) / 35)) * 15, 15];
  if (weak >= 6) tips.push(`Fuzja ma aż ${weak} słabości typów — pilnuj drużyny pod kątem obrony.`);
  // 3 moveset (30)
  const mv = bd.moves.map(id => MOVES[id]).filter(Boolean), dm = mv.filter(m => m.p > 0);
  let s3 = 0;
  s3 += dm.length >= 3 ? 10 : dm.length === 2 ? 7 : dm.length === 1 ? 3 : 0;
  const stab = dm.filter(m => f.types.includes(m.t)).length;
  s3 += stab >= 2 ? 6 : stab === 1 ? 4 : 0;
  const mainCls = phys ? "physical" : "special", inCls = dm.filter(m => m.c === mainCls).length;
  s3 += dm.length ? 6 * inCls / dm.length : 0;
  const hit = new Set(); dm.forEach(m => TYPES.forEach(d => { if ((CHART[m.t]?.[d] ?? 1) > 1) hit.add(d); }));
  s3 += Math.min(8, hit.size * 8 / 9);
  const empty = 4 - mv.length; s3 = Math.max(0, s3 - empty * 3);
  cat["Moveset"] = [Math.min(30, s3), 30];
  if (empty) tips.push(`Masz ${empty} pusty(e) slot(y) ruchów.`);
  if (dm.length < 2) tips.push("Potrzeba co najmniej 2 ruchów atakujących.");
  if (!stab && dm.length) tips.push("Brak ruchu STAB — dodaj atak typu fuzji.");
  if (dm.length && inCls < dm.length * 0.6) tips.push(`Większość ruchów nie pasuje do głównej statystyki (${phys ? "Atak" : "Sp. Atak"}).`);
  if (hit.size < 6 && dm.length >= 2) tips.push(`Pokrycie typów jest wąskie (${hit.size} typów) — dodaj ruch innego typu.`);
  if (!mv.some(m => m.p === 0) && tank) tips.push("Wytrzymała fuzja zyska na ruchu regenerującym lub wsparciu.");
  // 4 EV/IV/charakter (20)
  const tot = bd.evs.reduce((s, v) => s + v, 0), rel = tank ? [0, phys ? 2 : 4] : [mi, f.spe >= 80 ? 5 : 0];
  let s4 = Math.min(6, tot / 510 * 6);
  const inRel = rel.reduce((s, i) => s + bd.evs[i], 0), relFrac = tot ? inRel / Math.min(tot, 504) : 0;
  s4 += Math.min(1, relFrac) * 6;
  const [u, d] = NATURES[bd.nature];
  const goodUp = u && (u === mi || (u === 5 && f.spe >= 80) || (tank && (u === 2 || u === 4))), goodDown = d && d === (phys ? 3 : 1);
  s4 += u ? (goodUp ? 3 : 0) + (goodDown ? 2 : (d === (phys ? 1 : 3) ? -2 : 0)) : 2;
  if (d === 5 && f.spe >= 80 && !tank) s4 -= 2;
  s4 += (bd.ivs.reduce((s, v) => s + v, 0) / 186) * 3;
  cat["EV / IV / charakter"] = [Math.max(0, Math.min(20, s4)), 20];
  if (tot > 510) tips.push("Przekroczony limit 510 EV.");
  else if (tot < 480) tips.push(`Wykorzystano tylko ${tot} z 510 EV.`);
  if (relFrac < 0.6 && tot) tips.push("Za mało EV w kluczowych statystykach (" + rel.map(i => SN[i]).join(" i ") + ").");
  if (u && !goodUp) tips.push(`Charakter podbija ${SN[u]}, które nie jest kluczowe dla tej fuzji.`);
  if (d && !goodDown && d === (phys ? 1 : 3)) tips.push(`Charakter obniża ${SN[d]}, a to Twoja główna statystyka ataku!`);
  if (d === 5 && f.spe >= 80 && !tank) tips.push("Charakter obniża Szybkość, a ta fuzja jest szybka.");
  if (bd.ivs.some(v => v < 25)) tips.push("Część IV jest niska — 31 IV to standard.");
  // 5 zdolność (10)
  const rk = bestAbilitySetup(f, "auto"), curA = rk.find(x => x.n === bd.ability), topA = rk[0];
  const ratio = curA && topA && topA.total > 0 ? Math.max(0, Math.min(1, curA.total / topA.total)) : 0.4;
  cat["Zdolność"] = [3 + 7 * ratio, 10];
  if (topA && curA && topA.n !== curA.n && topA.total > curA.total * 1.1) tips.push(`Rozważ zdolność ${abName(topA.n)} (lepiej współgra z ruchami/typami).`);
  const total = Math.round(Object.values(cat).reduce((s, [v]) => s + v, 0));
  const grade = total >= 90 ? "S" : total >= 80 ? "A" : total >= 70 ? "B" : total >= 55 ? "C" : total >= 40 ? "D" : "F";
  if (!tips.length) tips.push("Świetny build — nie widzę oczywistych błędów.");
  return { total, grade, cat, tips, fin };
}
function renderRating() {
  const r = rateBuild(BD);
  $("bdrate").innerHTML = `<h2>Ocena fuzji</h2>
    <div class="gradebox"><div class="grade g${r.grade}">${r.grade}</div><div><b>${r.total}</b> / 100<div class="hint">Heurystyczna ocena buildu — nie zastępuje testów w grze.</div></div></div>
    ${Object.entries(r.cat).map(([n, [v, mx]]) => `<div class="stat"><span>${n}</span><div class="bar"><i style="width:${v / mx * 100}%"></i></div><b>${v.toFixed(1)}/${mx}</b></div>`).join("")}
    <h3>Wskazówki</h3><ul class="tips">${r.tips.map(t => `<li>${t}</li>`).join("")}</ul>`;
}
function bdFromInputs() { BD.lvl = Math.max(1, Math.min(100, +$("bdl").value || 50)); }
function initBuilder() {
  const opts = $("head").innerHTML; $("bdh").innerHTML = $("bdb").innerHTML = opts;
  $("bdnat").innerHTML = Object.keys(NATURES).map(n => `<option value="${n}">${natLabel(n)}</option>`).join("");
  loadBuild(autoBuild(fuse(mons[24], mons[5])), -1); showTab("calc");
  bindSearch([["bdsh", "bdh"], ["bdsb", "bdb"]], () => bdChangeFusion());
  const bdChangeFusion = () => { BD.h = +$("bdh").value; BD.b = +$("bdb").value; refreshBuilder(true); };
  $("bdh").onchange = $("bdb").onchange = bdChangeFusion;
  $("bdl").oninput = () => { bdFromInputs(); refreshBuilder(false); };
  $("bdnat").onchange = () => { BD.nature = $("bdnat").value; refreshBuilder(false); };
  $("bdab").onchange = () => { BD.ability = $("bdab").value; refreshBuilder(false); };
  $("bdfromcalc").onclick = () => { BD.h = +$("head").value; BD.b = +$("body").value; $("bdh").value = BD.h; $("bdb").value = BD.b; refreshBuilder(true); };
  $("bdauto").onclick = () => { const l = BD.lvl; BD = autoBuild(bdFusion()); BD.lvl = l; $("bdl").value = l; $("bdnat").value = BD.nature; refreshBuilder(true); };
  $("bdstats").addEventListener("input", e => { const i = +e.target.dataset.i; if (isNaN(i)) return;
    if (e.target.classList.contains("iv")) BD.ivs[i] = Math.max(0, Math.min(31, +e.target.value || 0));
    if (e.target.classList.contains("ev")) { let v = Math.max(0, Math.min(252, +e.target.value || 0));
      const others = BD.evs.reduce((s, x, k) => s + (k === i ? 0 : x), 0); v = Math.min(v, Math.max(0, 510 - others)); BD.evs[i] = v;
      if (+e.target.value !== v) e.target.value = v; }
    refreshBuilder(false); });
  $("evreset").onclick = () => { BD.evs = [0, 0, 0, 0, 0, 0]; refreshBuilder(true); };
  $("ivmax").onclick = () => { BD.ivs = [31, 31, 31, 31, 31, 31]; refreshBuilder(true); };
  const moveByName = v => { const k = v.trim().toLowerCase(); const f = bdFusion();
    if ($("bdall").checked) { const hit = Object.entries(MOVES).find(([, m]) => cap(m.n).toLowerCase() === k); return hit ? +hit[0] : 0; }
    const e = fusedMoves(f).find(x => MOVES[x.id] && cap(MOVES[x.id].n).toLowerCase() === k); return e ? e.id : 0; };
  $("bdmoves").addEventListener("input", e => { if (!e.target.classList.contains("mvin")) return;
    const id = moveByName(e.target.value); if (id) { BD.moves[+e.target.dataset.i] = id; refreshBuilder(false); } });
  $("bdmoves").addEventListener("change", e => { if (!e.target.classList.contains("mvin")) return;
    const i = +e.target.dataset.i, id = moveByName(e.target.value); BD.moves[i] = id; if (!id) e.target.value = ""; refreshBuilder(false); });
  $("bdmoves").addEventListener("click", e => { const i = e.target.dataset.clr; if (i === undefined) return;
    BD.moves[+i] = 0; document.querySelector(`.mvin[data-i="${i}"]`).value = ""; refreshBuilder(false); });
  $("bdall").onchange = () => refreshBuilder(true);
  $("bdsave").onclick = () => { BUILDS.push(JSON.parse(JSON.stringify(BD))); store.set("builds", BUILDS); renderBuilds(); $("bdsave").textContent = "✓ Zapisano"; setTimeout(() => $("bdsave").textContent = "💾 Zapisz build", 1500); };
  $("bdteam").onclick = () => { if (TEAM.length >= 6) return alert("Drużyna ma już 6 fuzji."); TEAM.push(JSON.parse(JSON.stringify(BD))); store.set("team", TEAM); renderTeam(); $("bdteam").textContent = "✓ Dodano"; setTimeout(() => $("bdteam").textContent = "+ Do drużyny", 1500); };
  $("bdupdate").onclick = () => { if (bdEdit >= 0) { TEAM[bdEdit] = JSON.parse(JSON.stringify(BD)); store.set("team", TEAM); renderTeam(); $("bdupdate").textContent = "✓ Zaktualizowano"; setTimeout(() => $("bdupdate").textContent = "✔ Zaktualizuj w drużynie", 1500); } };
}
function renderBuilds() {
  $("bcount").textContent = `(${BUILDS.length})`;
  $("builds").innerHTML = BUILDS.length ? BUILDS.map((bd, i) => { const f = fuse(mons[bd.h - 1], mons[bd.b - 1]), r = rateBuild(bd);
    return `<div class="row"><span><b>${fname(f)}</b> ${f.types.map(badge).join(" ")} <span class="mini">Lv ${bd.lvl} · ${bd.nature} · ${(bd.ability ? abName(bd.ability) : "—")} · ocena ${r.grade} (${r.total})</span>
      <div class="mini">${bd.moves.filter(Boolean).map(id => cap(MOVES[id]?.n || "?")).join(", ")}</div></span>
      <span><button data-act="openbuild" data-i="${i}">Edytuj</button> <button data-act="buildteam" data-i="${i}">+ Drużyna</button> <button data-act="rmbuild" data-i="${i}">✕</button></span></div>`; }).join("")
    : `<p class="hint">Brak zapisanych buildów — użyj „Zapisz build” w zakładce Personalizuj.</p>`;
}

/* ---------- Migracja zapisów (stare ID z PokeAPI → numeracja gry) ---------- */
function migrateStorage() {
  if (store.get("dataver", 1) >= 2) return;
  const toIf = id => id <= 251 ? id : (mons.find(m => m.nat === id)?.id || 0);
  const k2 = k => { const [h, b] = k.split("-").map(Number); const H = toIf(h), B = toIf(b); return H && B ? `${H}-${B}` : null; };
  const o2 = o => { const H = toIf(o.h), B = toIf(o.b); if (!H || !B) return null;
    return { ...o, h: H, b: B, moves: [0, 0, 0, 0] }; };
  FAVS = FAVS.map(k2).filter(Boolean);
  TEAM = TEAM.map(e => typeof e === "string" ? k2(e) : o2(e)).filter(Boolean);
  BUILDS = BUILDS.map(o2).filter(Boolean);
  store.set("favs", FAVS); store.set("team", TEAM); store.set("builds", BUILDS); store.set("dataver", 2);
}
