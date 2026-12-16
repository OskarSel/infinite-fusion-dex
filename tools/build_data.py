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
out = []
for i in sorted(mons):
    s = stats[i]
    out.append({"id": i, "name": mons[i],
                "types": [tps[i][k] for k in sorted(tps[i])],
                "stats": [s[k] for k in range(1, 7)]})  # hp atk def spa spd spe
json.dump(out, open("data/pokemon.json", "w"), separators=(",", ":"))
print(len(out), "pokemon written")
