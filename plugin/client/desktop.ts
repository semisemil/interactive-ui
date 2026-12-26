import type { TextStyle, ViewStyle } from "react-native";
import type { Colors } from "./design.ts";
import { gradient, type Finish } from "./finish.ts";

// Royale has a bright upper reflection. Embedded lights the lower half instead.
const royale = {
  face: "#EBE9ED", frame: "#3262BD", rim: "#84B0DF", line: "#879BB3",
  bar: "#3261BB", shadow: "#123675",
  barGradient: "linear-gradient(#99C6F1, #83C2ED 6%, #5593DE 39%, #3980D2 42%, #3472C5 50%, #2C55B1 97%, #254394)",
  copy: "linear-gradient(#9EC2EA, #649EE2 39%, #3B7DCB 44%, #3265B4 72%, #88AAD6)",
  copyHover: "linear-gradient(#C5E3FF, #78B1EB 39%, #498BD9 44%, #3873C6 72%, #AECBE7)",
  button: "#E9F1F5", buttonBorder: "#526E91", sheen: "#FFFFFFCC",
  buttonGradient: "linear-gradient(#FCFEFF, #ECF4FB 45%, #DCE9F6 49%, #CBDCED 78%, #B3C9E1)",
  primary: "#2459AF", primaryBorder: "#143A83", primarySheen: "#FFFFFF52",
  primaryGradient: "linear-gradient(#3B70BE, #356BCC 44%, #2258B9 48%, #194AA1 84%, #3264B4)",
  progress: "#37AD35",
};

const embedded = {
  face: "#232A31", frame: "#1D649C", rim: "#145B93", line: "#687683",
  bar: "#014880", shadow: "#001B31",
  barGradient: "linear-gradient(#1D649C, #013158 6%, #013A68 39%, #014880 46%, #145B93 97%, #014880)",
  copy: "linear-gradient(#034A82, #044B83 38%, #165D95 70%, #246BA3)",
  copyHover: "linear-gradient(#186498, #10568F 38%, #2576AE 70%, #4089BA)",
  button: "#36414C", buttonBorder: "#101820", sheen: "#FFFFFF20",
  buttonGradient: "linear-gradient(#495663, #404C57 45%, #313C47 49%, #28333D 82%, #303B45)",
  primary: "#014880", primaryBorder: "#001D36", primarySheen: "#FFFFFF28",
  primaryGradient: "linear-gradient(#1D649C, #145B93 43%, #014880 47%, #073E70 79%, #145B93)",
  progress: "#429AD2",
};

export function xpPalette(c: Colors) {
  return c.dark ? embedded : royale;
}

export function isDesktop(c: Colors) {
  return c.styleId === "win95" || c.styleId === "winxp";
}

export function desktopFace(c: Colors) {
  return c.styleId === "winxp" ? xpPalette(c).face : c.dark ? "#343434" : "#D4D0C8";
}

