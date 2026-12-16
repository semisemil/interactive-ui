import type { ViewStyle, TextStyle } from "react-native";
import type { Colors } from "./design.ts";

export function isDesktop(c: Colors) {
  return c.styleId === "win95" || c.styleId === "winxp";
}

type Finish = ViewStyle & { backgroundImage?: string };

export function desktopFace(c: Colors) {
  return c.styleId === "winxp" ? c.dark ? "#292F3B" : "#ECE9D8" : c.dark ? "#343434" : "#D4D0C8";
}

// Classic uses opposing bevels. Luna uses a single blue keyline and a
// curved highlight. Native clients keep the same silhouette without CSS.
export function desktopPanel(c: Colors, kind: "window" | "button" | "default" | "well" | "selected" | "group"): Finish {
  const xp = c.styleId === "winxp";
  const well = kind === "well", active = kind === "selected", frame = kind === "window";
  const face = desktopFace(c);
  const fill = well ? c.surface0 : active ? c.accentSoft ?? c.surface0 : face;
  if (kind === "group") return {
    backgroundColor: xp ? c.surface0 : face, borderWidth:1, borderRadius:xp ? 5 : 0,
    borderColor:c.dark ? "#626876" : xp ? "#B5BAC4" : "#878787",
    ...(c.webMaterial && !xp ? {boxShadow:c.dark ? "0 1px #555" : "0 1px #fff"} : {}),
  };
  if (!xp) {
    const light = c.dark ? "#707070" : "#FFFFFF";
    const shade = c.dark ? "#101010" : "#3B3B3B";
    const mid = c.dark ? "#222222" : "#808080";
    const down = well || active;
    return {
      backgroundColor:fill, borderRadius:0, borderWidth:1,
      borderTopColor:down ? mid : light, borderLeftColor:down ? mid : light,
      borderRightColor:down ? light : shade, borderBottomColor:down ? light : shade,
      ...(c.webMaterial ? {
        boxShadow: (down ? "inset 1px 1px "+shade+", inset -1px -1px "+face : "inset -1px -1px "+mid+", inset 1px 1px "+face)
          + (kind==="default" ? ", 0 0 0 1px "+c.foreground : ""),
      } : {}),
    };
  }
  if (frame) return {
    backgroundColor:face, borderWidth:2, borderColor:c.dark ? "#285AAE" : "#0757D8",
    borderTopLeftRadius:9, borderTopRightRadius:9, borderBottomLeftRadius:3, borderBottomRightRadius:3,
    ...(c.webMaterial ? {boxShadow:"0 3px 7px #0000001a"} : {}),
  };
  if (well || active) return {
    backgroundColor:fill, borderRadius:well ? 1 : 4, borderWidth:1,
    borderColor:active ? c.accentInk : c.dark ? "#65758A" : "#7F9DB9",
    ...(c.webMaterial ? {backgroundImage:"none",boxShadow:"inset 0 1px 3px #00000021"} : {}),
  };
  return {
    backgroundColor:c.dark ? "#384355" : "#F8F7F1", borderRadius:4, borderWidth:1,
    borderColor:c.dark ? "#7392BB" : "#003C74",
    ...(c.webMaterial ? {
      backgroundImage:c.dark ? "linear-gradient(#47556a, #323c4c 62%, #252d39)" : "linear-gradient(#fff, #f6f5ef 57%, #dfddcf)",
      boxShadow:kind==="default" ? "inset 0 0 0 2px #6BAAF3, inset 0 3px 0 #ffffff88" : "inset 0 1px 0 #ffffff66, 0 1px 1px #00000020",
    } : {}),
  };
}

export function desktopBar(c: Colors, pad: number): Finish {
  const xp = c.styleId === "winxp";
  const pull = pad - (xp ? 0 : 3);
  return {
    backgroundColor:xp ? "#1258CF" : "#000080",
    marginHorizontal:-pull, marginTop:-pull, paddingHorizontal:xp ? 9 : 6, paddingVertical:xp ? 5 : 3,
    borderTopLeftRadius:xp ? 6 : 0, borderTopRightRadius:xp ? 6 : 0,
    ...(c.webMaterial ? {backgroundImage: xp
      ? c.dark ? "linear-gradient(#3971bd, #214e98 15%, #183974 87%, #122a56)" : "linear-gradient(#639cf5, #1065e6 14%, #0451df 52%, #0763ed 89%, #063dc0)"
      : c.dark ? "linear-gradient(90deg, #121566, #274767)" : "linear-gradient(90deg, #000080, #10508c 80%, #3975a4)"} : {}),
  };
}

export function desktopTitle(c: Colors): TextStyle {
  return {color:"#FFFFFF",fontSize:c.styleId==="winxp"?15:14,fontWeight:"700",lineHeight:21,
    ...(c.webMaterial && c.styleId==="winxp" ? {textShadowColor:"#123675",textShadowOffset:{width:1,height:1},textShadowRadius:1} : {})};
}

export function desktopFill(c: Colors): Finish {
  if (!c.webMaterial) return {};
  const gaps = `repeating-linear-gradient(90deg, transparent 0 9px, ${c.surface0} 9px 11px)`;
  return {backgroundImage:c.styleId==="winxp" ? gaps+", linear-gradient(#ffffff80, transparent 50%, #00000012 85%, #ffffff5c)" : gaps};
}
