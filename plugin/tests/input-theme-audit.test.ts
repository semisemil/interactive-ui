import assert from "node:assert/strict";
import { loadNative } from "./render-client.ts";
import test from "node:test";
import * as design from "../client/design.ts";
import { cardRadius, controlRadius, displayNumber, headerBand, headerText, heading, inset, progressStyle, section, sectionTitle, type Colors } from "../client/design.ts";
import { barStyle } from "../client/data-styles.ts";
import { barDomain } from "../client/chart-domain.ts";
import { formStyle, tabStyle } from "../client/form-styles.ts";
import { plotDocument } from "../client/plot-document.ts";
import { accentPresets, hexToRgb, themeColors, themeIds, withComponentSize } from "../client/theme.ts";

const accents = ["paseo", ...accentPresets, "#FFFF00", "#1D4ED8", "#000000", "#FFFFFF", "#777777"] as const;
const hosts = ["#14171A", "#191B1B", "#FFFFFF", "#F5F5F5"].map((surface0, i): Colors => {
  const dark = i < 2;
  return {
    surface0, surface1: dark ? "#202427" : "#F8F8F8", surface2: dark ? "#303539" : "#E6E8EB",
    foreground: dark ? "#F0F2F4" : "#181A1C", foregroundMuted: dark ? "#9AA4AE" : "#666C74",
    border: dark ? "#404648" : "#D2D6DA", accent: "#60A5FA", accentForeground: "#101418",
    statusSuccess: "#34D399", statusWarning: "#F59E0B", statusDanger: "#EF4444",
  };
});

const luminances = new Map<string,number>();
function luminance(input: unknown) {
  const key = String(input);
  const cached = luminances.get(key);
  if (cached !== undefined) return cached;
  const rgb = hexToRgb(key);
  assert.ok(rgb, "Expected opaque hex color, got " + String(input));
  const [r,g,b] = [rgb.r,rgb.g,rgb.b].map(x => x/255).map(x => x <= 0.04045 ? x/12.92 : ((x+0.055)/1.055)**2.4);
  const value = 0.2126*r + 0.7152*g + 0.0722*b;
  luminances.set(key,value);
  return value;
}

// Ignore hue and radius values. Count differences in independent parts of the
// component so a single padding or color adjustment cannot pass for a redesign.
function structure(style: unknown) {
  return JSON.stringify(style, (key, value) => /radius$/i.test(key) ? undefined
    : typeof value === "string" && value.startsWith("#") ? "opaque" : value);
}

function signatures(colors: Colors) {
  const f = formStyle(colors), t = tabStyle(colors);
  return {
    form: [f.list, f.choice(true,1), f.indicator(true,false), f.choiceText(true), [f.badge,f.badgeText],
      [f.field,f.input,f.label], [f.button,f.buttonText], f.footer].map(structure),
    tabs: [t.list,t.item,t.selected,t.label].map(structure),
  };
}

// Node cannot load React Native. Evaluate the actual TSX with lightweight
// native elements so tests inspect resolved styles rather than source strings.
function nativeModule(fileName: string, mocks: Record<string,unknown> = {}) {
  const modules: Record<string,unknown> = {
    "react-native":{View:"View",Text:"Text",Platform:{OS:"web"}},
    react:{createContext:(value:unknown)=>({value})},
    "./motion":{MotionDisclosure:"View",MotionFill:"View"},
    "./design":design, "./form-styles":{formStyle}, "./presentation":{useMobileLayout:()=>true},
    ...mocks,
  };
  return loadNative((type: string, props: { style?: object } | null, ...children: unknown[]) => {
    const style = Array.isArray(props?.style) ? Object.assign({}, ...props.style) : props?.style;
    return { ...props, type, style, children };
  }, fileName, modules);
}

