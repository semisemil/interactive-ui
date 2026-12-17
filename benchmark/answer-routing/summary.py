"""Aggregate billed-shape usage from completed responses, not local token estimates."""
import json
import statistics
import sys
import subprocess
from pathlib import Path

import tiktoken

folder = Path(__file__).resolve().parent
encoder = tiktoken.get_encoding("o200k_base")
print("file variant questions input cached_input output total calls returned_o200k valid_ms_median valid_count")
for name in sys.argv[1:] or ["live-results.json","candidate-results.json","example-results.json","retry-results.json"]:
    runs = json.loads((folder / name).read_text(encoding="utf8"))["runs"]
    for variant in sorted(set(r["variant"] for r in runs)):
        selected = [r for r in runs if r["variant"] == variant]
        assert len(set(r["id"] for r in selected)) == len(selected)
        turns = [t for r in selected for t in r["turns"]]
        elapsed = [r["validMs"] for r in selected if "validMs" in r]
        returns = [p["functionResponse"]["response"]["text"] for t in turns for p in t.get("returned",[])]
        if "usage" in selected[0]:  # Codex reports a cumulative total per ephemeral thread.
            usage = [r["usage"] for r in selected]
            keys = ["inputTokens","cachedInputTokens","outputTokens","totalTokens"]
        else:
            usage = [t["usage"] for t in turns]
            keys = ["promptTokenCount","cachedContentTokenCount","candidatesTokenCount","totalTokenCount"]
        totals = [sum(u.get(k,0) for u in usage) if any(k in u for u in usage) else "-" for k in keys]
        print(name, variant, len(selected), *totals,
            sum(len(t["calls"]) for t in turns), sum(len(encoder.encode(s)) for s in returns),
            statistics.median(elapsed) if elapsed else "-",len(elapsed))

if len(sys.argv) > 1:
    sys.exit()

pairs = json.loads(subprocess.check_output(
    ["node","--experimental-transform-types",str(folder / "compact-live.mjs")]))
for key in ["source","candidate"]:
    counts = [len(encoder.encode(p[key])) for p in pairs]
    print(key, sum(counts), dict(zip([p["id"] for p in pairs],counts)))
