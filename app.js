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
  renderResult(); buildTable(); renderTeam(); renderFavs();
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
