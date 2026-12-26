import { createElement, memo, useMemo, useState } from "react";
import { Platform, Text, View } from "react-native";
import { HtmlFrame } from "@getpaseo/plugin/client/ui";
import katex from "katex";
import { body, type Colors } from "./design";

const maxSourceLength = 8192;
function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
}

function typeset(tex: string, inline: boolean): string | null {
  if (tex.length > maxSourceLength) return null;
  let depth = 0;
  for (let i = 0; i < tex.length; i++) {
    if (tex[i] === "\\") { i++; continue; }
    if (tex[i] === "{" && ++depth > 64) return null;
    if (tex[i] === "}") depth--;
  }
  try {
    // MathML needs neither KaTeX's font assets nor a script in the frame.
    const result = katex.renderToString(tex, { output: "mathml", displayMode: !inline, throwOnError: true, trust: false, maxExpand: 100, maxSize: 16,
      // MathML supports localized text in formula labels such as Korean subscripts.
      strict: code=>code==="unicodeTextInMathMode" ? "ignore" : "error",
    });
    return result.length <= 131072 ? result : null;
  } catch {
    return null;
  }
}

function AnswerMath({ tex, colors, inline = false }: { tex: string; colors: Colors; inline?: boolean }) {
  const math = useMemo(() => typeset(tex, inline), [tex, inline]);
  const [failedDocument, setFailedDocument] = useState<string | null>(null);
  const source = tex.length > maxSourceLength ? tex.slice(0, maxSourceLength) + "…" : tex;
  const font = body(colors);
  // The host owns theme colors. Still constrain CSS interpolation separately
  // from HTML escaping so a malformed palette cannot add declarations.
  const ink = /^[#a-zA-Z0-9(),.%\s-]+$/.test(colors.foreground) ? colors.foreground : "currentColor";
  const size = typeof font.fontSize === "number" ? font.fontSize : 14;
  const css = `.iui-answer-math{color:${ink};font-size:${size}px;line-height:1.5;max-width:100%;overflow-x:auto;overflow-y:hidden;box-sizing:border-box}.iui-answer-math math{font-size:1em;margin:0}.iui-answer-math .iui-math-fallback{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;margin:0}.iui-answer-math .iui-math-fallback{display:none}@supports not (math-style:normal){.iui-answer-math .katex{display:none}.iui-answer-math .iui-math-fallback{display:block}}`;
  const contents = math ? `${math}<span class="iui-math-fallback" aria-hidden="true">${escapeHtml(source)}</span>` : "";
  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'none'; img-src 'none'; font-src 'none'; connect-src 'none'"><style>html,body{margin:0;padding:0;background:transparent;color-scheme:${colors.dark ? "dark" : "light"}}${css}</style></head><body><div class="iui-answer-math" role="math" aria-label="${escapeHtml(source)}">${contents}</div></body></html>`;
  const fallback = <Text selectable accessibilityLabel={source} style={font}>{source}</Text>;
  if (!math) return fallback;
  if (Platform.OS === "web") return createElement(inline ? "span" : "div", {
    role: "math", "aria-label": source, className: "iui-answer-math",
    style: { display: inline ? "inline-block" : "block", verticalAlign: "middle", maxWidth: "100%", minWidth: 0, overflowX: "auto", color: colors.foreground, fontSize: size },
    dangerouslySetInnerHTML: { __html: `<style>${css}</style>${contents}` },
  });
  if (!HtmlFrame || failedDocument === html) return fallback;
  return <View style={{ minWidth: 0, maxWidth: "100%", width: "100%" }}>
    <HtmlFrame html={html} height={Math.ceil(size * 2.5)} autoHeight={{ min: Math.ceil(size * 1.5), max: 480 }} scrollEnabled
      csp={{ resourceDomains: [], connectDomains: [] }} onError={() => setFailedDocument(html)} />
  </View>;
}

const MemoAnswerMath=memo(AnswerMath);
export {MemoAnswerMath as AnswerMath};
