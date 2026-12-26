import {z} from "zod";
import {createLibrary,createParser,defineComponent} from "./vendor/lang-core/index.mjs";
import {historical} from "./legacy.ts";
import {title,condition,playViews,sceneViews,schemas,savedCalls} from "./answer-semantics.ts";
export {checkSceneRead,editableProp,itemColumns,schemas} from "./answer-semantics.ts";

const leaves = Object.entries(schemas).filter(([name])=>name!=="Play" && name!=="Scene").map(([name, props]) =>
  defineComponent({ name, props, description: name, component: null }));
const play=defineComponent({
  name:"Play",description:"Replay state changes in linked displays",component:null,
  props:schemas.Play.extend({children:z.array(z.union(leaves.filter(leaf=>playViews.has(leaf.name)).map(leaf=>leaf.ref))).max(16).optional()}),
});
const scene = defineComponent({
  name:"Scene",description:"Edit local numbers by gestures or local actions",component:null,
  props:schemas.Scene.omit({mode:true,rules:true}).extend({
    children:z.array(z.union(leaves.filter(leaf=>sceneViews.has(leaf.name)).map(leaf=>leaf.ref))).min(1).max(16),
    mode:schemas.Scene.shape.mode,
    rules:schemas.Scene.shape.rules,
  }),
});

const reveal = defineComponent({name:"Reveal",props:condition.extend({children:z.array(z.union(leaves.map(leaf=>leaf.ref)))}).strict(),
  description:"Show display content when an input equals a literal",component:null});
const components = [...leaves,reveal,play,scene];
const semanticChildren = z.array(z.union(components.map(component => component.ref)));
const card = defineComponent({
  name: "Card", props: z.object({title, children: semanticChildren}).strict(), description: "A titled group", component: null,
});
const row = defineComponent({name:"Row",props:z.object({children:z.array(z.union([...components.map(component=>component.ref),card.ref]))}).strict(),description:"Responsive horizontal group",component:null});
const tabs = defineComponent({name:"Tabs",props:z.object({title,labels:z.array(z.string().min(1)).min(1).max(12),children:z.array(z.union([...components.map(component=>component.ref),card.ref,row.ref])).min(1).max(12)}).strict(),description:"Tabbed content; one child per label",component:null});
const column = defineComponent({
  name: "Column", props: z.object({children: z.array(z.union([...components.map(component => component.ref),card.ref,row.ref,tabs.ref]))}).strict(),
  description: "Vertical group", component: null,
});
const definitions = [...components,card,row,tabs,column];
export const library = createLibrary({components:definitions,root:"Column"});
export const parser = createParser(library.toJSONSchema());
const oldDefinitions=Object.entries({...historical,...savedCalls}).map(([name,props])=>defineComponent({name,props,description:name,component:null}));
export const readerLibrary=createLibrary({components:[...definitions,...oldDefinitions],root:"Column"});
export const readerParser=createParser(readerLibrary.toJSONSchema());

export { catalogGroups, catalogHelp } from "./authoring.ts";
