import { Platform } from "react-native";

export const supportsNativeColorPicker = Platform.OS === "web";

/** Opens the host browser/Electron native color picker on web; no-op on native platforms. */
export function openNativeColorPicker(
  initialHex: string,
  onPreview: (hex: string) => void,
  onCommit: (hex: string) => void,
): void {
  if (Platform.OS !== "web") return;
  const doc = (globalThis as { document?: { createElement(tag: string): unknown; body?: { appendChild(node: unknown): void } } }).document;
  if (!doc || typeof doc.createElement !== "function") return;
  const input = doc.createElement("input") as {
    type: string;
    value: string;
    style: Record<string, string>;
    addEventListener(type: string, listener: () => void, options?: { once?: boolean }): void;
    click(): void;
    remove(): void;
  };
  input.type = "color";
  input.value = /^#[0-9a-f]{6}$/i.test(initialHex) ? initialHex : "#65C9BA";
  input.style.position = "fixed";
  input.style.opacity = "0";
  input.style.pointerEvents = "none";
  input.style.width = "1px";
  input.style.height = "1px";
  const cleanup = () => { try { input.remove(); } catch {} };
  input.addEventListener("input", () => onPreview(input.value));
  input.addEventListener("change", () => { onCommit(input.value); cleanup(); }, { once: true });
  doc.body?.appendChild(input);
  input.click();
}
