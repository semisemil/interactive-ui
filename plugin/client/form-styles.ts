import type { TextStyle, ViewStyle } from "react-native";
import { isDesktop, desktopFace, desktopPanel, xpPalette, disabledFill, glassBorder, hasMaterial, materialAction, choiceFinish, materialPanel, metricFinish, headerBand, headerText, row, seriesColor, sizedStyle, sizeStep, type Colors } from "./design.ts";
import { borderEdges, gradient } from "./finish.ts";
import { contrastForeground } from "./palette.ts";

export function formStyle(colors: Colors) {
  const { styleId, surface0, surface1, surface2, foreground, foregroundMuted, border, accent } = colors;
  const ledger = styleId === "ledger", editorial = styleId === "editorial", soft = styleId === "soft";
  const studio = styleId === "studio", fieldwork = styleId === "fieldwork", paseo = styleId === "paseo";
  const ink = colors.accentInk ?? seriesColor(colors, 0);
  const tint = colors.accentSoft ?? surface2, rim = colors.accentBorder ?? ink;
  const glass = styleId==="glass", aurora = styleId==="aurora";
  const desktop = isDesktop(colors), xp = styleId==="winxp";
  const narrow = colors.narrow;
  const radius = desktop ? xp ? 4 : 0 : glass ? 14 : aurora ? 11 : editorial ? 0 : ledger ? 2 : soft || fieldwork ? 10 : 8;
  const field: ViewStyle = ledger ? { borderWidth: 1, borderColor: border }
    : glass ? { gap: 7, paddingHorizontal: 3 } : aurora ? { gap: 8 }
    : soft ? { padding: 12, gap: 8, borderRadius: radius, backgroundColor: tint } : { gap: 6 };
  const label: TextStyle = {
    color: foreground, fontSize: ledger || studio || editorial ? 12 : 13,
    fontWeight: editorial || fieldwork ? "700" : studio ? "500" : "600", lineHeight: 18,
    ...(ledger ? { ...headerBand(colors), ...headerText(colors), paddingHorizontal: 10, paddingVertical: 6 } : {}),
    ...(paseo ? { paddingBottom: 2 } : {}),
    ...(editorial ? { textTransform: "uppercase", letterSpacing: 1 } : {}),
  };
  const input: TextStyle = {
    borderWidth: editorial ? 0 : 1, borderBottomWidth: 1, borderColor: border, borderRadius: radius,
    backgroundColor: editorial ? "transparent" : paseo ? surface1 : surface0,
    color: foreground, paddingHorizontal: editorial ? 0 : 11, paddingVertical: 8, fontSize: 14,
    ...(ledger ? { margin: 6 } : {}),
    ...(desktop ? desktopPanel(colors,"well") : glass ? materialPanel(colors) : aurora ? {borderColor: colors.webMaterial ? colors.dark ? "#ffffff29" : "#18235029" : border, backgroundColor:surface0} : {}),
  };
  const panel: ViewStyle = desktop ? {...desktopPanel(colors,"group"),padding:10} : hasMaterial(colors) ? {...materialPanel(colors),padding:14,borderRadius:radius} : editorial ? { borderLeftWidth: 2, borderColor: border, paddingLeft: 12, paddingVertical: 6 }
    : { padding: 12, borderRadius: radius, backgroundColor: studio ? surface0 : surface1,
        borderWidth: soft || paseo ? 0 : 1, borderColor: border };
  const options: ViewStyle = { ...row, gap: ledger ? 4 : 8, ...(ledger ? { padding: 6 } : {}) };
  const list: ViewStyle = ledger ? { borderWidth: 1, borderColor: border }
    : desktop ? {...desktopPanel(colors,"well"),gap:xp?4:1,padding:xp?5:3} : { gap: glass ? 11 : aurora ? 9 : editorial ? 0 : soft ? 10 : paseo ? 5 : 8 };
  function choice(selected: boolean, index = 0): ViewStyle {
    const base: ViewStyle = { maxWidth: "100%", paddingHorizontal: 14, paddingVertical: 12,
      borderWidth: 1, borderColor: selected ? rim : border, borderRadius: radius };
    switch (styleId) {
      case "win95": case "winxp":
        return {...base, ...(selected?desktopPanel(colors,"selected"):{borderColor:"transparent",backgroundColor:surface0}),
          paddingVertical:narrow?9:xp?12:10,paddingHorizontal:narrow?9:xp?14:12};
      case "glass":
        return {...base,...materialPanel(colors,selected),paddingHorizontal:narrow?12:16,paddingVertical:narrow?11:14};
      case "aurora":
        return {...base,...choiceFinish(colors,selected),paddingHorizontal:narrow?12:15,paddingVertical:narrow?11:13,borderRadius:14};
      case "ledger":
        return { ...base, borderWidth: 0, borderRadius: 0, borderTopWidth: index ? 1 : 0, borderColor: border,
          paddingVertical: 11, backgroundColor: selected ? surface2 : surface0,
          ...(selected ? { borderLeftWidth: 3, borderLeftColor: ink, paddingLeft: 12 } : {}) };
      case "editorial":
        return { ...base, borderWidth: 0, borderBottomWidth: 1, borderColor: border, paddingVertical: 14, paddingHorizontal: 4,
          ...(selected ? { borderLeftWidth: 3, borderLeftColor: ink, paddingLeft: 12 } : {}) };
      case "soft":
        return { ...base, borderRadius: 12, paddingVertical: 14,
          backgroundColor: selected ? colors.primarySoft ?? tint : surface1 };
      case "studio":
        return { ...base, borderRadius: 10, backgroundColor: selected ? surface1 : surface0 };
      case "paseo":
        return { ...base, paddingHorizontal: 12, paddingVertical: 11, backgroundColor: selected ? surface2 : surface0 };
      default:
        return { ...base, borderRadius: 12, backgroundColor: selected ? tint : surface1,
          ...(selected ? { borderLeftWidth: 3, borderLeftColor: ink } : {}) };
    }
  }
  function choiceText(selected: boolean): TextStyle {
    if (desktop) return {fontSize:14,lineHeight:20,fontWeight:selected?"700":"500",color:foreground};
    if (glass || aurora) return {fontSize:15,lineHeight:21,fontWeight:aurora||selected?"700":"600",letterSpacing:glass?-0.3:-0.15,color:foreground};
    return { fontSize: editorial ? 15 : ledger ? 13 : 14, lineHeight: soft || fieldwork ? 20 : 21,
      color: foreground, fontWeight: selected || fieldwork || soft ? "700" : paseo ? "500" : "600",
      letterSpacing: ledger ? 0.35 : studio ? -0.2 : 0 };
  }
  const detailText: TextStyle = { fontSize: ledger ? 12 : 13, lineHeight: 19, color: foregroundMuted };
  function indicator(selected: boolean, multiple: boolean) {
    const base = ledger || editorial ? 16 : soft || fieldwork ? 18 : 17;
    const size = sizeStep(colors,Math.min(16,base-1),base,Math.max(19,base+2));
    const solid = selected && (multiple || fieldwork || glass);
    const ring: ViewStyle = {
      width: size, height: size, borderRadius: !multiple ? size / 2 : desktop ? xp ? 2 : 0 : ledger || editorial ? 2 : soft ? 5 : 4,
      borderWidth: editorial || paseo ? 1 : selected && !solid ? 2 : 1.5,
      borderColor: selected ? ink : foregroundMuted,
      backgroundColor: solid ? ink : selected && (soft || studio) ? tint : "transparent",
      alignItems: "center", justifyContent: "center",
    };
    const core = solid ? contrastForeground(ink) : ink;
    const diameter = sizeStep(colors,6,base === 18 ? 8 : 7,9);
    const dot: ViewStyle = { width: diameter, height: diameter, borderRadius: diameter / 2, backgroundColor: core };
    return { ring, dot, core, check: multiple };
  }
  // Recommendations are advisory. Keep selection indicators and actions primary.
  const badgeBackground = desktop ? surface0 : aurora ? surface1 : soft ? colors.secondarySoft ?? surface2 : studio ? surface2 : editorial ? undefined : tint;
  const badge: ViewStyle = { flexDirection: "row", alignItems: "center", gap: 5, maxWidth: "100%",
    backgroundColor: badgeBackground, borderWidth: ledger || fieldwork || studio ? 1 : 0,
    borderColor: fieldwork || ledger ? rim : border, borderRadius: desktop ? radius : editorial ? 0 : ledger ? 2 : studio ? 5 : soft ? 6 : 999,
    paddingHorizontal: editorial ? 0 : 7, paddingVertical: editorial ? 0 : 2 };
  const badgeText: TextStyle = { fontSize: 11, lineHeight: 15, flexShrink: 1,
    fontWeight: paseo ? "500" : studio ? "600" : "700",
    color: soft ? foreground : colors.accentSecondary ?? ink,
    ...(ledger || editorial ? { textTransform: "uppercase", letterSpacing: editorial ? 0.8 : 0.55 } : {}) };
  function chip(selected: boolean): ViewStyle {
    if (desktop) return {...desktopPanel(colors,selected?"selected":"button"),paddingHorizontal:12,paddingVertical:6,maxWidth:"100%"};
    return { ...(aurora ? materialPanel(colors,selected) : choice(selected)), borderRadius: glass ? 999 : radius, paddingHorizontal: editorial ? 4 : 11, paddingVertical: 7,
      ...(ledger ? { borderWidth: 1, borderTopWidth: 1, borderColor: selected ? rim : border } : {}),
      ...(selected && (fieldwork || ledger) ? { paddingLeft: 9 } : {}),
      ...(aurora ? {maxWidth:"100%"} : {}),
    };
  }
  const chipText = (selected: boolean): TextStyle => ({ ...choiceText(selected), fontSize: 13, lineHeight: 19, fontWeight: selected ? "700" : "500" });
  const footer: ViewStyle = { ...row, ...(desktop ? {paddingTop:6,borderTopWidth:1,borderTopColor:border} : ledger || studio ? { borderTopWidth: 1, borderColor: border, paddingTop: 10 }
    : { paddingTop: fieldwork || soft ? 4 : 0 }) };
  const shape: ViewStyle = {
    borderRadius: glass || soft ? 999 : ledger ? 0 : studio ? 5 : radius,
    paddingHorizontal: editorial ? 6 : paseo ? 12 : glass || soft ? 18 : xp ? 16 : 14,
    paddingVertical: paseo ? 5 : glass || soft ? 9 : aurora ? 8 : 7,
    borderWidth: editorial ? 0 : 1,
  };
  const primary = studio ? ink : accent;
  const button: ViewStyle = { ...shape, backgroundColor: primary, borderColor: primary,
    ...(desktop ? {...desktopPanel(colors,"default"),minWidth:xp?83:77}
      : editorial ? {backgroundColor:"transparent",borderBottomWidth:2,borderColor:ink}
      : materialAction(colors)) };
  const typography: TextStyle = ledger ? { textTransform:"uppercase", letterSpacing:0.65 }
    : editorial ? {letterSpacing:0.45} : {};
  const buttonText: TextStyle = { ...typography, fontWeight: paseo ? "600" : "700",
    color: desktop ? "#FFFFFF" : editorial ? ink : studio ? contrastForeground(primary) : colors.accentForeground,
    ...(xp ? {textShadowColor:xpPalette(colors).shadow,textShadowOffset:{width:1,height:1},textShadowRadius:1} : {}) };
  const secondaryButton: ViewStyle = { ...shape,
    backgroundColor: editorial || ledger ? "transparent" : soft ? colors.secondarySoft ?? tint : paseo ? surface2 : surface0,
    borderColor: ledger || editorial ? foregroundMuted : soft ? rim : border,
    ...(editorial ? {borderBottomWidth:1} : desktop ? desktopPanel(colors,"button") : hasMaterial(colors) ? materialPanel(colors) : {}) };
  const secondaryButtonText: TextStyle = { ...typography, color:foreground, fontWeight:ledger || soft ? "600" : "500" };
  const selectedButton: ViewStyle = desktop ? desktopPanel(colors,"selected")
    : hasMaterial(colors) ? choiceFinish(colors,true)
    : editorial ? {borderBottomColor:ink} : {backgroundColor:tint,borderColor:ink};
  const resting:ViewStyle = hasMaterial(colors) ? {...gradient(colors,"none"),boxShadow:colors.webMaterial?"none":[]} : {};
  const disabledButton: ViewStyle = desktop ? desktopPanel(colors,"disabled") : { ...resting, backgroundColor: editorial ? "transparent" : disabledFill(colors), borderColor: glassBorder(colors,border) };
  const doneButton: ViewStyle = desktop ? selectedButton : { ...resting, backgroundColor: editorial ? "transparent" : soft ? colors.secondarySoft ?? tint : studio || ledger ? surface1 : tint,
    borderColor: rim };
  const doneText: TextStyle = { color: desktop || studio || ledger || soft ? foreground : ink, textShadowColor:"transparent" };
  const disabledText: TextStyle = { color: desktop ? colors.dark ? "#A8B2BF" : "#504F55" : foregroundMuted, textShadowColor:"transparent" };
  function pressed(primary:boolean): ViewStyle | undefined {
    if (desktop) return {...desktopPanel(colors,primary?"default":"button",true),transform:[{translateY:1}]};
  }
  const track: ViewStyle = { height: (editorial ? 3 : ledger || studio ? 4 : soft ? 8 : 6)+sizeStep(colors,-1,0,1),
    borderRadius: ledger || editorial ? 0 : 4, backgroundColor: border };
  const scale = <T extends ViewStyle|TextStyle>(style:T)=>sizedStyle(colors,style);
  const framed = <T extends ViewStyle>(style:T) => scale({ ...borderEdges(style.borderWidth), ...style });
  return { field:scale(field),label:scale(label),input:framed(input),panel:framed(panel),options:scale(options),list:scale(list),
    choice:(selected:boolean,index=0)=>framed(choice(selected,index)),choiceText:(selected:boolean)=>scale(choiceText(selected)),
    detailText:scale(detailText),indicator,badge:scale(badge),badgeText:scale(badgeText),
    badgeDot:studio||aurora,chip:(selected:boolean)=>framed(chip(selected)),chipText:(selected:boolean)=>scale(chipText(selected)),
    footer:scale(footer),button:framed(button),buttonText,secondaryButton:framed(secondaryButton),secondaryButtonText,
    selectedButton,disabledButton,disabledText,
    doneButton, doneText, pressed, track, ink };
}