test("mobile Metric measures each theme on mount, theme change and resize", () => {
  let width = 0;
  const {Visual:render} = nativeModule("visuals.tsx",{
    react:{useState:()=>[width,(next:number)=>{width=next;}]},
  });
  function numberStyle(node: {children?:unknown[];style?:object}): object | undefined {
    if (node.children?.[0]==="1,245") return node.style;
    for (const child of node.children??[]) {
      if (!child || typeof child!=="object") continue;
      const result = numberStyle(child);
      if (result) return result;
    }
  }
  const measure = (id:typeof themeIds[number], next:number) => {
    const props = {component:{type:"Metric",props:{value:1245}},colors:themeColors(hosts[0],id)};
    const root = render(props);
    assert.equal(typeof root.onLayout,"function",id);
    root.onLayout({nativeEvent:{layout:{width:next}}});
    assert.equal(width,next,id);
    const style = numberStyle(render(props)) as {fontSize:number;lineHeight:number};
    return [style.fontSize,style.lineHeight];
  };
  for (const id of themeIds) {
    width = 0;
    const fresh = measure(id,325);
    assert.deepEqual(fresh,id==="ledger"?[17,24]:[25,32],id);
    measure("fieldwork",325);
    assert.deepEqual(measure(id,325),fresh,id);
    assert.deepEqual(measure(id,210),id==="ledger"?[17,24]:[20,26],id);
    assert.deepEqual(measure(id,325),fresh,id);
  }
});

