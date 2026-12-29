export const catalogKey="interactive-ui.catalog";
export const catalogVersion=11;

// Bare JSX is allowed. A stored standalone HTML document is never an answer.
export function isAnswerSource(source:string) {
  const start=source.replace(/^(?:\s|\/\/[^\r\n]*|\/\*[\s\S]*?\*\/)+/,'');
  return /^(?:(?:const|let|var|function|class|for|if)\b|<(?![!?]|(?:html|head|body|style|script)\b))/i.test(start);
}

export function checkAuthoring(source:string) {
  if(!isAnswerSource(source))throw Error("Expected answer source: optional JavaScript calculations followed by JSX.");
}
