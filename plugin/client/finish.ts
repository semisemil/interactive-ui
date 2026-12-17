import type { ViewStyle } from "react-native";
import type { Colors } from "./design.ts";

export type Finish = ViewStyle & { backgroundImage?: string; backdropFilter?: string };

// Fabric and the browser accept the same linear/radial stops under different
// keys. Keep a real backgroundColor underneath for hosts without gradients.
export function gradient(c: Colors, image: string): Finish {
  if (c.webMaterial) return {backgroundImage:image};
  return {experimental_backgroundImage:image==="none" ? [] : image};
}