export function paneCopyStyle(colors: Colors, highlighted: boolean) {
  const { surface0, surface1, surface2, foreground, border, accentSoft = surface2, accentBorder = border } = colors;
  const ink = colors.accentInk ?? foreground;
  const keyline = highlighted ? ink : border;
  let iconColor = highlighted ? ink : foreground;
  let face: ViewStyle;
  let pressed: ViewStyle = { opacity: 0.8, transform: [{ translateY: 1 }] };
  switch (colors.styleId ?? "fieldwork") {
    case "fieldwork":
      face = { backgroundColor: highlighted ? surface1 : accentSoft, borderRadius: 8,
        borderWidth: 1, borderColor: highlighted ? ink : accentBorder, boxShadow: `inset 2px 0 0 ${accentBorder}` };
      iconColor = ink;
      break;
    case "ledger":
      face = { backgroundColor: highlighted ? accentSoft : surface0, borderWidth: 1, borderColor: keyline, borderRadius: 0 };
      break;
    case "paseo":
      face = { backgroundColor: highlighted ? surface2 : "transparent", borderRadius: 7 };
      iconColor = highlighted ? foreground : colors.foregroundMuted;
      pressed = { opacity: 0.6 };
      break;
    case "editorial":
      face = { borderBottomWidth: 2, borderBottomColor: iconColor, borderTopWidth: 2, borderTopColor: "transparent" };
      break;
    case "soft":
      face = { backgroundColor: highlighted ? colors.secondarySoft : colors.primarySoft, borderRadius: 11,
        boxShadow: `0 2px 0 ${highlighted ? colors.primarySoft : colors.secondarySoft}` };
      iconColor = ink;
      pressed = { transform: [{ translateY: 2 }, { scale: 0.94 }] };
      break;
    case "studio":
      face = { backgroundColor: highlighted ? surface0 : surface2, borderWidth: 1, borderColor: keyline, borderRadius: 4,
        boxShadow: "inset 0 1px 3px #00000022, inset 0 -1px 0 #ffffff26" };
      pressed = { opacity: 0.75, transform: [{ scale: 0.95 }] };
      break;
    case "aurora":
      face = { ...(highlighted ? choiceFinish(colors, true) : metricFinish(colors)), borderRadius: 10 };
      pressed = { opacity: 0.8, transform: [{ scale: 0.93 }] };
      break;
    case "glass":
      face = { ...materialPanel(colors, highlighted), borderRadius: 999 };
      pressed = { transform: [{ scale: 0.9 }] };
      break;
    case "win95":
      face = desktopPanel(colors, highlighted ? "default" : "button");
      iconColor = highlighted ? "#FFFFFF" : foreground;
      pressed = {transform:[{translateY:1}]};
      break;
    case "winxp": {
      const xp = xpPalette(colors);
      face = {
        borderWidth: 1, borderColor: "#FFFFFF", borderRadius: 4, backgroundColor: xp.bar,
        ...gradient(colors, highlighted ? xp.copyHover : xp.copy),
        boxShadow: `inset 1px 1px 1px ${xp.primarySheen}, inset -1px -1px 1px ${xp.shadow}99, 0 1px 2px ${xp.shadow}99`,
      };
      iconColor = "#FFFFFF";
      break;
    }
  }
  return { face, iconColor, pressed };
}

