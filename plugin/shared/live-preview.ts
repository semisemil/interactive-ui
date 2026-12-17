import type { Component, Json } from "./surface.ts";
import { decimalResult, type Calculation } from "./decimal.ts";

export const previewSyntax = `Standalone, NO extra inputs:
root=Calculator("Total",2,7,"USD") editable qty, price
root=CacheCost("Cost",500,10,3,2,"USD") requests, hit%, regular/cached per request
root=CardPreview("Title","Body","Send") tunes padding/radius/gap/font/width/shadow; submit optional`;

export const shadowOptions=["None","Soft","Medium","Strong"];

// Resolve against the displayed controls, not a second copy of their state.
export function livePreview(component: Component, components: ReadonlyMap<string, Component>, drafts?: ReadonlyMap<string, Json>) {
  const {type, props} = component;
  function slider(id: Json, min: number, max: number) {
    const control = components.get(String(id));
    const value = drafts?.get(String(id)) ?? control?.props.value;
    if (control?.type !== "Slider" || Number(control.props.min) < min || Number(control.props.max) > max ||
        typeof value !== "number" || !Number.isFinite(value) || value < min || value > max)
      throw Error(type + " needs a Slider in " + min + ".." + max + ": " + id);
    return value;
  }
  if (type === "CardPreview") {
    const [padding,radius,gap,font,width,shadow] = props.inputs as string[];
    const control = components.get(shadow);
    const options = shadowOptions;
    const level = options.indexOf(String(drafts?.get(shadow) ?? control?.props.value));
    if (control?.type !== "Select" || level < 0 || !(control.props.options as string[]).every(option => options.includes(option)))
      throw Error("CardPreview needs a shadow Select: " + options.join(", "));
    return {kind:type, padding:slider(padding,0,64), borderRadius:slider(radius,0,64), gap:slider(gap,0,64),
      fontSize:slider(font,8,48), width:slider(width,160,1200), level} as const;
  }
  if (type === "CacheCost") {
    const requests = slider(props.requestsId,0,Number.MAX_SAFE_INTEGER);
    const hit = slider(props.hitPctId,0,100);
    const regular = Number(props.regularPerRequest), cached = Number(props.cachedPerRequest);
    const count = components.get(String(props.requestsId))!.props;
    if (![count.min,count.step ?? 1,requests].every(Number.isSafeInteger) || cached > regular ||
        !Number.isFinite(Number(count.max) * regular)) throw Error("Expected whole requests and finite prices with cached <= regular");
    const baseline: Calculation = ["*",requests,regular];
    const hits: Calculation = ["/",["*",requests,hit],100];
    const savings: Calculation = ["*",hits,["-",regular,cached]];
    return {kind:type, baseline:decimalResult(baseline), total:decimalResult(["-",baseline,savings]),
      savings:decimalResult(savings), requests, hit} as const;
  }
  throw Error("Unknown preview " + type);
}
