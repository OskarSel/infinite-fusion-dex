#!/usr/bin/env python3
"""Extract real Pokemon Infinite Fusion data from the game's compiled Data/*.dat files.

Usage:
    pip install rubymarshal
    git clone --depth 1 https://github.com/infinitefusion/infinitefusion-e18 /path/to/game
    python3 -I tools/extract_game_data.py /path/to/game/Data

rubymarshal only builds plain data objects (it never instantiates game classes or runs code),
so reading the .dat files is safe. Writes data/*.json (dex #1-501, the game's own numbering).
"""
import json, re, sys
from pathlib import Path
from rubymarshal.reader import loads

D = Path(sys.argv[1])
OUT = Path(__file__).resolve().parent.parent / "data"
MAX_ID = 501
sym = lambda s: str(s).lstrip(":")
txt = lambda b: b.decode("utf8", "replace") if isinstance(b, bytes) else str(b)
def slug(s):
    s = txt(s).replace("♀", "-f").replace("♂", "-m").replace("é", "e").lower()
    return re.sub(r"-+", "-", re.sub(r"[^a-z0-9]+", "-", s)).strip("-")
def load(n): return loads((D / n).read_bytes())

# ---- national dex mapping (IF ids 252-501 are re-ordered), for sprite lookups ----
split = (D / "Scripts/048_Fusion/SplitNames.rb").read_text(encoding="utf8", errors="replace")
natmap = {int(a): int(b) for a, b in re.findall(r"(\d+)\s*=>\s*(\d+)", re.search(r"NAT_DEX_MAPPING = \{(.*?)\}", split, re.S).group(1))}
rand = (D / "Scripts/025-Randomizer/randomizer.rb").read_text(encoding="utf8", errors="replace")
LEG = set(re.findall(r":([A-Z]+)", re.search(r"LEGENDARIES_LIST = \[(.*?)\]", rand, re.S).group(1)))

# ---- moves ----
raw_moves = load("moves.dat")
moves, mid = {}, {}
CAT = {0: "physical", 1: "special", 2: "status"}
for k, v in raw_moves.items():
    if not isinstance(k, int): continue
    a = v.attributes
    p = a["@base_damage"]
    name = slug(a["@real_name"])
    if name == "return": p = 102          # variable power (friendship); max value
    elif p <= 1: p = 0                    # other variable-power moves are not modelled
    fc = txt(a["@function_code"])
    hits = {"0BD": 2, "0BE": 2, "0BF": 3, "0C0": 3.17}.get(fc, 0)       # multi-hit function codes (0C0 = 2-5 hits, avg of the game's table)
    moves[k] = {"n": name, "t": sym(a["@type"]).lower(), "c": CAT[a["@category"]], "p": p,
                "a": a["@accuracy"], "pp": a["@total_pp"], "d": txt(a["@real_description"]),
                "f": txt(a["@flags"]),                       # a contact, i biting, j punching, k sound, m pulse, ...
                "e": a["@effect_chance"],                    # secondary-effect chance (Sheer Force)
                "k": hits, "r": 1 if fc in ("0FA", "0FB", "0FC", "0FD", "0FE") else 0}  # recoil (Reckless)
    mid[sym(a["@id"])] = k

# ---- species ----
sp = load("species.dat")
by_sym = {sym(v.attributes["@id"]): k for k, v in sp.items() if isinstance(k, int) and k <= MAX_ID}
STAT = ["HP", "ATTACK", "DEFENSE", "SPECIAL_ATTACK", "SPECIAL_DEFENSE", "SPEED"]
pokemon, learn, used = [], {}, set()
for i in sorted(by_sym.values()):
    a = sp[i].attributes
    frm = 0
    for e in a["@evolutions"]:
        if len(e) > 3 and e[3] is True and sym(e[0]) in by_sym: frm = by_sym[sym(e[0])]
    abil = [sym(x).lower() for x in a["@abilities"]]
    hid = [sym(x).lower() for x in a["@hidden_abilities"]]
    pokemon.append({
        "id": i, "nat": natmap.get(i, i), "name": slug(a["@real_name"]), "legendary": sym(a["@id"]) in LEG,
        "types": [sym(a["@type1"]).lower(), sym(a["@type2"]).lower()],
        "stats": [a["@base_stats"][next(k for k in a["@base_stats"] if sym(k) == s)] for s in STAT],
        "ab": abil, "ha": hid, "from": frm})
    lv = [[mid[sym(m)], int(l)] for l, m in a["@moves"] if sym(m) in mid]
    tu = sorted({mid[sym(m)] for m in a["@tutor_moves"] if sym(m) in mid})
    eg = sorted({mid[sym(m)] for m in a["@egg_moves"] if sym(m) in mid})
    learn[str(i)] = {"l": lv, "t": tu, "u": [], "e": eg}
    for x in lv: used.add(x[0])
    used.update(tu); used.update(eg)
json.dump(pokemon, open(OUT / "pokemon.json", "w"), separators=(",", ":"))
json.dump({"moves": {str(k): v for k, v in moves.items() if k in used}, "learn": learn},
          open(OUT / "moves.json", "w"), separators=(",", ":"))

# ---- abilities ----
ab = {}
for k, v in load("abilities.dat").items():
    if isinstance(k, int):
        ab[sym(v.attributes["@id"]).lower()] = {"n": txt(v.attributes["@real_name"]), "d": txt(v.attributes["@real_description"])}
json.dump({k: v for k, v in ab.items() if any(k in p["ab"] or k in p["ha"] for p in pokemon)}, open(OUT / "abilities.json", "w"), separators=(",", ":"))

# ---- type chart (attacker -> defender multiplier), from types.dat ----
types = {sym(v.attributes["@id"]).lower(): v.attributes for k, v in load("types.dat").items() if isinstance(k, int)}
real = ["normal", "fighting", "flying", "poison", "ground", "rock", "bug", "ghost", "steel", "fire", "water", "grass", "electric", "psychic", "ice", "dragon", "dark", "fairy"]
chart = {a: {d: 1 for d in real} for a in real}
for d in real:
    for x in types[d]["@weaknesses"]: chart[sym(x).lower()][d] = 2
    for x in types[d]["@resistances"]: chart[sym(x).lower()][d] = 0.5
    for x in types[d]["@immunities"]: chart[sym(x).lower()][d] = 0
json.dump(chart, open(OUT / "typechart.json", "w"), separators=(",", ":"))
print(len(pokemon), "species,", len(used), "moves,", len(ab), "abilities,", len(real), "types")
