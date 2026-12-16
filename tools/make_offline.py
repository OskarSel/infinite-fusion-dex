#!/usr/bin/env python3
"""Build a single-file offline version (data inlined): python3 tools/make_offline.py -> infinite-fusion-dex-offline.html
Open the result by double-clicking it - no server needed."""
import json
from pathlib import Path
R = Path(__file__).resolve().parent.parent
h = (R / "index.html").read_text(); a = (R / "app.js").read_text(); mf = (R / "massfuse.js").read_text(); c = (R / "style.css").read_text()
data = [json.load(open(R / f"data/{n}.json")) for n in ["pokemon", "moves", "typechart", "abilities"]]
old = 'Promise.all(["pokemon", "moves", "typechart", "abilities"].map(n => fetch(`data/${n}.json`).then(r => r.json())))'
assert old in a
a = a.replace(old, "Promise.resolve(" + json.dumps(data, separators=(",", ":")) + ")")
h = h.replace('<link rel="stylesheet" href="style.css">', "<style>" + c + "</style>")
h = h.replace('<script src="massfuse.js"></script>\n', "<script>" + mf.replace("</script>", "<\\/script>") + "</script>\n")
h = h.replace('<script src="app.js"></script>', "<script>" + a.replace("</script>", "<\\/script>") + "</script>")
(R / "infinite-fusion-dex-offline.html").write_text(h)
print("written infinite-fusion-dex-offline.html")
