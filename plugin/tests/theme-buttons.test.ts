import assert from "node:assert/strict";
import test from "node:test";
import type { TextStyle, ViewStyle } from "react-native";
import { themeIds } from "../shared/themes.ts";
import { desktopBar, headerBand, isDesktop, progressStyle, xpPalette, type Colors } from "../client/design.ts";
import { formStyle, paneCopyStyle } from "../client/form-styles.ts";
import { glassActionFill, hexToRgb, luminance, themeColors } from "../client/palette.ts";

function host(dark:boolean): Colors {
  return {
    surface0:dark?"#181A1A":"#FFFFFF",surface1:dark?"#202222":"#FAFAFA",surface2:dark?"#292B2B":"#F4F4F5",
    foreground:dark?"#F5F5F5":"#18181B",foregroundMuted:dark?"#B7B9B9":"#52525B",border:dark?"#434545":"#E4E4E7",
    accent:"#1E754D",accentForeground:"#FFFFFF",statusSuccess:"#168343",statusWarning:"#AA6300",statusDanger:"#BA2233",
  };
}

// Check solid native fallbacks and the full range of opaque desktop gradient stops.
// The browser case samples the actual composited translucent surfaces.
function readable(label:TextStyle, face:ViewStyle, parent:string) {
  const ink=luminance(hexToRgb(String(label.color))!);
  const fill=String(face.backgroundColor??"transparent");
  const stops=String(face.experimental_backgroundImage).match(/#[0-9a-f]{6}\b/gi)??[];
  for(const color of [fill==="transparent"?parent:fill,...stops]){
    const bg=luminance(hexToRgb(color)!);
    const ratio=(Math.max(bg,ink)+.05)/(Math.min(bg,ink)+.05);
    assert(ratio>=4.5,`${String(label.color)} on ${color}: ${ratio}`);
  }
}

test("w99 captions and settings thumbnails share the Windows 2000 active title palette",()=>{
  for(const dark of [false,true]){
    const colors=themeColors(host(dark),"win95");
    const expected=`linear-gradient(90deg, #0A246A, ${dark?"#7FAAD6":"#A6CAF0"})`;
    const bar=desktopBar(colors,12);
    assert.equal(bar.backgroundColor,"#0A246A");
    assert.equal(bar.experimental_backgroundImage,expected);
    for(const pad of [3,9,12])assert.equal(desktopBar({...colors,webMaterial:true},pad).backgroundImage,expected);
    const long=desktopBar({...colors,webMaterial:true},9,true);
    const mid=dark?"#456794":"#4D6EA6";
    assert.equal(long.backgroundImage,expected.replace("#0A246A",`#0A246A, ${mid} 82%`));
    readable({color:"#FFFFFF"},{backgroundColor:mid},colors.surface0);
    assert.equal(progressStyle(colors,"info").fill,dark?"#588BDE":"#0A246A");
  }
});

test("glass preserves an opaque fill for accents close to the AA threshold",()=>{
  const web={...host(false),webMaterial:true};
  assert.equal(glassActionFill({...web,accent:"#767676"}),"#767676");
  assert.equal(glassActionFill({...web,accent:"#003366"}),"#003366E6");
});

for(const id of themeIds)for(const dark of [false,true]){
  test(`${id} ${dark?"dark":"light"} button hierarchy and AA contrast`,()=>{
    const colors=themeColors(host(dark),id);
    const s=formStyle(colors);
    if(id==="editorial"){
      assert.equal(s.button.borderBottomWidth,2);
      assert.equal(s.secondaryButton.borderBottomWidth,1);
      assert.equal(s.secondaryButton.borderColor,colors.foregroundMuted);
    }else assert.notEqual(s.button.backgroundColor,s.secondaryButton.backgroundColor);
    if(id==="soft")assert.notEqual(s.secondaryButton.backgroundColor,s.disabledButton.backgroundColor);
    if(id==="fieldwork")assert.equal(s.secondaryButton.borderColor,colors.border);
    if(id==="ledger")assert.equal(s.secondaryButtonText.textTransform,"uppercase");
    readable(s.buttonText,s.button,colors.surface1);
    readable(s.secondaryButtonText,s.secondaryButton,colors.surface1);
    readable(s.secondaryButtonText,{...s.secondaryButton,...s.selectedButton},colors.surface1);
    readable(s.disabledText,s.disabledButton,colors.surface1);
    readable(s.doneText,s.doneButton,colors.surface1);
    if(!isDesktop(colors))return;
    assert.equal(headerBand(colors).paddingHorizontal,undefined);
    assert.equal(s.buttonText.color,"#FFFFFF");
    assert.equal(s.buttonText.fontWeight,"700");
    for(const primary of [true,false]){
      const down=s.pressed(primary)!;
      assert.match(String(down.boxShadow),/inset/);
      assert.notEqual(down.boxShadow,(primary?s.button:s.secondaryButton).boxShadow);
      readable(primary?s.buttonText:s.secondaryButtonText,down,colors.surface1);
    }
    if(id==="win95"){
      assert.match(String(s.button.boxShadow),/0 0 0 1px/);
      for(const highlighted of [true,false]){
        const copy=paneCopyStyle(colors,highlighted);
        readable({color:copy.iconColor},copy.face,colors.surface1);
      }
    }else{
      assert.equal(s.buttonText.textShadowColor,xpPalette(colors).shadow);
      if(dark){
        assert.doesNotMatch(JSON.stringify([s.button,s.secondaryButton,paneCopyStyle(colors,false)]),/#(?:ffffff(?:66|55)|788590)/i);
        assert.match(String(s.button.boxShadow),/#ffffff28/i);
        assert.match(String(s.secondaryButton.boxShadow),/#ffffff20/i);
      }else assert.equal(s.secondaryButton.borderColor,"#526E91");
    }
  });
}
