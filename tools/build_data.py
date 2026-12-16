#!/usr/bin/env python3
"""Build data/pokemon.json from PokeAPI CSVs (dex #1-501, default forms)."""
import csv, json, sys, urllib.request
BASE = "https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/"
MAX_ID = 501
def rows(name):
    with urllib.request.urlopen(BASE + name + ".csv") as r:
        return list(csv.DictReader(r.read().decode().splitlines()))
types = {int(r["id"]): r["identifier"] for r in rows("types")}
mons = {int(r["id"]): r["identifier"] for r in rows("pokemon") if int(r["id"]) <= MAX_ID}
stats, tps = {}, {}
for r in rows("pokemon_stats"):
    i = int(r["pokemon_id"])
    if i in mons: stats.setdefault(i, {})[int(r["stat_id"])] = int(r["base_stat"])
for r in rows("pokemon_types"):
    i = int(r["pokemon_id"])
    if i in mons: tps.setdefault(i, {})[int(r["slot"])] = types[int(r["type_id"])]
evo_from = {int(r["id"]): int(r["evolves_from_species_id"] or 0) for r in rows("pokemon_species")}
ab_names, ab_gen = {}, {}
for r in rows("abilities"):
    ab_names[int(r["id"])] = r["identifier"]; ab_gen[int(r["id"])] = int(r["generation_id"])
ab_desc = {}
for r in rows("ability_prose"):
    if r["local_language_id"] == "9": ab_desc[ab_names[int(r["ability_id"])]] = r["short_effect"]
pab = {}
for r in rows("pokemon_abilities"):
    i, a = int(r["pokemon_id"]), int(r["ability_id"])
    if i in mons and ab_gen[a] <= 5:
        pab.setdefault(i, []).append([ab_names[a], int(r["is_hidden"])])
out = []
for i in sorted(mons):
    s = stats[i]
    out.append({"id": i, "name": mons[i],
                "types": [tps[i][k] for k in sorted(tps[i])],
                "stats": [s[k] for k in range(1, 7)],
                "abilities": pab.get(i, []), "from": evo_from.get(i, 0)})  # hp atk def spa spd spe
json.dump(out, open("data/pokemon.json", "w"), separators=(",", ":"))
print(len(out), "pokemon written")
used_ab = {a for m in out for a, _ in m["abilities"]}
json.dump({k: v for k, v in ab_desc.items() if k in used_ab}, open("data/abilities.json", "w"), separators=(",", ":"))

# --- moves, learnsets (Black 2 / White 2 = version group 14), type chart ---
VG = "14"
CLASS = {"1": "status", "2": "physical", "3": "special"}
mv = {}
for r in rows("moves"):
    mv[int(r["id"])] = {"n": r["identifier"], "t": types.get(int(r["type_id"])),
        "c": CLASS.get(r["damage_class_id"]), "p": int(r["power"] or 0),
        "a": int(r["accuracy"] or 0), "pp": int(r["pp"] or 0)}
# Return/Frustration have variable power in PokeAPI (null); use the max-happiness value for Return.
for k, v in mv.items():
    if v["n"] == "return": v["p"] = 102
METHOD = {"1": "l", "2": "e", "3": "u", "4": "t"}  # level-up, egg, tutor, machine
learn = {}
for r in rows("pokemon_moves"):
    i = int(r["pokemon_id"])
    if r["version_group_id"] != VG or i not in mons or r["pokemon_move_method_id"] not in METHOD: continue
    d = learn.setdefault(str(i), {"l": [], "t": [], "e": [], "u": []})
    k = METHOD[r["pokemon_move_method_id"]]
    m = int(r["move_id"])
    d[k].append([m, int(r["level"])] if k == "l" else m)
used = {m if isinstance(m, int) else m[0] for d in learn.values() for k in d.values() for m in k}
json.dump({"moves": {str(k): v for k, v in mv.items() if k in used}, "learn": learn},
          open("data/moves.json", "w"), separators=(",", ":"))
chart = {}
for r in rows("type_efficacy"):
    a, d = types.get(int(r["damage_type_id"])), types.get(int(r["target_type_id"]))
    if a and d and int(r["damage_type_id"]) < 100 and int(r["target_type_id"]) < 100:
        chart.setdefault(a, {})[d] = int(r["damage_factor"]) / 100
json.dump(chart, open("data/typechart.json", "w"), separators=(",", ":"))
print(len(used), "moves,", len(learn), "learnsets written")
