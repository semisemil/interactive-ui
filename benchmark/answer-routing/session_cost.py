"""From repo root: python benchmark/answer-routing/session_cost.py. No provider calls."""
import json
import subprocess
from pathlib import Path

import tiktoken

js="""import {data,stop} from './benchmark/answer-routing/session.mjs';
console.log(JSON.stringify(data));stop?.();"""

folder = Path(__file__).resolve().parent
before = json.loads((folder / "before-routing.json").read_text(encoding="utf-8"))
previous = json.loads((folder / "pre-compact.json").read_text(encoding="utf-8"))
after = json.loads(subprocess.check_output(
    ["node", "--experimental-transform-types", "--input-type=module", "-e", js], cwd=folder.parent.parent))
encoder = tiktoken.get_encoding("o200k_base")


def count(text):
    return len(encoder.encode(text))


# Required lookups, not predictions of model choices. Both variants can batch groups.
def route(session, groups):
    hint = session["hint"]
    missing = [group for group in groups if any(name + "(" not in hint for name in groups[group])]
    fixed = count(hint) + sum(map(count, session["descriptions"]))
    if not missing:
        return fixed, 0
    key = ",".join(missing)
    response = session["lookup"][key]
    for group in missing:
        assert all(name + "(" in hint + response for name in groups[group])
    args = json.dumps({"group": key}, separators=(",", ":"))
    return fixed + count(args) + count(response), 1


# The old links response names Metric but lacks its signature. Compare Reveal on equal terms.
links = {"links": ["Reveal"]}
explore = {"explore": ["Compare", "Step", "InlineExploration", "KnowledgeCheck", "AnnotatedVisual"]}
for label, snapshot in [("before", before), ("after", after)]:
    for mode, session in snapshot.items():
        print(label, mode, "hint", count(session["hint"]), "descriptions", sum(map(count, session["descriptions"])))
        for groups in [{}, links, explore, links | explore]:
            print(",".join(groups) or "base", "(tokens, calls)", route(session, groups))
    print("unknown group response", count(snapshot["panels"]["lookup"]["bad"]))

panels = after["panels"]
prior_tools = [dict(tool, description=description) for tool, description in
               zip(panels["schemas"]["compact"], previous["descriptions"], strict=True)]
prior_cost = count(json.dumps(prior_tools, separators=(",", ":")))
print("pre-compact inline", count(previous["inline"]), "panels", count(previous["hint"]),
      "tools", prior_cost, "with panel prompt", prior_cost + count(previous["hint"]))
for label, tools in panels["schemas"].items():
    cost = count(json.dumps(tools, separators=(",", ":")))
    print(label, "tools", cost, "with panel prompt", cost + count(panels["hint"]))
    for tool in tools:
        print(tool["name"], count(json.dumps(tool, separators=(",", ":"))))

controls = json.loads(subprocess.check_output(
    ["node", "--experimental-transform-types", str(folder / "control-cost.mjs")]))
native_reads = controls.pop("nativeReads")
for name, pair in controls.items():
    print(name, "explicit / compact", {key: list(map(count, values)) for key, values in pair.items()})
print("native CardPreview (updates: read tokens)", {int(i): count(text) for i, text in native_reads.items()})
