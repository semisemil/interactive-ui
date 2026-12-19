# /// script
# requires-python = ">=3.11"
# dependencies = ["tiktoken==0.11.0", "google-genai==3.11.1", "sentencepiece==0.2.1", "protobuf"]
# ///
"""uv run --no-project benchmark/answer-routing/syntax.py. No model calls."""
import json
from pathlib import Path
import subprocess

from google.genai.local_tokenizer import LocalTokenizer
import tiktoken

fixtures = json.loads(subprocess.check_output([
    "node", "--experimental-transform-types", str(Path(__file__).with_suffix(".mjs"))
]))


def measure(pieces):
    def count(s):
        return len(pieces(s))

    def totals(samples):
        return [sum(map(count, column)) for column in zip(*samples.values(), strict=True)]

    inputs = fixtures["input"]
    tools = count(inputs["tools"])
    examples = [
        '```openui-lang\nroot=Calculator("Total",2,7,"USD")\n```',
        'Calculator', 'C',
        'Column([Text("A"),Button("OK",["x"])])',
        '[{id:"a",label:"Email",type:"text",required:true},{id:"b",label:"Name",type:"text"}]',
        '[["a","Email","text",true],["b","Name"]]',
        '[["a","Email",true],["b","Name"]]',
    ]
    replay = {model: totals(samples) for model, samples in fixtures["replay"].items()}
    replay["total"] = list(map(sum, zip(*replay.values(), strict=True)))
    return {
        "tokens": [{"count": count(s), "pieces": pieces(s)} for s in examples],
        "hint": {mode: list(map(count, inputs[mode])) for mode in ("inline", "panels")},
        "panelHintPlusTools": [count(hint)+tools for hint in inputs["panels"]],
        "recorded_minified_noDefaults_bare": replay,
        "rowCases": {name: list(map(count, texts)) for name, texts in fixtures["rows"].items()},
        "rowTotal": totals(fixtures["rows"]),
        "pane": {name: list(map(count, texts)) for name, texts in fixtures["pane"].items()},
    }


results = {}
for name in ("o200k_base", "cl100k_base"):
    encoding = tiktoken.get_encoding(name)
    results[name] = measure(lambda s: [
        encoding.decode_single_token_bytes(t).decode("utf-8", "backslashreplace") for t in encoding.encode_ordinary(s)
    ])

gemini = LocalTokenizer(model_name="gemini-2.5-flash")
results["gemini-2.5-flash (local)"] = measure(lambda s: [
    t.decode("utf-8", "backslashreplace") for t in gemini.compute_tokens(s).tokens_info[0].tokens
])
print(json.dumps(results, ensure_ascii=False))
