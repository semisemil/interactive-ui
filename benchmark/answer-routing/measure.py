"""Compare exact instruction text, not provider billing or cache behavior."""
import json
import subprocess
from pathlib import Path

import tiktoken

folder = Path(__file__).resolve().parent
before = json.loads((folder.parent / "live-preview/current.json").read_text(encoding="utf-8"))["hints"]
script = """
import {buildHint} from './plugin/server/session.ts';
import {catalogHelp} from './plugin/shared/catalog.ts';
console.log(JSON.stringify({inline:buildHint(true),pane:buildHint(false),
    links:catalogHelp('links'),explore:catalogHelp('explore')}));
"""
after = json.loads(subprocess.check_output(
    ["node", "--experimental-transform-types", "--input-type=module", "-e", script], cwd=folder.parent.parent))
encoder = tiktoken.get_encoding("o200k_base")
def count(text):
    return len(encoder.encode(text))

report = {"encoding":encoder.name,"tiktoken":tiktoken.__version__,"instructions":after}
report["hintTokens"] = {mode:{"before":count(before[mode]),"after":count(after[mode])} for mode in before}
report["optionalCatalogResponseTokens"] = {key:count(after[key]) for key in ("links","explore")}
probe = json.loads((folder / "probe.json").read_text(encoding="utf-8"))
report["sampleSourceTokens"] = {
    variant: [None if source == "PLAIN" else count(source) for source in sources]
    for variant, sources in probe.items()
}
print(report["sampleSourceTokens"])
print(report["hintTokens"],report["optionalCatalogResponseTokens"])
(folder / "results.json").write_text(json.dumps(report, indent=2, ensure_ascii=False)+"\n",encoding="utf-8")
