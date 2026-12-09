import type { StyleId } from "./design";

export const dataStyles = {
  fieldwork: { table: "rounded-header", rowPadding: 8, reflow: true, timeline: "ring", marker: 12, line: 2 },
  ledger: { table: "grid", rowPadding: 6, reflow: false, timeline: "log", marker: 10, line: 1 },
  paseo: { table: "flat", rowPadding: 8, reflow: false, timeline: "dot", marker: 8, line: 1 },
  editorial: { table: "document", rowPadding: 12, reflow: false, timeline: "rail", marker: 0, line: 2 },
  soft: { table: "cards", rowPadding: 10, reflow: true, timeline: "bubble", marker: 14, line: 2 },
} as const;

export function dataStyle(style?: StyleId) {
  return dataStyles[style ?? "fieldwork"];
}
