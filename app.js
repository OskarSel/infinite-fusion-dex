const STAT_KEYS = ["hp","atk","def","spa","spd","spe"];
const STAT_NAMES = ["HP","Atak","Obrona","Sp. Atak","Sp. Obrona","Szybkość"];
const SPRITE = id => `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${id}.png`;
let mons = [], rows = [], shown = 50;

// Head gives HP/SpA/SpD, body gives Atk/Def/Spe (2/3 dominant + 1/3 other, floored).
function fuse(h, b) {
  const hs = h.stats, bs = b.stats;
  const dom = [0, 3, 4];
  const stats = hs.map((_, i) => dom.includes(i)
    ? Math.floor((2 * hs[i] + bs[i]) / 3)
    : Math.floor((2 * bs[i] + hs[i]) / 3));
  const t1 = h.types[0];
  let t2 = b.types[b.types.length - 1];
  if (t2 === t1) t2 = b.types.length > 1 ? b.types[0] === t1 ? null : b.types[0] : null;
  const types = t2 && t2 !== t1 ? [t1, t2] : [t1];
  const o = { h, b, stats, types, bst: stats.reduce((a, c) => a + c, 0) };
  STAT_KEYS.forEach((k, i) => o[k] = stats[i]);
  return o;
}
const cap = s => s[0].toUpperCase() + s.slice(1);
const badge = t => `<span class="type ${t}">${t}</span>`;

function renderResult() {
  const h = mons[document.getElementById("head").value - 1];
  const b = mons[document.getElementById("body").value - 1];
  const f = fuse(h, b);
  document.getElementById("result").innerHTML = `
    <div class="sprites"><img src="${SPRITE(h.id)}" alt=""><span>+</span><img src="${SPRITE(b.id)}" alt=""></div>
    <h2>${cap(h.name)} / ${cap(b.name)}</h2>
    <div>${f.types.map(badge).join(" ")}</div>
    ${f.stats.map((v, i) => `<div class="stat"><span>${STAT_NAMES[i]}</span><div class="bar"><i style="width:${Math.min(100, v / 2)}%"></i></div><b>${v}</b></div>`).join("")}
    <div class="bst">BST: <b>${f.bst}</b></div>`;
}

function buildTable() {
  const q = document.getElementById("q").value.toLowerCase().trim();
  const minb = +document.getElementById("minbst").value || 0;
  const key = document.getElementById("sort").value;
  let list = rows.filter(r => r.bst >= minb && (!q ||
    (r.h.name + " " + r.b.name + " " + r.types.join(" ")).includes(q)));
  list.sort((a, b) => key === "id" ? a.h.id - b.h.id || a.b.id - b.b.id : b[key] - a[key]);
  document.getElementById("count").textContent = `(${list.length})`;
  document.querySelector("#tbl tbody").innerHTML = list.slice(0, shown).map(r =>
    `<tr><td>${cap(r.h.name)}</td><td>${cap(r.b.name)}</td><td>${r.types.map(badge).join(" ")}</td>` +
    r.stats.map(v => `<td>${v}</td>`).join("") + `<td><b>${r.bst}</b></td></tr>`).join("");
  document.getElementById("more").hidden = list.length <= shown;
}

fetch("data/pokemon.json").then(r => r.json()).then(data => {
  mons = data;
  const opts = mons.map(m => `<option value="${m.id}">#${m.id} ${cap(m.name)}</option>`).join("");
  const head = document.getElementById("head"), body = document.getElementById("body");
  head.innerHTML = body.innerHTML = opts;
  head.value = 25; body.value = 6;
  for (const h of mons) for (const b of mons) if (h !== b) rows.push(fuse(h, b));
  renderResult(); buildTable();
  head.onchange = body.onchange = renderResult;
  document.getElementById("swap").onclick = () => { [head.value, body.value] = [body.value, head.value]; renderResult(); };
  document.getElementById("rand").onclick = () => {
    head.value = 1 + Math.floor(Math.random() * mons.length);
    body.value = 1 + Math.floor(Math.random() * mons.length); renderResult();
  };
  ["q", "minbst", "sort"].forEach(id => document.getElementById(id).oninput = () => { shown = 50; buildTable(); });
  document.getElementById("more").onclick = () => { shown += 100; buildTable(); };
});