test("input themes: structure, legibility and interaction geometry", () => {
  assert.deepEqual([...themeIds].sort(), ["aurora","editorial","fieldwork","glass","ledger","paseo","soft","studio","win95","winxp"]);
  const failures: string[] = [];
  let checks = 0, contrasts = 0, pairs = 0, minimum = Infinity;
  function check(pass: boolean, message: string) {
    ++checks;
    if (!pass) failures.push(message);
  }
  const signaturesByTheme = themeIds.map(id=>signatures(themeColors(hosts[0],id)));
  signaturesByTheme.forEach((a,i) => signaturesByTheme.slice(0,i).forEach((b,j) => {
    ++pairs;
    for (const part of ["form","tabs"] as const) {
      const differences = a[part].filter((value,k)=>value!==b[part][k]).length;
      check(differences >= (part==="form" ? 3 : 2), `${themeIds[i]} vs ${themeIds[j]}: only ${differences} distinct ${part} regions`);
    }
  }));

  const {ValueTrack} = nativeModule("field-controls.tsx");
  const {HoverTip} = nativeModule("hover-tip.tsx");
  const {StatusGlyph} = nativeModule("presentation.tsx");
  for (const id of themeIds) for (const host of hosts) for (const size of design.componentSizeIds) for (const accent of accents)
  for (const secondary of new Set(["auto","#F28BA8","#F0B45A","#000000","#FFFFFF",accent==="paseo"?"#60A5FA":accent] as const)) {
    const colors = withComponentSize(themeColors(host,id,accent,secondary),size);
    const f = formStyle(colors), t = tabStyle(colors);
    const key = [id,size,host.surface0,accent,secondary].join("/");
    function contrast(label: string, fg: unknown, bg: unknown) {
      const l1 = luminance(fg), l2 = luminance(bg);
      const ratio = (Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05);
      ++contrasts;
      minimum = Math.min(minimum,ratio);
      check(ratio >= 4.5, `${key} ${label}: ${fg} on ${bg} = ${ratio.toFixed(3)}`);
    }
    const tip = HoverTip({colors,text:"Hover"});
    check(tip.style.backgroundColor===colors.surface2 && tip.style.borderColor===colors.border &&
      tip.style.borderWidth===1 && tip.children[0].style.color===colors.foreground,key+" inverted hover tip");
    contrast("tooltip",tip.children[0].style.color,tip.style.backgroundColor);
    check(id==="soft" ? f.badge.backgroundColor===colors.secondarySoft : f.badgeText.color===colors.accentSecondary,
      key+" missing secondary recommendation accent");
    for (const [tone,expected] of [["info",colors.accentSecondary],["neutral",colors.accentSecondary],
      ["good",colors.statusSuccess],["warn",colors.statusWarning],["bad",colors.statusDanger]]) {
      const glyph = StatusGlyph({colors,tone,shape:"dot"});
      check(glyph.style.backgroundColor===expected,key+" "+tone+" glyph color");
      contrast(tone+" glyph",glyph.style.backgroundColor,colors.surface0);
    }
    if (id==="ledger") {
      const selected = f.choice(true), chip = f.chip(true);
      check(f.button.backgroundColor===colors.accent && f.buttonText.color===colors.accentForeground,key+" primary tokens");
      check(t.selected.backgroundColor===colors.accentSoft && t.selectedText===colors.accentInk &&
        t.item.borderBottomWidth===2 && t.selected.borderBottomColor===colors.accentInk,key+" selected tab rule");
      check(selected.backgroundColor===colors.surface2 && selected.borderLeftWidth===3 &&
        selected.borderLeftColor===colors.accentInk && chip.borderLeftColor===colors.accentInk,key+" selection rail");
      check(chip.borderColor===colors.accentBorder && f.badge.borderColor===colors.accentBorder &&
        f.badge.backgroundColor===colors.accentSoft && f.doneButton.borderColor===colors.accentBorder,key+" tinted edges");
      for (const style of [f.button,f.doneButton,f.disabledButton,t.list,t.item,t.selected,selected,chip,f.chip(false),f.choice(false)]) {
        check(style.backgroundColor!==colors.foreground,key+" inverted Ledger surface");
      }
      for (const disabled of [false,true]) {
        const slider = ValueTrack({colors,ratio:0.5,disabled});
        const [fill,thumb] = slider.children;
        const stroke = disabled ? colors.border : colors.accentInk;
        check(slider.style.backgroundColor===colors.border && fill.style.backgroundColor===stroke &&
          thumb.style.borderColor===stroke && thumb.style.backgroundColor===colors.surface0,key+" slider colors");
      }
    }
    if (id==="ledger" || id==="paseo") {
      const band = headerBand(colors), text = headerText(colors);
      check(text.color===colors.foreground && text.fontWeight==="600",key+" dim header");
      check(f.label.color===colors.foreground && f.label.fontWeight==="600",key+" dim form label");
      check(band.borderBottomWidth===1 && band.borderBottomColor===colors.border,key+" missing header rule");
      if (id==="ledger") {
        check(band.backgroundColor===colors.surface2 && text.textTransform==="uppercase",key+" missing ledger band");
        check(f.label.backgroundColor===colors.surface2 && f.label.borderBottomWidth===1 &&
          f.label.borderBottomColor===colors.border,key+" missing label rule");
      }
      for (const parent of [colors.surface0,colors.surface1]) contrast("header",text.color,band.backgroundColor??parent);
    }
    if (id==="studio") {
      for (const edge of [t.item,t.selected,f.button,f.doneButton]) {
        check(edge.borderColor!==colors.foreground && edge.backgroundColor!==colors.foreground,key+" harsh studio chrome");
      }
      check(t.selected.borderColor===colors.accentBorder && t.item.borderWidth===1,key+" studio tab selection");
      check(progressStyle(colors,"info").fill===colors.accentInk,key+" studio progress");
    }
    for (const selected of [false,true]) {
      const card = f.choice(selected,1);
      if (id==="studio") {
        check(card.borderWidth===1 && card.borderColor===(selected ? colors.accentBorder : colors.border)
          && card.borderColor!==colors.foreground,key+" studio card border");
        check(card.backgroundColor===(selected ? colors.surface1 : colors.surface0),key+" studio card elevation");
      }
      check(Number(card.borderRadius ?? 0) <= 16, key+" excessive rounding");
      check(Number(card.paddingVertical) >= Math.round((id==="editorial"?12:10)*(size==="compact"?0.88:1)), key+" tight vertical spacing");
      check(id==="editorial" || Number(card.paddingHorizontal)>=(size==="compact"?11:12), key+" tight side spacing");
      if (selected) check(card.backgroundColor !== colors.accent || card.backgroundColor === colors.surface0, key+" solid accent card");
      for (const parent of [colors.surface0,colors.surface1]) {
        const bg = card.backgroundColor ?? parent;
        contrast("choice "+selected,f.choiceText(selected).color,bg);
        contrast("detail "+selected,f.detailText.color,bg);
        contrast("badge",f.badgeText.color,f.badge.backgroundColor ?? bg);
        contrast("chip",f.chipText(selected).color,f.chip(selected).backgroundColor ?? parent);
        const tab = selected ? {...t.item,...t.selected} : t.item;
        contrast("tab "+selected,selected?t.selectedText:t.inactiveText,tab.backgroundColor ?? t.list.backgroundColor ?? parent);
      }
    }
    for (const multiple of [false,true]) {
      const indicator = f.indicator(true,multiple);
      contrast("indicator",indicator.core,indicator.ring.backgroundColor==="transparent"?f.choice(true).backgroundColor??host.surface0:indicator.ring.backgroundColor);
    }
    for (const parent of [colors.surface0,colors.surface1]) {
      contrast("primary",f.buttonText.color,f.button.backgroundColor==="transparent"?parent:f.button.backgroundColor);
      contrast("input",f.input.color,f.input.backgroundColor==="transparent"?parent:f.input.backgroundColor);
      contrast("label",f.label.color,f.label.backgroundColor??f.field.backgroundColor??parent);
      contrast("error",colors.statusDanger,parent);
      contrast("warning",colors.statusWarning,parent);
    }
    contrast("disabled/loading",f.disabledText.color,f.disabledButton.backgroundColor);
    contrast("confirmed",f.doneText.color,f.doneButton.backgroundColor);
    check(f.pressed.opacity===undefined && f.pressed.backgroundColor===undefined, key+" press changes contrast");
    check([f.button,f.doneButton,f.disabledButton].every(style=>(style.opacity??1)===1),key+" faded delivery action");
  }
  const score = 100*(checks-failures.length)/checks;
  console.log(`Input theme audit score: ${Number(score.toFixed(3))}/100 (${checks-failures.length}/${checks} checks; ${pairs} theme pairs; ${contrasts} contrasts, minimum ${minimum.toFixed(4)}:1)`);
  assert.equal(failures.length,0,failures.slice(0,12).join("\n"));
});

