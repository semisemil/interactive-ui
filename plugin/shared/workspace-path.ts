const reserved = /^(?:con|prn|aux|nul|(?:com|lpt)[1-9¹²³]) *(?:\.|$)/i;

export function validSegment(part: string) {
  return !!part && !part.startsWith(".") && !/[\\/:\x00-\x1f\x7f-\x9f]|[ .]$/.test(part) && !reserved.test(part);
}

export function workspaceParts(path: string) {
  const parts = path.replace(/^\.[\\/]/, "").split(/[\\/]/);
  return parts.every(validSegment) ? parts : null;
}
