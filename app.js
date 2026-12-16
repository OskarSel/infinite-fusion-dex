const STAT_KEYS = ["hp","atk","def","spa","spd","spe"];
const STAT_NAMES = ["HP","Atak","Obrona","Sp. Atak","Sp. Obrona","Szybkość"];
const SPRITE = id => `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${id}.png`;
const LEGENDARY = new Set([144,145,146,150,151,243,244,245,249,250,251,377,378,379,380,381,382,383,384,385,386,
  ...Array.from({length: 15}, (_, i) => 480 + i)]);
const $ = id => document.getElementById(id);
const cap = s => s.split("-").map(w => w[0].toUpperCase() + w.slice(1)).join(" ");
const badge = t => `<span class="type ${t}">${t}</span>`;
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem("ifd-" + k)) ?? d; } catch { return d; } },
  set: (k, v) => localStorage.setItem("ifd-" + k, JSON.stringify(v)) };
let FAVS = [], TEAM = [], ABDESC = {};
const key = (h, b) => `${h}-${b}`;
let mons = [], byName = {}, rows = [], shown = 50, MOVES = {}, LEARN = {}, CHART = {}, TYPES = [];

// Head gives HP/SpA/SpD, body gives Atk/Def/Spe (2/3 dominant + 1/3 other, floored).
function fuse(h, b) {
  const hs = h.stats, bs = b.stats, dom = [0, 3, 4];
  const stats = hs.map((_, i) => dom.includes(i)
    ? Math.floor((2 * hs[i] + bs[i]) / 3) : Math.floor((2 * bs[i] + hs[i]) / 3));
  const t1 = h.types[0];
  let t2 = b.types[b.types.length - 1];
  if (t2 === t1) t2 = b.types.length > 1 ? b.types[0] : null;
  const types = t2 && t2 !== t1 ? [t1, t2] : [t1];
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
function bindSearch() {
  [["sh", "head"], ["sb", "body"]].forEach(([i, s]) => {
    const pick = () => { const v = $(i).value.trim().toLowerCase().replace(/^#/, "");
      const m = byName[v] || (/^\d+$/.test(v) ? mons[+v - 1] : null) ||
        (v.length >= 3 ? mons.find(x => x.name.startsWith(v)) : null);
      if (m) { $(s).value = m.id; renderResult(); } };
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
      <button data-act="link">🔗 Kopiuj link</button></div>`;
  location.hash = `h=${h.id}&b=${b.id}`;
  renderBest();
  renderMoves();
}
function abilitiesHtml(f) {
  const seen = new Map();
  [["głowa", f.h], ["ciało", f.b]].forEach(([side, p]) => p.abilities.forEach(([n, hid]) => {
    const e = seen.get(n) || { hid, from: [] }; e.from.push(side); e.hid = e.hid && hid; seen.set(n, e); }));
  return `<div class="abil"><b>Zdolności</b> <span class="hint">(fuzja może mieć zdolność dowolnego składnika)</span>` +
    [...seen].map(([n, e]) => `<div><span class="ab">${cap(n)}${e.hid ? " (ukryta)" : ""}</span> <span class="mini">${e.from.join("+")}</span> — ${ABDESC[n] || ""}</div>`).join("") + `</div>`;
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
    if (noLeg && (LEGENDARY.has(f.h.id) || LEGENDARY.has(f.b.id))) return false;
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
const fromKey = k => { const [h, b] = k.split("-").map(Number); return fuse(mons[h - 1], mons[b - 1]); };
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
  $("team").innerHTML = fs.map((f, i) => `<div class="slot"><b>${fname(f)}</b><div>${f.types.map(badge).join(" ")}</div>
    <div class="mini">BST ${f.bst}</div><button data-act="openteam" data-k="${TEAM[i]}">Otwórz</button> <button data-act="rmteam" data-i="${i}">✕</button></div>`).join("")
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
  const used = new Set(TEAM.flatMap(k => k.split("-")));
  const scored = rows.filter(f => f.bst >= 480 && !LEGENDARY.has(f.h.id) && !LEGENDARY.has(f.b.id)).map(f => {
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
  mons = data; ABDESC = abd; FAVS = store.get('favs', []); TEAM = store.get('team', []); MOVES = mv.moves; LEARN = mv.learn; CHART = chart; TYPES = Object.keys(chart);
  mons.forEach(m => { byName[m.name] = m; if (m.from) (KIDS[m.from] ||= []).push(m); });
  const opts = mons.map(m => `<option value="${m.id}">#${m.id} ${cap(m.name)}</option>`).join("");
  $("head").innerHTML = $("body").innerHTML = opts;
  $("monlist").innerHTML = mons.map(m => `<option value="${m.name}">`).join("");
  $("atypes").innerHTML = TYPES.map(t => `<button class="chip type ${t}" data-t="${t}">${t}</button>`).join("");
  const m = location.hash.match(/h=(\d+)&b=(\d+)/);
  $("head").value = m && +m[1] <= mons.length ? m[1] : 25; $("body").value = m && +m[2] <= mons.length ? m[2] : 6;
  for (const h of mons) for (const b of mons) if (h !== b) rows.push(fuse(h, b));
  bindSearch(); renderResult(); buildTable(); renderTeam(); renderFavs(); initExtras();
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
    if (act === "link") { navigator.clipboard?.writeText(location.href); e.target.textContent = "✓ Skopiowano"; } };
  $("tab-team").onclick = e => { const d = e.target.dataset, k = d.k;
    if (d.act === "rmteam") { TEAM.splice(+d.i, 1); store.set("team", TEAM); renderTeam(); }
    if (d.act === "rmfav") { FAVS = FAVS.filter(x => x !== k); store.set("favs", FAVS); renderFavs(); renderResult(); }
    if (d.act === "tofavteam") { if (TEAM.length >= 6) return alert("Drużyna ma już 6 fuzji."); TEAM.push(k); store.set("team", TEAM); renderTeam(); }
    if (d.act === "open" || d.act === "openteam") { const [h, b] = k.split("-"); $("head").value = h; $("body").value = b; showTab("calc"); renderResult(); scrollTo(0, 0); }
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
const AB_PREF = { "huge-power": 10, "pure-power": 10, "speed-boost": 8, "adaptability": 7, "technician": 6, "sheer-force": 6, "guts": 6,
  "multiscale": 7, "intimidate": 5, "levitate": 5, "magic-guard": 5, "iron-fist": 4, "sniper": 4, "tinted-lens": 5, "thick-fat": 4, "flash-fire": 3,
  "water-absorb": 3, "volt-absorb": 3, "sap-sipper": 3, "poison-heal": 6, "regenerator": 6, "natural-cure": 3, "mold-breaker": 4, "moxie": 6,
  "analytic": 3, "hustle": 1, "compound-eyes": 3, "swift-swim": 3, "chlorophyll": 3, "sand-rush": 3, "unburden": 3, "download": 4, "prankster": 5, "serene-grace": 4,
  "marvel-scale": 3, "toxic-boost": 3, "flare-boost": 3, "reckless": 4, "rock-head": 3, "no-guard": 4, "skill-link": 5, "mummy": 2, "storm-drain": 3, "lightning-rod": 3 };
function moveEff(m, f, cls) {
  if (!m || m.p <= 0 || !m.a || NO_MOVE.has(m.n) || (cls && m.c !== cls)) return 0;
  return m.p * Math.min(m.a, 100) / 100 * (f.types.includes(m.t) ? 1.5 : 1) * (PEN[m.n] ?? 1);
}
function bestMoveset(f, pref) {
  const all = fusedMoves(f).map(e => ({ e, m: MOVES[e.id] })).filter(x => x.m);
  const cls = pref === "auto" ? (f.atk >= f.spa ? "physical" : "special") : pref;
  const stat = cls === "physical" ? f.atk : f.spa;
  const cand = all.map(x => ({ ...x, s: moveEff(x.m, f, cls) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s);
  const picks = [], used = new Set(), covered = new Set();
  const add = (x, why) => { picks.push({ ...x, why }); used.add(x.m.n); if (x.s) TYPES.forEach(d => { if ((CHART[x.m.t]?.[d] ?? 1) > 1) covered.add(d); }); };
  f.types.forEach(t => { const x = cand.find(c => c.m.t === t && !used.has(c.m.n)); if (x && picks.length < 2) add(x, `STAB ${t}`); });
  if (!picks.length && cand.length) add(cand[0], "najmocniejszy atak");
  if (picks.length < 2) { const x = cand.find(c => !used.has(c.m.n)); if (x) add(x, "dodatkowy atak"); }
  const cov = () => { let best = null, bs = 0;
    cand.forEach(c => { if (used.has(c.m.n) || c.s < 45) return;
      const nw = TYPES.filter(d => !covered.has(d) && (CHART[c.m.t]?.[d] ?? 1) > 1);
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
  const ab = abilityPick(f);
  const speedy = f.spe >= 90;
  const nature = cls === "physical" ? (speedy ? "Jolly (+Spe −SpA)" : "Adamant (+Atk −SpA)") : (speedy ? "Timid (+Spe −Atk)" : "Modest (+SpA −Atk)");
  const evs = stat < 100 && bulky >= 260 ? `252 HP / 252 ${cls === "physical" ? "Def" : "SpD"} / 4 ${cls === "physical" ? "Atk" : "SpA"}` : `252 ${cls === "physical" ? "Atk" : "SpA"} / 252 ${speedy ? "Spe" : "HP"} / 4 HP`;
  return { picks, cls, ab, nature, evs };
}
function abilityPick(f) {
  const set = new Map();
  [f.h, f.b].forEach(p => p.abilities.forEach(([n]) => set.set(n, (AB_PREF[n] ?? 1))));
  return [...set].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([n]) => n);
}
function renderBest() {
  const f = cur(), r = bestMoveset(f, $("brole").value);
  if (!r.picks.length) { $("best").innerHTML = `<p class="hint">Ta fuzja nie ma sensownych ruchów atakujących.</p>`; return; }
  $("best").innerHTML = `<div class="moveset">` + r.picks.map(({ m, e, why }) => `<div class="mv"><div><b>${cap(m.n)}</b> ${badge(m.t)}</div>
    <div class="mini">${m.p ? `${m.c} · moc ${m.p} · cel. ${m.a || "—"}` : "status"} · ${"l" in e.kinds ? `Lv ${e.kinds.l}` : e.kinds.t != null ? "TM/HM" : e.kinds.u != null ? "tutor" : "egg"}</div>
    <div class="why">${why}</div></div>`).join("") + `</div>
    <div class="hint">Zdolność: <b>${r.ab.map(cap).join(" lub ")}</b> · Charakter: <b>${r.nature}</b> · EV: <b>${r.evs}</b> · styl: ${r.cls === "physical" ? "fizyczny" : "specjalny"}</div>`;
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
    !(noLeg && (LEGENDARY.has(f.h.id) || LEGENDARY.has(f.b.id))));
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
  const top = rows.filter(c => c.bst >= minb && !(noLeg && (LEGENDARY.has(c.h.id) || LEGENDARY.has(c.b.id)))).map(c => {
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
  $("ah").value = 445; $("ab").value = 376; $("bh").value = 6; $("bb").value = 130;
  const fromCalc = p => { $(p + "h").value = $("head").value; $(p + "b").value = $("body").value; renderDuel(); };
  $("afromcalc").onclick = () => fromCalc("a"); $("bfromcalc").onclick = () => fromCalc("b");
  ["ah", "ab", "bh", "bb", "al", "bl"].forEach(id => $(id).oninput = renderDuel);
  $("cfind").onclick = findCounters;
  $("counters").onclick = e => { const k = e.target.dataset.seta; if (k) { const [h, b] = k.split("-"); $("ah").value = h; $("ab").value = b; renderDuel(); scrollTo(0, 0); } };
  $("brole").onchange = renderBest;
  $("pfind").onclick = findPartners;
  $("partners").onclick = e => { const c = e.target.closest(".sug");
    if (c && e.target.classList.contains("open")) { $("head").value = c.dataset.h; $("body").value = c.dataset.b; showTab("calc"); renderResult(); scrollTo(0, 0); } };
  renderDuel();
}
