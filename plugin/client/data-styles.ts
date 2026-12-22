import { sizeSpace, type ComponentSize, type StyleId } from "./design.ts";

export const dataStyles = {
  fieldwork: { table: "rounded-header", rowPadding: 8, reflow: true },
  ledger: { table: "grid", rowPadding: 6, reflow: false },
  paseo: { table: "flat", rowPadding: 8, reflow: false },
  editorial: { table: "document", rowPadding: 12, reflow: false },
  soft: { table: "cards", rowPadding: 10, reflow: true },
  aurora: { table: "rounded-header", rowPadding: 11, reflow: true },
  glass: { table: "cards", rowPadding: 12, reflow: true },
  winxp: { table: "framed", rowPadding: 7, reflow: true },
  win95: { table: "grid", rowPadding: 6, reflow: true },
  studio: { table: "framed", rowPadding: 9, reflow: true },
} as const;

export function dataStyle(style?: StyleId, size:ComponentSize="normal") {
  const base=dataStyles[style ?? "fieldwork"];
  return size==="normal" ? base : {...base,rowPadding:sizeSpace({size},base.rowPadding)};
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
