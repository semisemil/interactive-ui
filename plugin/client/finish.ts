import type { ViewStyle } from "react-native";
import type { Colors } from "./design.ts";

export type Finish = ViewStyle & { backgroundImage?: string; backdropFilter?: string };

// Android resolves a removed edge width to NaN before consulting borderWidth.
// That can hide the next border or crash a gradient on the same native view.
export function borderEdges(width = 0) {
  return { borderWidth: width, borderTopWidth: width, borderRightWidth: width, borderBottomWidth: width, borderLeftWidth: width };
}

// Fabric and the browser accept the same linear/radial stops under different
// keys. Keep a real backgroundColor underneath for hosts without gradients.
export function gradient(c: Colors, image: string, borderWidth = 1): Finish {
  if (c.webMaterial) return {backgroundImage:image};
  if (image === "none") return {experimental_backgroundImage:[]};
  return { experimental_backgroundImage: image, ...borderEdges(borderWidth) };
}
