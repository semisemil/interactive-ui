"""Count exact fixture text. No provider calls or billing estimates."""
import json
from pathlib import Path
import tiktoken

folder = Path(__file__).resolve().parent
baseline = json.loads((folder / "baseline.json").read_text(encoding="utf-8-sig"))
current = json.loads((folder / "current.json").read_text(encoding="utf-8-sig"))
encoding = tiktoken.get_encoding("o200k_base")


def count(text):
    return len(encoding.encode(text, disallowed_special=()))


def pair(before, after):
    return {"baseline": before, "current": after, "delta": after - before}


def measure():
    inputs = []
    for mode in ("inline", "pane"):
        old_hint, new_hint = baseline["hints"][mode], current["hints"][mode]
        for sample in current["samples"]:
            inputs.append({"mode": mode, "case": sample["id"],
                           "hintTokens": pair(count(old_hint), count(new_hint)),
                           "requestTokens": count(sample["request"]),
                           "inputTokens": pair(count(old_hint + "\n" + sample["request"]), count(new_hint + "\n" + sample["request"]))})
    outputs = [{"case": sample["id"], "outputTokens": pair(count(sample["baseline"]), count(sample["current"]))}
               for sample in current["samples"]]
    return {"inputs": inputs, "outputs": outputs}


runs = [measure() for _ in range(3)]
assert all(run == runs[0] for run in runs)
result = {"schemaVersion": 1, "baselineCommit": baseline["commit"], "encoding": "o200k_base",
          "tiktokenVersion": tiktoken.__version__, "runCount": len(runs), "tokenSpread": 0,
          "method": "Deterministic exact-text counts, not recorded model usage. Input is buildHint + LF + fixed user request. Output includes the complete openui-lang fence. No tool schemas, host prompt, provider framing or submission messages.",
          "comparison": "Additive feature overhead: baseline has identical controls and Button but no live preview. It is not a functionality-equivalent implementation of the preview requirement.",
          **runs[0], "runs": runs, "validation": current["checks"]}
(folder / "results.json").write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
print(json.dumps({"inputs": result["inputs"], "outputs": result["outputs"], "runCount": len(runs), "tokenSpread": 0}, indent=2))