export function desktopPanel(c: Colors, kind: "window" | "button" | "default" | "well" | "selected" | "group" | "disabled", pressed = false): Finish {
  const xp = c.styleId === "winxp" ? xpPalette(c) : undefined;
  const well = kind === "well", active = kind === "selected", frame = kind === "window";
  const face = desktopFace(c);
  const primary = kind === "default";
  if (kind === "disabled") return {
    backgroundColor:face, borderWidth:1, borderRadius:xp ? 4 : 0,
    borderColor:xp?.line ?? (c.dark ? "#595959" : "#A39F98"),
    ...gradient(c,"none"), boxShadow:c.webMaterial ? "none" : [],
  };
  const fill = well ? c.surface0 : active ? c.accentSoft ?? c.surface0 : face;
  if (kind === "group") return {
    backgroundColor: xp ? c.surface0 : face, borderWidth:1, borderRadius:xp ? 5 : 0,
    borderColor:xp?.line ?? (c.dark ? "#626876" : "#878787"),
    ...(!xp ? {boxShadow:c.dark ? "0 1px #555" : "0 1px #fff"} : {}),
  };
  if (!xp) {
    const light = primary ? "#96B6F4" : c.dark ? "#707070" : "#FFFFFF";
    const shade = primary ? "#030C37" : c.dark ? "#101010" : "#3B3B3B";
    const mid = primary ? "#0D2263" : c.dark ? "#222222" : "#808080";
    const inner = primary ? "#446FD0" : face;
    const down = well || active || pressed;
    return {
      backgroundColor:primary ? c.dark ? "#203981" : "#15379B" : fill, borderRadius:0, borderWidth:1,
      borderTopColor:down ? mid : light, borderLeftColor:down ? mid : light,
      borderRightColor:down ? light : shade, borderBottomColor:down ? light : shade,
      boxShadow: (down ? "inset 1px 1px "+shade+", inset -1px -1px "+inner : "inset -1px -1px "+mid+", inset 1px 1px "+inner)
        + (primary ? ", 0 0 0 1px #050A1F" : ""),
    };
  }
  if (frame) return {
    backgroundColor:face, borderWidth:2, borderColor:xp.frame,
    borderTopLeftRadius:9, borderTopRightRadius:9, borderBottomLeftRadius:3, borderBottomRightRadius:3,
    boxShadow:`inset 0 0 0 1px ${xp.rim}, 0 3px 7px #0000001a`,
  };
  if (well || active) return {
    backgroundColor:fill, borderRadius:well ? 1 : 4, borderWidth:1,
    borderColor:active ? c.accentInk : xp.line,
    ...gradient(c,"none"),boxShadow:"inset 0 1px 3px #00000021",
  };
  return {
    backgroundColor:primary ? xp.primary : xp.button, borderRadius:4, borderWidth:1,
    borderColor:primary ? xp.primaryBorder : xp.buttonBorder,
    ...gradient(c,pressed ? "none" : primary ? xp.primaryGradient : xp.buttonGradient),
    boxShadow:pressed ? "inset 0 2px 4px #00000055" :
      `inset 0 1px 0 ${primary ? xp.primarySheen : xp.sheen}, inset 0 -1px 1px #00000026, 0 1px 2px #00000024`,
  };
}

export const w99ActiveTitle = "#0A246A";
export const w99TitleLimit = 0.82;

export function desktopBar(c: Colors, pad: number, longTitle = false): Finish {
  const xp = c.styleId === "winxp" ? xpPalette(c) : undefined;
  const pull = pad - (xp ? 0 : 3);
  // Keep the original two-stop fade unless white lettering reaches the sky-blue end.
  const mid = longTitle ? `, ${c.dark ? "#456794" : "#4D6EA6"} ${w99TitleLimit*100}%` : "";
  return {
    backgroundColor:xp?.bar ?? w99ActiveTitle,
    marginHorizontal:-pull, marginTop:-pull, paddingHorizontal:xp ? 9 : 6, paddingVertical:xp ? 5 : 3,
    borderTopLeftRadius:xp ? 6 : 0, borderTopRightRadius:xp ? 6 : 0,
    ...gradient(c, xp?.barGradient ?? `linear-gradient(90deg, ${w99ActiveTitle}${mid}, ${c.dark ? "#7FAAD6" : "#A6CAF0"})`, 0),
  };
}

export function desktopTitle(c: Colors): TextStyle & {color:string} {
  return {color:"#FFFFFF",fontSize:c.styleId==="winxp"?15:14,fontWeight:"700",lineHeight:21,
    ...(c.styleId==="winxp" ? {textShadowColor:xpPalette(c).shadow,textShadowOffset:{width:1,height:1},textShadowRadius:1} : {})};
}

export function desktopFill(c: Colors, kind: "bar" | "track"): Finish {
  const sheen = "linear-gradient(#ffffff80, transparent 50%, #00000012 85%, #ffffff5c)";
  if (kind === "bar" || !c.webMaterial) return c.styleId==="winxp" ? gradient(c,sheen,0) : {};
  const gaps = `repeating-linear-gradient(90deg, transparent 0 9px, ${c.surface0} 9px 11px)`;
  return gradient(c,c.styleId==="winxp" ? gaps+", "+sheen : gaps);
}

// Fabric has no repeating gradients. Mask the full track, not the animated
// value, so a short bar has fewer blocks instead of narrower ones.
export function trackGaps(width: number, background: string): ViewStyle {
  const count = Math.floor(width/11);
  if (!count) return {};
  const stops = Array.from({length:count},(_,i)=>{
    const from = i*11;
    return `transparent ${from}px ${from+9}px, ${background} ${from+9}px ${from+11}px`;
  });
  return {experimental_backgroundImage:`linear-gradient(90deg, ${stops.join(", ")}, transparent ${count*11}px)`};
}
