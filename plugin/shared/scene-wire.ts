import {z} from "zod";

// Shared by declarations and RPCs. Do not strip extra properties: a proposal
// on a pick or a value mixed with events must never become a different edit.
export const sceneKey=z.string().regex(/^[A-Za-z_]\w{0,63}$/).refine(k=>!["__proto__","prototype","constructor"].includes(k));
const motion=z.enum(["move","start","end"]);
// z.record drops an own __proto__ key before validating its name. Reject it
// before decoding a proposal or nested inline snapshot instead of losing data.
function hasSafeKeys(value:unknown):boolean {
  return !value || typeof value!=="object" ||
    !Object.hasOwn(value,"__proto__") && Object.values(value).every(hasSafeKeys);
}
export const wireData=z.unknown().refine(hasSafeKeys,"Invalid data key");
export const sceneEvent=z.discriminatedUnion("on",[
  z.strictObject({on:z.enum(["action","pick"]),target:sceneKey}),
  z.strictObject({on:motion,target:sceneKey,proposal:wireData.pipe(z.record(sceneKey,z.number()))}),
]);
export const sceneEventEdit=z.strictObject({
  componentId:z.string().min(1),prop:z.literal("values"),events:z.array(sceneEvent).min(1).max(64),
});
export type SceneEvent=z.infer<typeof sceneEvent>;
export type SceneEventEdit=z.infer<typeof sceneEventEdit>;

const name=z.string().regex(/\S/);
const rule={
  target:sceneKey,when:z.json().optional(),reason:name.optional(),
  set:z.record(sceneKey,z.json()).refine(fields=>Object.keys(fields).length>0),
};
export const sceneRules=z.array(z.discriminatedUnion("on",[
  z.strictObject({...rule,on:z.literal("action"),label:name}),
  z.strictObject({...rule,on:z.literal("pick")}),
  z.strictObject({...rule,on:motion,set:rule.set.optional()}),
])).min(1).max(32);
export type SceneRule=z.infer<typeof sceneRules>[number];