test("Plot uses a raised tooltip and separates grid, zero and focus marks", () => {
  for (const host of hosts) for (const id of themeIds) {
    const colors = themeColors(host,id);
    const html = plotDocument({title:"Balance",kind:"line",labels:["A","B"],series:[{name:"Net",values:[-2,3]}]},colors,320);
    const tooltip = html.match(/\[role=tooltip\]\{([^}]+)\}/)?.[1];
    assert.ok(tooltip?.includes("background:"+colors.surface2+";"));
    assert.ok(tooltip?.includes("color:"+colors.foreground+";"));
    assert.ok(tooltip?.includes("border:1px solid "+colors.border+";"));
    assert.ok(html.includes('stroke="'+colors.border+'" stroke-dasharray='));
    assert.ok(html.includes('stroke="'+colors.foregroundMuted+'"/>'));
    assert.ok(html.includes("stroke:"+colors.accentInk+";stroke-width:2"));
  }
});

test("component sizes scale touch controls and marks without changing normal geometry", () => {
  const presentation = nativeModule("presentation.tsx");
  const native = nativeModule("presentation.tsx",{"react-native":{Platform:{OS:"ios"}}});
  const {ValueTrack} = nativeModule("field-controls.tsx");
  for (const id of themeIds) {
    const base = themeColors(hosts[0],id);
    const sizes = design.componentSizeIds.map(size => {
      const colors = withComponentSize(base,size);
      const styles = formStyle(colors);
      const track = ValueTrack({colors,ratio:0.5,disabled:false});
      if (id === "glass") {
        const thumb = track.children[1].style;
        assert.equal(thumb.borderWidth, 3);
        assert.equal(thumb.borderLeftWidth, 3);
      }
      const pill = presentation.StatusPill({colors,label:"Test"});
      const progress = presentation.ProgressTrack({colors,value:1,max:2});
      const box = presentation.controlBoxFor(colors);
      assert.equal(box.minHeight,{compact:28,normal:32,large:38}[size]);
      assert.equal(native.controlBoxFor(colors).minHeight,44);
      if (size==="normal") {
        assert.deepEqual(box,presentation.controlBox);
        assert.deepEqual(presentation.controlStackFor(colors),presentation.controlStack);
        assert.equal(progress.style.height,progressStyle(base,"info").height);
        assert.deepEqual(styles.choice(true),formStyle(base).choice(true));
      }
      return {
        gap:presentation.controlStackFor(colors).gap, padding:box.paddingVertical,
        pill:pill.style.paddingVertical, progress:progress.style.height,
        track:track.style.height, thumb:track.children[1].style.width,
        mark:styles.indicator(true,false).ring.width, title:styles.choiceText(true).lineHeight,
      };
    });
    for (const key of Object.keys(sizes[0]) as (keyof typeof sizes[number])[]) {
      const [small,medium,large] = sizes.map(item=>Number(item[key]));
      assert.ok(small<medium && medium<large, id+" "+key+" "+[small,medium,large]);
    }
  }
});
test("native radio and check marks follow the centered label in a 44pt touch tile",()=>{
  const {ChoiceControl,ChoiceIndicator}=nativeModule("field-controls.tsx",{
    react:{createContext:(value:unknown)=>({value}),useRef:(current:boolean)=>({current}),useEffect:()=>{}},
    "./presentation":{controlBoxFor:()=>({minHeight:44})},
  });
  for(const id of ["winxp","win95","aurora","glass"] as const){
    const colors={...themeColors(hosts[0],id),narrow:true};
    for(const multiple of [true,false]){
      const tile=ChoiceControl({label:"매우 만족",colors,multiple,columns:2,selected:true});
      const indicator=ChoiceIndicator(tile.children.find((n:any)=>n?.type===ChoiceIndicator));
      assert.equal(tile.style.alignItems,"center");
      assert.equal(tile.style.minHeight,44);
      assert.equal(indicator.style.alignSelf,undefined);
      assert.equal(indicator.style.height,tile.children.at(-1).style.lineHeight);
    }
  }
});