export function tabStyle(colors: Colors) {
  const { surface0, surface2, foreground, border, styleId } = colors;
  const ink = colors.accentInk ?? seriesColor(colors, 0);
  const list: ViewStyle = { flexDirection: "row", alignItems: "stretch", flexWrap: "wrap", gap: 2 };
  const item: ViewStyle = { paddingHorizontal: 10, justifyContent: "center", alignItems: "center", flexGrow: 1, maxWidth: "100%" };
  const selected: ViewStyle = {};
  const label: TextStyle = { fontWeight: "600", textAlign: "center" };
  let selectedText = foreground;
  switch (styleId) {
    case "win95": case "winxp": {
      const xp = styleId === "winxp" ? xpPalette(colors) : undefined;
      Object.assign(list,{gap:xp?2:0,borderBottomWidth:1,borderBottomColor:xp?.line ?? (colors.dark?"#777777":"#FFFFFF"),paddingHorizontal:xp?2:3});
      Object.assign(item,desktopPanel(colors,"button"),{borderTopLeftRadius:xp?5:1,borderTopRightRadius:xp?5:1,
        borderBottomLeftRadius:0,borderBottomRightRadius:0,paddingHorizontal:xp?13:11,flexGrow:0});
      Object.assign(selected,{backgroundColor:xp?surface0:desktopFace(colors),borderTopWidth:xp?3:1,
        borderTopColor:xp?"#FFC73C":colors.dark?"#a0a0a0":"#FFFFFF",borderBottomColor:desktopFace(colors),
        ...gradient(colors,"none"),boxShadow:colors.webMaterial?"none":[]});
      label.fontWeight=xp?"600":"500";
      break;
    }
    case "aurora":
      Object.assign(list,materialPanel(colors),{gap:5,padding:4,borderRadius:12});
      Object.assign(item,{paddingHorizontal:14,borderRadius:9,borderWidth:1,borderColor:"transparent"});
      selected.backgroundColor=surface0;
      selected.borderColor=colors.border;
      selected.boxShadow="0 1px 4px #10123212";
      selectedText=ink;
      label.fontWeight="700";
      break;
    case "glass":
      Object.assign(list,{gap:3,padding:4,borderRadius:22,backgroundColor:surface2});
      Object.assign(item,{borderRadius:18,paddingHorizontal:12,borderWidth:1,borderColor:"transparent"});
      Object.assign(selected,materialPanel(colors,true));
      label.letterSpacing=-0.25;
      break;
    case "fieldwork": {
      const fill = colors.highlight ?? colors.accent;
      Object.assign(list, { backgroundColor: surface2, borderRadius: 10, padding: 3 });
      item.borderRadius = 7;
      selected.backgroundColor = fill;
      selectedText = contrastForeground(fill);
      break;
    }
    case "ledger":
      Object.assign(list, { backgroundColor: surface2, gap: 0, borderWidth: 1, borderColor: border });
      Object.assign(item, { borderBottomWidth: 2, borderBottomColor: "transparent" });
      selected.backgroundColor = colors.accentSoft ?? surface0;
      selected.borderBottomColor = ink;
      selectedText = ink;
      label.fontVariant = ["tabular-nums"];
      label.letterSpacing = 0.4;
      break;
    case "editorial":
      Object.assign(list, { borderBottomWidth: 1, borderBottomColor: border });
      Object.assign(item, { borderBottomWidth: 2, borderBottomColor: "transparent" });
      selected.borderBottomColor = ink;
      selectedText = ink;
      label.letterSpacing = 0.6;
      break;
    case "soft":
      Object.assign(list, { backgroundColor: surface2, borderRadius: 10, padding: 4, gap: 4 });
      item.borderRadius = 8;
      selected.backgroundColor = surface0;
      selectedText = ink;
      label.fontWeight = "700";
      break;
    case "studio":
      list.gap = 6;
      Object.assign(item, { borderWidth: 1, borderRadius: 8, borderColor: border, backgroundColor: surface0 });
      Object.assign(selected, { borderColor: colors.accentBorder ?? border, backgroundColor: surface2 });
      label.letterSpacing = -0.15;
      break;
    default:
      item.borderRadius = 6;
      label.fontWeight = "500";
      item.paddingHorizontal = 8;
      selected.backgroundColor = surface2;
  }
  const inactiveText = colors.foregroundMuted;
  return { list:sizedStyle(colors,list),item:sizedStyle(colors,item),selected,label,selectedText,inactiveText };
}
