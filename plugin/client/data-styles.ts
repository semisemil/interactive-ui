import { sizeSpace, type ComponentSize, type StyleId } from "./design.ts";

export const dataStyles = {
  fieldwork: { table: "rounded-header", rowPadding: 8, reflow: true, timeline: "ring", marker: 12, line: 2 },
  ledger: { table: "grid", rowPadding: 6, reflow: false, timeline: "log", marker: 10, line: 1 },
  paseo: { table: "flat", rowPadding: 8, reflow: false, timeline: "dot", marker: 8, line: 1 },
  editorial: { table: "document", rowPadding: 12, reflow: false, timeline: "rail", marker: 0, line: 2 },
  soft: { table: "cards", rowPadding: 10, reflow: true, timeline: "bubble", marker: 14, line: 2 },
  aurora: { table: "rounded-header", rowPadding: 11, reflow: true, timeline: "ring", marker: 11, line: 2 },
  glass: { table: "cards", rowPadding: 12, reflow: true, timeline: "bubble", marker: 12, line: 1 },
  winxp: { table: "framed", rowPadding: 7, reflow: true, timeline: "ring", marker: 10, line: 1 },
  win95: { table: "grid", rowPadding: 6, reflow: true, timeline: "square", marker: 9, line: 1 },
  studio: { table: "framed", rowPadding: 9, reflow: true, timeline: "square", marker: 8, line: 1 },
} as const;

export function dataStyle(style?: StyleId, size:ComponentSize="normal") {
  const base=dataStyles[style ?? "fieldwork"];
  return size==="normal" ? base : {...base,rowPadding:sizeSpace({size},base.rowPadding),marker:sizeSpace({size},base.marker)};
}
/** The theme changes the finish, never the axis or the signed data scale. */
export function barStyle(style: StyleId, bar: { left: number; width: number }) {
  const ledger = style === "ledger", editorial = style === "editorial";
  const height = style === "winxp" ? 16 : style === "win95" ? 12 : style === "glass" ? 14 : style === "aurora" ? 10 : style === "fieldwork" ? 12 : ledger ? 16 : style === "soft" ? 18 : editorial ? 10 : 6;
  const borderRadius = style === "glass" || style === "aurora" ? height/2 : style === "soft" ? 4 : style === "fieldwork" ? 3 : ledger || editorial || style === "win95" ? 0 : 2;
  return {
    track: { height, borderRadius },
    fill: {
      left: `${bar.left}%` as const, width: `${bar.width}%` as const,
      height: ledger ? 6 : editorial ? 4 : height,
      top: ledger ? 5 : editorial ? 3 : 0, borderRadius: ledger ? 1 : borderRadius,
    },
  };
}