test("retro native dividers use the full track and a fixed pitch, even for short values",()=>{
  assert.equal(design.trackGaps(9,"#000000").experimental_backgroundImage,undefined);
  for(const width of [110,223,340]){
    const mask=String(design.trackGaps(width,"#000000").experimental_backgroundImage);
    assert.equal(mask.match(/#000000/g)?.length,Math.floor(width/11));
    assert.ok(mask.includes("#000000 9px 11px, transparent 11px 20px"));
    assert.ok(!mask.includes("%"));
  }
});

test("single and multiple selection keep distinct geometry in every state", () => {
  for (const id of themeIds) for (const selected of [false,true]) {
    const styles = formStyle(themeColors(hosts[0],id));
    const radio = styles.indicator(selected,false), checkbox = styles.indicator(selected,true);
    const size = Number(radio.ring.width);
    assert.ok(size>=16 && size<=18,id);
    assert.equal(radio.ring.height,size,id);
    assert.equal(radio.ring.borderRadius,size/2,id);
    assert.equal(radio.check,false,id);
    assert.ok([7,8].includes(Number(radio.dot.width)),id);
    assert.equal(radio.dot.height,radio.dot.width,id);
    assert.equal(radio.dot.borderRadius,Number(radio.dot.width)/2,id);
    assert.equal(checkbox.check,true,id);
    assert.equal(checkbox.ring.width,size,id);
    assert.equal(checkbox.ring.height,size,id);
    assert.equal(checkbox.ring.borderRadius,id==="win95" ? 0 : id==="winxp" || id==="ledger" || id==="editorial" ? 2 : id==="soft" ? 5 : 4,id);
  }
});

test("Soft controls use small corners and compact typography, not stadiums", () => {
  const colors = themeColors(hosts[0],"soft");
  const f = formStyle(colors), t = tabStyle(colors);
  for (const style of [f.field,f.input,f.panel,f.chip(false),f.chip(true),f.button,t.list,t.item,inset(colors)]) {
    assert.ok(Number(style.borderRadius)<=10);
  }
  assert.equal(f.badge.borderRadius,6);
  assert.equal(f.track.borderRadius,4);
  assert.equal(progressStyle(colors,"info").borderRadius,4);
  assert.ok(cardRadius(colors)<=14 && controlRadius(colors)<=10);
  assert.ok(Number(section(colors).borderRadius)<=14);
  for (const selected of [false,true]) assert.ok(Number(f.choice(selected).borderRadius)<=12);
});

test("Editorial and Soft keep a compact type scale and host font", () => {
  for (const id of ["editorial","soft"] as const) {
    const colors = themeColors(hosts[0],id), f = formStyle(colors);
    const caps = id==="editorial" ? [[16,23],[20,27],[28,35],[15,21],[13,19]] : [[15,21],[17,24],[25,32],[14,20],[13,19]];
    for (const selected of [false,true]) {
      [heading(colors),sectionTitle(colors),displayNumber(colors),f.choiceText(selected),f.detailText].forEach((style,i)=>{
        assert.ok(Number(style.fontSize)<=caps[i][0] && Number(style.lineHeight)<=caps[i][1],id+" type level "+i);
        assert.equal(style.fontFamily,undefined);
      });
    }
  }
});

test("every chart finish preserves horizontal extents and the signed zero baseline", () => {
  for (const values of [[1,3,4],[-2,0,6],[-4,-2],[0,0]]) {
    const domain = barDomain(values);
    for (const id of themeIds) for (const value of values) {
      const bar = domain.bar(value), {track, fill} = barStyle(id,bar);
      assert.equal(fill.left,bar.left+"%");
      assert.equal(fill.width,bar.width+"%");
      assert.equal(parseFloat(fill.left)+(value<0?parseFloat(fill.width):0),domain.zero || 0);
      assert.ok(fill.height<=track.height);
      if (id==="fieldwork") assert.deepEqual(track,{height:12,borderRadius:3});
      if (id==="soft") assert.equal(fill.borderRadius,4);
    }
  }
});
